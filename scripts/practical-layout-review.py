"""Independent readback of practical-analog GDS, public DRC/LVS and distributed RC.

Run from a checkout with KLayout and Matplotlib installed. The optional second
Magic extraction compares the capacitance matrix before resistor subdivision.
Never alters the mask, circuit, native reports or simulation netlist.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
import math
import os
from pathlib import Path
import re
import subprocess
import tempfile
import zipfile

import klayout.db as k
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
from matplotlib.patches import Rectangle, Patch


BLOCKS = {
    "sensor_current_tia": ("Sensor current amplifier", "IIN OUT VCM BIAS VPWR VGND"),
    "adc_track_hold": ("ADC track and hold", "VIN CLK HOLD OUT VCM BIAS VPWR VGND"),
    "sensor_schmitt": ("Hysteretic comparator", "VIN SUM OUT VCM BIAS VPWR VGND"),
}
LAYERS = {
    (64, 20): ("N-well", "#427359", .8),
    (65, 20): ("Active", "#8ddc8b", 1),
    (66, 20): ("Poly", "#f48867", 1),
    (67, 20): ("Local", "#eef3f9", .85),
    (68, 20): ("M1", "#87bdff", .96),
    (69, 20): ("M2", "#bc97fa", .8),
    (70, 20): ("M3", "#e9c571", .70),
    (71, 20): ("M4", "#4ac8ca", .70),
    (72, 20): ("M5", "#ee8ac6", .78),
    (89, 44): ("MIM", "#7ed9c8", .48),
    (66, 13): ("Poly R", "#fe9666", .8),
}
PAPER, INK, NOTE, GRID, FG = "#0b141c", "#122331", "#9db4c2", "#2b3f4e", "#edf5f7"
SCALE = {"": 1, "t": 1e12, "g": 1e9, "meg": 1e6, "k": 1e3,
         "m": 1e-3, "u": 1e-6, "n": 1e-9, "p": 1e-12, "f": 1e-15}


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def numeric(s):
    match = re.fullmatch(r"([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)([a-zA-Z]*)", s)
    if not match or match[2].lower() not in SCALE:
        raise ValueError(f"Unsupported component value {s!r}")
    value = float(match[1]) * SCALE[match[2].lower()]
    if not math.isfinite(value) or value < 0:
        raise ValueError(f"Invalid component value {s!r}")
    return value


def parse(file):
    lines = []
    for line in file.read_text().splitlines():
        line = line.split("$", 1)[0].strip()
        if not line or line.startswith("*"):
            continue
        if line.startswith("+"):
            lines[-1] += " " + line[1:].strip()
        else:
            lines.append(line)
    devices, ids, top, ports, rc = {}, set(), None, [], {"r": [], "c": []}
    ended = False
    for line in lines:
        f = line.split()
        name = f[0].lower()
        if name == ".subckt" and top is None:
            top, ports = f[1], f[2:]
            continue
        if name == ".ends" and top and not ended:
            ended = True
            continue
        if (name in ids or top is None or ended or name[0] not in "xrc"):
            raise ValueError(f"{file.name} has an unexpected or non-flat record {line[:120]}")
        ids.add(name)
        if name[0] in rc:
            if len(f) != 4:
                raise ValueError("Unexpected interconnect record")
            rc[name[0]].append((f[1], f[2], numeric(f[3])))
        else:
            stop = next((i for i, field in enumerate(f) if "=" in field), len(f))
            model, terminals = f[stop - 1], tuple(f[1:stop - 1])
            params = {p.split("=", 1)[0].lower(): p.split("=", 1)[1] for p in f[stop:]}
            if not model.startswith("sky130_fd_pr__") or not terminals or "l" not in params:
                raise ValueError(f"Expected a physical SKY130 device in {file.name}")
            if any(numeric(params.get(p, "1")) != 1 for p in ("nf", "m")):
                raise ValueError("Audit expects individual primitive instances")
            dimensions = tuple(numeric(params.get(p, "0")) for p in ("w", "l"))
            devices[name] = (model, dimensions, terminals)
    if not (ended and devices and ports and len(ports) == len(set(ports))):
        raise ValueError("Expected a nonempty single subcircuit with distinct ports")
    annotated = [line for line in file.read_text().splitlines() if "**FLOATING" in line]
    if any(not re.match(r"^[cC]\S+\s", line) for line in annotated):
        raise ValueError("Unexpected non-capacitor FLOATING annotation")
    return dict(top=top, ports=ports, devices=devices, floating=len(annotated), **rc)


def rc_audit(layout, pex):
    """Collapse interconnect resistors for QA, assigning nets by real terminals."""
    parent = {}

    def root(x):
        parent.setdefault(x, x)
        while x != parent[x]:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for a, b, _ in pex["r"]:
        parent[root(a)] = root(b)
    components = defaultdict(set)
    labels = defaultdict(set)

    def identify(label, node):
        components[label].add(root(node))
        labels[root(node)].add(label)

    for p in pex["ports"]:
        identify(p, p)
    if set(layout["devices"]) != set(pex["devices"]):
        raise ValueError("Native device identities have changed between LVS and PEX")
    for name, (model, dimensions, terminals) in layout["devices"].items():
        pmodel, pdim, pterm = pex["devices"][name]
        if (model, dimensions, len(terminals)) != (pmodel, pdim, len(pterm)):
            raise ValueError(f"Native model, dimensions or terminal count changed at {name}")
        for label, node in zip(terminals, pterm):
            identify(label, node)
    aliases = {key: sorted(v) for key, v in labels.items() if len(v) > 1}
    splits = {key: sorted(v) for key, v in components.items() if len(v) > 1}
    unbound_resistors = sum(root(a) not in labels for a, b, v in pex["r"])
    matrix = defaultdict(float)
    counts = Counter()
    unknown = 0
    for a, b, v in pex["c"]:
        pair = [{"0"} if n == "0" else labels.get(root(n), set()) for n in (a, b)]
        if not all(len(names) == 1 for names in pair):
            unknown += 1
            continue
        a0, b0 = sorted(next(iter(names)) for names in pair)
        if a0 != b0:
            matrix[a0, b0] += v
            counts[a0, b0] += 1
    return {
        "mapped_nets": len(components), "shorted_nets": aliases, "split_nets": splits,
        "unassigned_capacitors": unknown, "unassigned_resistors": unbound_resistors,
        "interconnect_resistors": len(pex["r"]), "interconnect_capacitors": len(pex["c"]),
        "positive_resistors": sum(v > 0 for _, _, v in pex["r"]),
        "positive_capacitors": sum(v > 0 for _, _, v in pex["c"]),
        "zero_capacitors": sum(v == 0 for _, _, v in pex["c"]),
        "native_floating_annotations": pex["floating"],
        "all_capacitor_endpoints_bound_by_resistors_or_terminals": unknown == 0,
        "pairs_with_multiple_capacitance_records": sum(v > 1 for v in counts.values()),
        "lumped_inter_net_capacitance_fF": sum(matrix.values()) * 1e15,
        "largest_net_pairs_fF": [[a, b, v * 1e15] for (a, b), v in
                                 sorted(matrix.items(), key=lambda x: -x[1])[:12]],
        "scope": "Terminals and ports traced through actual parasitic resistors. Modelled poly resistors remain devices. Inter-net capacitance omits capacitors internal to one resistive component.",
    }, matrix


def verify_lvs(folder, top, ports):
    log = (folder / "lvs.log").read_text(errors="replace")
    final = log.rpartition("Final result:")[2].strip()
    rows = json.loads((folder / "lvs.json").read_text())
    matched = [row for row in rows if row.get("name") == [top, top]]
    if len(matched) != 1:
        raise ValueError("Netgen lacks a unique named top comparison")
    comparison = matched[0]
    a, b = comparison["pins"]
    nets1, nets2 = comparison["nets"]
    dev1, dev2 = comparison["devices"]
    return {
        "final_unique": bool(re.fullmatch(r"Circuits match uniquely\.(?:\s+\.)?", final)),
        "no_mismatch_diagnostics": not re.search(
            r"property errors were found|failed pin matching|circuits do not match|netlists do not match", log, re.I),
        "no_bad_groups": not any(row.get(k) for row in rows for k in
                                 ("badnets", "badelements", "properties", "badpins")),
        "matched_top_counts": sorted(dev1) == sorted(dev2) and nets1 == nets2 and nets1 > 0,
        "pin_map_equal": [p.upper() for p in a] == [p.upper() for p in b]
                         and Counter(p.upper() for p in a) == Counter(p.upper() for p in ports),
    }


def cap_audit(gds, folder, pdk, magic, top, layout, distributed):
    folder.mkdir(exist_ok=True, parents=True)
    src = folder / "cap-only.tcl"
    dest = folder / "cap-only.spice"
    src.write_text("\n".join(["crashbackups stop", "gds read $::env(REVIEW_GDS)", f"load {top}",
                              "select top cell", "extract all", "ext2spice scale off",
                              "ext2spice format ngspice", "ext2spice subcircuit on",
                              "ext2spice subcircuit top on", "ext2spice hierarchy off",
                              "ext2spice extresist off", "ext2spice cthresh 0",
                              "ext2spice merge none", "ext2spice -o cap-only.spice",
                              "quit -noprompt"]) + "\n")
    with tempfile.TemporaryDirectory() as scratch, (folder / "magic.log").open("w") as log:
        (Path(scratch) / src.name).write_bytes(src.read_bytes())
        subprocess.run([str(magic), "-dnull", "-noconsole", "-rcfile",
                        str(pdk / "libs.tech/magic/sky130A.magicrc"), src.name],
                       cwd=scratch, stdout=log, stderr=subprocess.STDOUT,
                       env={**os.environ, "PDK_ROOT": str(pdk.parent), "REVIEW_GDS": str(gds.resolve())},
                       check=True, timeout=180)
        for file in (dest, folder / (top + ".ext")):
            file.write_bytes((Path(scratch) / file.name).read_bytes())
    log_text = (folder / "magic.log").read_text(errors="replace")
    if "exttospice finished" not in log_text or re.search(r"(?im)^error\b", log_text):
        raise ValueError("Magic did not complete the independent capacitance extraction cleanly")
    direct = parse(dest)
    if (direct["top"] != top or direct["devices"] != layout["devices"] or direct["r"]
            or set(direct["ports"]) != set(layout["ports"])):
        raise ValueError("C-only netlist and LVS extraction lack a common device/port map")
    details, matrix = rc_audit(layout, direct)
    if details["unassigned_capacitors"]:
        raise ValueError("C-only extraction produced a capacitor with unbound terminals")
    total = sum(matrix.values())
    pairs = sorted(set(matrix) | set(distributed))
    differences = [dict(nets=pair, cap_only_fF=matrix.get(pair, 0) * 1e15,
                        rc_lumped_fF=distributed.get(pair, 0) * 1e15,
                        delta_fF=(distributed.get(pair, 0) - matrix.get(pair, 0)) * 1e15) for pair in pairs]
    delta = sum(abs(row["delta_fF"]) for row in differences) * 1e-15
    breakdown = {}
    for name, grounded in (("to_ground", True), ("other_pairs", False)):
        group = [row for row in differences if bool({"0", "VGND"}.intersection(row["nets"])) == grounded]
        breakdown[name] = {
            "C_only_fF": sum(row["cap_only_fF"] for row in group),
            "RC_collapsed_fF": sum(row["rc_lumped_fF"] for row in group),
            "absolute_L1_fF": sum(abs(row["delta_fF"]) for row in group),
            "lost_positive_pairs": sum(row["cap_only_fF"] > 0 and row["rc_lumped_fF"] == 0 for row in group),
        }
    (folder / "matrix.json").write_text(json.dumps(differences, indent=2) + "\n")
    result = {"gds_sha256": sha(gds), "spice_sha256": sha(dest), "magicrc_sha256": sha(pdk / "libs.tech/magic/sky130A.magicrc"),
              "cap_only_entries": len(direct["c"]), "cap_only_inter_net_fF": total * 1e15,
              "absolute_L1_fF": delta * 1e15, "relative_L1": delta / total if total else None,
              "matrix_consistent": total > 0 and delta <= max(1e-18, total * .001),
              "scope": "Separate Magic C-only GDS readback compared with the resistor-collapsed RC matrix. Tolerance is the larger of 0.001 fF and 0.1% of C-only inter-net capacitance."}
    result["pair_breakdown"] = breakdown
    result["pair_matrix_sha256"] = sha(folder / "matrix.json")
    result["magic_log_sha256"] = sha(folder / "magic.log")
    result["tcl_sha256"] = sha(src)
    result["exact_matrix_match"] = total > 0 and matrix == distributed
    return result


def read_gds(path):
    layout = k.Layout()
    layout.read(str(path))
    top = layout.top_cell()
    archived = k.Layout()
    archived.read(str(path.parent / "layout.oas"))
    # OASIS keeps non-mask metadata and boxes. Compare exact DBUs and every mask shape.
    flags = k.LayoutDiff.Silent | k.LayoutDiff.BoxesAsPolygons | k.LayoutDiff.NoProperties
    same_geometry = layout.dbu == archived.dbu and k.LayoutDiff().compare(top, archived.top_cell(), flags, 0)
    unit = layout.dbu
    bb = top.bbox()
    drawings, pins, labels, inventory = {}, defaultdict(list), defaultdict(list), {}
    for li in layout.layer_indices():
        info = layout.get_info(li)
        pair = (info.layer, info.datatype)
        shapes = 0
        if pair in LAYERS:
            polygons = []
            for polygon in k.Region(top.begin_shapes_rec(li)).each():
                parts = polygon.decompose_trapezoids() if polygon.holes() else [polygon]
                polygons.extend([[(v.x * unit, v.y * unit) for v in part.each_point_hull()] for part in parts])
                shapes += 1
            if polygons:
                drawings[pair] = polygons
        elif info.datatype == 16 or info.datatype == 5:
            it = top.begin_shapes_rec(li)
            while not it.at_end():
                shape = it.shape()
                if info.datatype == 5 and shape.is_text():
                    text = shape.text.transformed(it.trans())
                    labels[info.layer].append((text.string, k.Point(text.x, text.y)))
                if info.datatype == 16 and not shape.is_text():
                    pins[info.layer].append(shape.polygon.transformed(it.trans()))
                shapes += 1
                it.next()
        elif layout.cells() == 1:
            shapes = top.shapes(li).size()
        else:
            shapes = k.Region(top.begin_shapes_rec(li)).count()
        inventory[f"{info.layer}/{info.datatype}"] = shapes
    markers = []
    for layer, shapes in sorted(pins.items()):
        for polygon in shapes:
            names = [name for name, point in labels[layer] if polygon.inside(point)]
            if len(names) != 1:
                raise ValueError(f"Expected one label for a pin-purpose marker on layer {layer}, found {names}")
            center = polygon.bbox().center()
            markers.append({"name": names[0], "layer": layer, "x_um": center.x * unit, "y_um": center.y * unit})
    coords = [v * unit for v in (bb.left, bb.bottom, bb.right, bb.top)]
    return {"top": top.name, "dbu_um": unit, "bbox_um": coords, "width_um": bb.width() * unit,
            "oas_mask_match": same_geometry,
            "height_um": bb.height() * unit, "bbox_area_um2": bb.width() * bb.height() * unit**2,
            "mask_counts": inventory, "pins": sorted(markers, key=lambda p: p["name"])}, drawings


def dimensions(source, actual):
    def grouped(netlist):
        out = defaultdict(list)
        for model, dims, _ in netlist["devices"].values():
            out[model].append(dims)
        return {key: sorted(values) for key, values in out.items()}

    a, b = grouped(source), grouped(actual)
    if {key: len(v) for key, v in a.items()} != {key: len(v) for key, v in b.items()}:
        raise ValueError("Reference and GDS differ in the unmerged model inventory")
    return {model: {"count": len(a[model]), "max_sorted_dimension_delta_nm":
                   round(max(abs(x - y) for v, w in zip(a[model], b[model]) for x, y in zip(v, w)) * 1000, 6)}
            for model in a}


def draw_mask(ax, item, drawings, overview=False):
    ax.set_facecolor(INK)
    ax.set_aspect("equal")
    ax.set_xlim(0, 300)
    ax.set_ylim(0, 300)
    ax.set_xticks(range(0, 301, 100 if overview else 50))
    ax.set_yticks(range(0, 301, 100 if overview else 50))
    ax.set_axisbelow(True)
    ax.grid(color=GRID, alpha=.55, linewidth=.5)
    for spine in ax.spines.values():
        spine.set_color("#496276")
    ax.tick_params(colors=NOTE, labelsize=8)
    for key, (_, color, alpha) in LAYERS.items():
        if key in drawings:
            ax.add_collection(PolyCollection(drawings[key], facecolors=color, edgecolors="none", alpha=alpha))
    ax.add_patch(Rectangle((10, 10), 280, 280, fill=False, color="#acbfc9",
                           linewidth=.65, linestyle=(0, (4, 3))))
    points = item["geometry"]["pins"]
    ax.scatter([p["x_um"] for p in points], [p["y_um"] for p in points], s=9 if overview else 21,
               c=FG, edgecolors=PAPER, linewidth=.6, zorder=9)
    ax.set_xlabel("x (µm)", color=NOTE, fontsize=9)
    ax.set_ylabel("y (µm)", color=NOTE, fontsize=9)


def legend(fig, items, y):
    present = set(key for _, visual in items for key in visual)
    handles = [Patch(facecolor=color, label=label) for key, (label, color, _) in LAYERS.items() if key in present]
    fig.legend(handles=handles, loc="lower center", bbox_to_anchor=(.5, y),
               frameon=False, labelcolor=FG, ncol=len(handles), fontsize=9,
               handlelength=1.2, handleheight=.9, columnspacing=1.4)


def render(items, out):
    for item, visual in items:
        top, geo = item["kind"], item["geometry"]
        fig = plt.figure(figsize=(12, 9), facecolor=PAPER)
        draw_mask(fig.add_axes([.073, .19, .55, .73333]), item, visual)
        fig.text(.075, .96, BLOCKS[top][0], size=18, weight="bold", color=FG)
        fig.text(.67, .90, "RESISTOR INDUST    /    SKY130A", size=10, color=NOTE)
        fig.text(.67, .842, top, size=14, weight="bold", color=FG, family="monospace")
        fig.text(.67, .795, "GDS mask bounds", size=11, color=NOTE)
        fig.text(.67, .75, f"{geo['width_um']:.2f} × {geo['height_um']:.2f} µm", size=16, color=FG)
        fig.text(.67, .701, f"{geo['bbox_area_um2']:,.0f} µm²     /     {item['primitive_count']} primitives", color=NOTE)
        fig.text(.67, .627, "Port centers (µm)", weight="bold", size=12, color=FG)
        fig.text(.67, .58, f"{'Pin':<6} {'Metal':>5}  {'x':>7}  {'y':>7}", family="monospace", color=NOTE)
        for i, pin in enumerate(geo["pins"]):
            label = f"{pin['name']:<6} {'M'+str(pin['layer']-67):>5}  {pin['x_um']:>7.2f}  {pin['y_um']:>7.2f}"
            fig.text(.67, .54 - .04*i, label, family="monospace", color=FG)
        fig.text(.67, .185, "GDS SHA-256   " + item["sha256"][top + ".gds"][:16] + "…", color=NOTE, size=9)
        legend(fig, [(item, visual)], .08)
        fig.text(.075, .043, "KLayout readback   /   Selected mask layers, via cuts hidden   /   White dots mark terminals   /   Dashed outline marks the 10 µm edge clearance", size=9, color=NOTE)
        for ext in ("png", "pdf"):
            fig.savefig(out / f"{top}.{ext}", dpi=180, facecolor=PAPER)
        plt.close(fig)
    if len(items) != 3:
        return
    fig = plt.figure(figsize=(17, 7.6), facecolor=PAPER)
    fig.text(.042, .933, "Three analog macros on SKY130A", color=FG, size=20, weight="bold")
    fig.text(.042, .883, "Resistor Indust   /   Independent 300 × 300 µm envelopes   /   10 µm edge clearance   /   Drawn at the same scale", color=NOTE, size=11)
    for i, (item, visual) in enumerate(items):
        left = .042 + i*.327
        ax = fig.add_axes([left, .218, .274, .274*17/7.6])
        draw_mask(ax, item, visual, True)
        geo = item["geometry"]
        fig.text(left, .842, BLOCKS[item["kind"]][0], weight="bold", color=FG, size=12)
        fig.text(left, .112, f"{geo['width_um']:.2f} × {geo['height_um']:.2f} µm    /    {item['primitive_count']} primitives    /    {len(geo['pins'])} ports", color=FG, size=10)
    legend(fig, items, .041)
    fig.text(.042, .019, "KLayout readback from the three GDS files. Selected mask layers are shown without via cuts. White dots locate terminal markers.", color=NOTE, size=9)
    for ext in ("png", "pdf"):
        fig.savefig(out / f"layouts.{ext}", facecolor=PAPER, dpi=180)
    plt.close(fig)


def verify_provenance(folder, hashes):
    top = folder.name
    gds, bundle = top + ".gds", top + ".register.zip"
    record = json.loads((folder / "verification.json").read_bytes())
    with zipfile.ZipFile(folder / bundle) as z:
        info = json.loads(z.read("manifest.json"))
        archived = json.loads(z.read("project.json"))
        original = json.loads((folder / "project.json").read_bytes())
        portable = (
            info["format"] == "register-project-v1" and info["project_id"] == record["project_id"]
            and info["revision"] == record["revision"] and info["geometry_hash"] == record["geometry_hash"]
            and archived["project_id"] == info["project_id"] and archived["edition"] == "indust"
            and all(archived.get(key) == value for key, value in original.items())
            and set(info["files"]) == {"project.json", "layout.oas", "pdk-lock.json"}
            and all(hashlib.sha256(z.read(name)).hexdigest() == digest for name, digest in info["files"].items())
            and all(info["files"][name] == hashes[name] for name in ("layout.oas", "pdk-lock.json"))
        )
    checks = {"project_bundle_and_snapshot": portable and record["roundtrip"] is True
              and record["bundle_sha256"] == hashes[bundle] and record["gds_sha256"] == hashes[gds]
              and record["cell"] == top and record["edition"] == "indust"}
    outputs = {
        "drc": ["magic-drc.log", "drc.tcl", "markers.tsv", "drc-status.json"],
        "lvs": ["magic-extract.log", "extract-lvs.tcl", "netgen-lvs.log", "lvs.log", "lvs.json",
                "layout.spice", "reference.spice"],
        "pex": ["magic-pex.log", "pex.tcl", "pex-quality.json", "pex.spice",
                top + ".sim", top + ".nodes", top + ".ext", top + ".res.ext"],
    }
    schematic = set()
    for task, names in outputs.items():
        job = record["jobs"][task]
        manifest = json.loads((folder / (task + "-manifest.json")).read_bytes())
        artifacts = {Path(p).name: h for p, h in manifest["artifacts"].items()}
        schematic.add(manifest["schematic_hash"])
        checks[task + "_current_inputs_and_native_outputs"] = (
            manifest["project_id"] == record["project_id"] and manifest["cell"] == top
            and manifest["run_id"] == job["id"] and job["revision"] == manifest["revision"] == record["revision"]
            and job["freshness"] == "current" and manifest["pdk"]["pdk_id"] == "sky130A"
            and job["execution_status"] == manifest["execution_status"] == "completed"
            and job["analysis_result"] == manifest["analysis_result"] == "pass"
            and bool(manifest["commands"]) and all(c["returncode"] == 0 for c in manifest["commands"])
            and manifest["layout_hash"] == artifacts["input.oas"] == job["input_oas_sha256"] == hashes["layout.oas"]
            and artifacts[gds] == job["input_gds_sha256"] == hashes[gds]
            and artifacts["stdout.log"] == hashes[task + "-stdout.log"]
            and all(artifacts[name] == hashes[name] for name in names)
        )
    checks["common_schematic_hash"] = len(schematic) == 1 and bool(next(iter(schematic)))
    return checks


def examine(folder, out, args):
    kind = folder.name
    gds = folder / f"{kind}.gds"
    geo, drawings = read_gds(gds)
    reference, layout, pex = [parse(folder / name) for name in ("reference.spice", "layout.spice", "pex.spice")]
    status = json.loads((folder / "drc-status.json").read_text())
    markers = (folder / "markers.tsv").read_text().splitlines()
    quality = json.loads((folder / "pex-quality.json").read_text())
    pins = BLOCKS[kind][1].split()
    metrics, matrix = rc_audit(layout, pex)
    extraction_log = (folder / "magic-pex.log").read_text(errors="replace")
    metrics["native_node_errors"] = re.findall(r"Error in extracting node\s+(\S+)", extraction_log)
    metrics["orphan_attachments"] = [row for row in extraction_log.splitlines() if "Orphaned node" in row]
    metrics["undersized_contact_warnings"] = [row for row in extraction_log.splitlines() if "smaller than extract section" in row]
    native = verify_lvs(folder, kind, pins)
    bbox = geo["bbox_um"]
    models = dimensions(reference, layout)
    hashes = {f.name: sha(f) for f in sorted(folder.iterdir()) if f.is_file()}
    checks = {
        **verify_provenance(folder, hashes),
        "mask_and_oasis_equal_at_zero_dbu_tolerance": geo["oas_mask_match"],
        "unmerged_model_dimensions": all(group["max_sorted_dimension_delta_nm"] == 0 for group in models.values()),
        "direct_mask_envelope": min(bbox[:2]) >= 10 and max(bbox[2:]) <= 290 and geo["bbox_area_um2"] > 0,
        "direct_pin_labels": Counter(pin["name"] for pin in geo["pins"]) == Counter(pins),
        "single_named_top": all(c["top"] == kind for c in (reference, layout, pex, geo)),
        "port_sets": all(Counter(c["ports"]) == Counter(pins) for c in (reference, layout, pex)),
        "poly_active_metal_mim_present": all(key in drawings for key in ((65,20), (66,20), (68,20), (69,20), (70,20), (71,20), (89,44))),
        "drc_zero_markers": status["marker_count"] == len(markers) == 0,
        **native,
        "netlist_rc_counts": len(pex["r"]) == quality["resistors"] and len(pex["c"]) == quality["capacitors"],
        "complete_net_coverage": quality["net_counts"]["extracted"] == quality["net_counts"]["output"]
                                 == metrics["mapped_nets"],
        "no_contact_warnings": not metrics["undersized_contact_warnings"] and not quality["contact_warnings"],
        "no_native_extraction_errors": not metrics["native_node_errors"] and not metrics["orphan_attachments"]
                                       and "Couldn't find wire" not in extraction_log,
        "valid_distributed_rc": quality["valid"] is True and not quality["invalid_elements"]
                                and metrics["positive_resistors"] > 0 and metrics["positive_capacitors"] > 0,
        "pex_terminal_correspondence": not any(metrics[k] for k in
                                            ("shorted_nets", "split_nets", "unassigned_capacitors", "unassigned_resistors")),
    }
    item = dict(kind=kind, geometry=geo, model_inventory=models, primitive_count=len(layout["devices"]),
                checks=checks, readback_passed=all(checks.values()), distributed_rc=metrics,
                sha256=hashes)
    if args.cap_only:
        item["independent_capacitance"] = cap_audit(gds, out / kind, args.pdk, args.magic, kind, layout, matrix)
        checks["capacitance_pair_matrix_conserved"] = item["independent_capacitance"]["exact_matrix_match"]
        item["readback_passed"] = all(checks.values())
    return item, drawings


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    base = Path.home() / ".local/share/resistor"
    parser.add_argument("root", type=Path, nargs="?", default=Path(".runtime/physical"))
    parser.add_argument("--block", choices=BLOCKS)
    parser.add_argument("--cap-only", action="store_true", help="Run an additional same-GDS C-only extraction")
    parser.add_argument("--magic", type=Path, default=base / "tools/bin/magic")
    parser.add_argument("--pdk", type=Path, default=base / "pdks/sky130A")
    args = parser.parse_args()
    out = args.root / "review"
    out.mkdir(exist_ok=True, parents=True)
    items = []
    for kind in ([args.block] if args.block else BLOCKS):
        item, visual = examine(args.root / kind, out, args)
        items.append((item, visual))
        print(kind, "readback", item["readback_passed"], "failed checks",
              [k for k, v in item["checks"].items() if not v], "matrix L1",
              item.get("independent_capacitance", {}).get("relative_L1"), flush=True)
    render(items, out)
    records = [item for item, _ in items]
    report = dict(schema_version=1, edition="indust", script_sha256=sha(Path(__file__)),
                  klayout=k.__version__, matplotlib=matplotlib.__version__,
                  scope="GDS/OASIS mask, project bundle, report and PEX checks. With --cap-only the exact same-GDS capacitance pair matrix is required. No foundry signoff.",
                  blocks=records, all_readbacks_passed=all(item["readback_passed"] for item in records),
                  capacitance_matrix_consistent=all(item["independent_capacitance"]["matrix_consistent"]
                                                     for item in records) if args.cap_only else None,
                  manufacturing_signoff=False)
    record_name = f"{args.block}-audit.json" if args.block else "audit.json"
    (out / record_name).write_text(json.dumps(report, indent=2) + "\n")
    if not report["all_readbacks_passed"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
