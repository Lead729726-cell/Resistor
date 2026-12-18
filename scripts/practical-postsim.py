"""Compare SKY130 physical schematic and extracted RC under the same directed tests.

Run with the Resistor EDA Python environment, PDK_ROOT and ngspice on PATH.
The input netlists are the flat physical reference and the original Magic PEX
from the same layout verification. This script does not grant DRC/LVS approval.
"""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'workers/eda'))
import design_tools as design
import native
import pex_reduce
import practical_analog as circuits
import practical_passives
import profile

CONDITIONS = (('tt', 1.8, 27), ('ss', 1.6, 85), ('ff', 1.8, -40), ('ss', 1.62, 125))
BAD_LOG = re.compile(
    r'fatal error|timestep too small|unknown subckt|singular matrix|error on line|'
    r'simulation interrupted|simulation\(s\) aborted|^\s*error:|doanalyses:|'
    r'no such vector|no circuit loaded|failed to converge', re.I | re.M)


def save_json(file, data):
    file.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + '\n', encoding='utf-8')


def read_netlist(file, cell, ports, extracted, *, capacitance_only=False):
    """Check geometry units, top/pins and extracted real R/C without editing the original."""
    content = re.sub(r'\n\s*\+\s*', ' ', file.read_text())
    tops = re.findall(r'(?im)^\s*\.subckt[ \t]+(\S+)[ \t]+([^\n]+)', content)
    if len(tops) != 1 or tops[0][0].lower() != cell.lower():
        raise ValueError(f'Expected one flat {cell} in {file}')
    pins = [n.upper() for n in tops[0][1].split()]
    if sorted(pins) != sorted(ports):
        raise ValueError(f'{file} top pin mismatch {pins}, expected {ports}')
    counts = Counter()
    linear = {'R': [], 'C': []}
    allowed = set(native.MODEL_KIND) | set(native.PASSIVE_MODELS)
    for row in content.splitlines():
        # Magic may append "$ **FLOATING" to a distributed terminal.
        # Count the actual element; preserve original annotations in the file.
        f = re.split(r'\s+\$', row, maxsplit=1)[0].split()
        if not f or f[0].startswith('*') or f[0].lower() in ('.subckt', '.ends'):
            continue
        if f[0][0].upper() == 'X':
            model = [v for v in f if v in allowed]
            if len(model) != 1:
                raise ValueError('Unknown or missing physical primitive in ' + row)
            counts[model[0]] += 1
            props = {k.lower(): float(v) for k, v in re.findall(r'\b([lw])=(\S+)', row, re.I)}
            if 'l' not in props or any(not .1 <= x <= 1000 for x in props.values()):
                raise ValueError('Physical device dimensions must be µm before application of scale=1e-6: ' + row)
        elif extracted and f[0][0].upper() in linear and len(f) == 4:
            value = pex_reduce.number(f[3], allow_zero=True)
            if value is None:
                raise ValueError('Negative, invalid or non-finite parasitic in ' + row)
            linear[f[0][0].upper()].append(value)
        else:
            raise ValueError(f'Unexpected SPICE line in {file}: {row}')
    if not set(native.MODEL_KIND).issubset(counts) or not set(native.PASSIVE_MODELS).intersection(counts):
        raise ValueError('Expected physical MOS and passive models.')
    if capacitance_only and (not any(linear['C']) or linear['R']):
        raise ValueError('The capacitance-only diagnostic must include extracted C and no distributed R.')
    if extracted and not capacitance_only and any(not any(values) for values in linear.values()):
        raise ValueError('Post-layout RC requires both positive extracted R and C.')
    return dict(file=file.name, sha256=profile.sha(file), pins=pins, primitive_counts=dict(counts),
                distributed_R=len(linear['R']), distributed_C=len(linear['C']),
                floating_annotations=content.count('**FLOATING'),
                zero_R=linear['R'].count(0), zero_C=linear['C'].count(0))


def traces(file, names, units, analysis):
    rows = file.read_text().splitlines()
    if not rows or rows[0].split()[1:] != ['mos_wave_' + str(i) for i in range(len(names))]:
        raise ValueError('Unexpected ngspice wrdata header.')
    values = [[float(v) for v in row.split()] for row in rows[1:] if row.strip()]
    if not values or any(len(v) != len(names) + 1 or not all(map(math.isfinite, v)) for v in values):
        raise ValueError('Empty, incomplete or non-finite actual ngspice data.')
    axis = [v[0] for v in values]
    if any(x >= y for x, y in zip(axis, axis[1:])):
        raise ValueError('Sample axis not strictly increasing.')
    if analysis == 'op' and len(axis) != 1:
        raise ValueError('Unexpected operating point count.')
    if analysis == 'ac' and (axis[0] > 10 or axis[-1] < .99999e8):
        raise ValueError('Incomplete frequency sweep.')
    return [dict(name=name, unit=unit, x=axis, y=[v[i+1] for v in values])
            for i, (name, unit) in enumerate(zip(names, units))]


def key_metrics(measured, waves):
    keys = ('supply_power_W', 'supply_current_A', 'zero_input_offset_V', 'tracking_offset_V',
            'gain_error_ratio', 'transimpedance_V_per_A', 'low_frequency_transimpedance_V_per_A',
            'rising_threshold_V', 'falling_threshold_V', 'hysteresis_V', 'zero_return_error_V')
    result = {k: measured[k] for k in keys if measured.get(k) is not None}
    if measured.get('supply', {}).get('available'):
        result['average_power_W'] = measured['supply']['average_power_W']
    cycles = measured.get('sample_hold_cycles')
    if cycles:
        for name in ('acquisition_error_V', 'hold_error_V', 'hold_droop_V', 'switching_step_V'):
            result['max_abs_' + name] = max(abs(c[name]) for c in cycles)
    gain = next((w for w in waves if w['name'] == 'transimpedance_magnitude'), None)
    if gain:
        target = gain['y'][0] / math.sqrt(2)
        for x0, x1, y0, y1 in zip(gain['x'], gain['x'][1:], gain['y'], gain['y'][1:]):
            if y0 >= target > y1 > 0:
                fraction = math.log(target / y0) / math.log(y1 / y0)
                result['first_half_power_Hz'] = x0 * (x1 / x0) ** fraction
                break
    return result


def make_deck(project, folder, settings, netlist, sub, model):
    deck, names, units, xunit, xlabel = circuits.spice_tb(
        project, folder, settings, Path('..') / netlist.name, Path('..') / model.name, sub)
    text = deck.read_text()
    fixtures = practical_passives.fixture_lines(project['design_template']['id'], project['design_template']['parameters'])
    for line in fixtures:
        if text.splitlines().count(line) != 1:
            raise ValueError('Physical fixture must appear exactly once: ' + line)
    if settings['analysis'] == 'ac':
        observe = ['v(OUT)']
    else:
        observe = [v.removeprefix('-') for v in re.findall(r'^let mos_wave_\d+ = (.+)$', text, re.M)]
    # Save only the observed vectors. All extracted devices remain in the solve.
    text = text.replace('.control\n', '.options klu\n.control\nsave ' + ' '.join(observe) + '\n')
    text = text.replace('write waveform.raw all\n', '')
    deck.write_text(text)
    return deck, names, units, xunit, xlabel


def characterize(project, out, netlist, description, settings, stage, label, solver, timeout):
    started = time.monotonic()
    folder = out / (label + '-' + stage)
    folder.mkdir()
    action = settings['analysis']
    model = out / ('supported-' + settings['corner'] + '.spice')
    row = dict(stage=stage, condition=settings, path=folder.name, netlist_sha256=description['sha256'],
               model_deck_sha256=profile.sha(model), execution_status='failed', criteria_passed=None)
    log = folder / 'ngspice.log'
    try:
        deck, names, units, xunit, xlabel = make_deck(project, folder, settings, netlist, description['pins'], model)
        row['command'] = [solver, '-b', deck.name]
        with log.open('wb') as stream:
            proc = subprocess.run(row['command'], cwd=folder, stdout=stream, stderr=subprocess.STDOUT, timeout=timeout)
        log_text = log.read_text(errors='replace')
        row['returncode'] = proc.returncode
        row['solver'] = ('KLU' if 'Using KLU' in log_text else
                         'SPARSE' if 'Using SPARSE' in log_text else 'unspecified')
        warnings = [line for line in log_text.splitlines() if re.search(r'warning|error|fail', line, re.I)]
        row['warning_lines'] = warnings[:15]
        if proc.returncode != 0 or BAD_LOG.search(log_text):
            raise RuntimeError('ngspice solve failed or convergence diagnostic found. See retained log.')
        waves = traces(folder / 'waveform.dat', names, units, action)
        row['traces'] = [dict(name=w['name'], unit=w['unit']) for w in waves]
        row['axis'] = dict(unit=xunit, name=xlabel, count=len(waves[0]['x']),
                           start=waves[0]['x'][0], end=waves[0]['x'][-1])
        run = dict(waveforms=waves)
        circuits.measurements(project, run, settings)
        checks = run['reference_verification']
        if not checks['checks'] or type(checks['pass']) is not bool:
            raise ValueError('Actual conditions require explicit criteria.')
        row.update(execution_status='completed', criteria_passed=checks['pass'], verification=checks,
                   measurements=run['measurements'], key_metrics=key_metrics(run['measurements'], waves))
    except Exception as exc:
        row['error'] = str(exc)
    row['elapsed_s'] = round(time.monotonic() - started, 3)
    row['files'] = {f.name: profile.sha(f) for f in sorted(folder.iterdir()) if f.is_file()}
    save_json(folder / 'result.json', row)
    print(json.dumps({key: row.get(key) for key in ('path', 'execution_status', 'criteria_passed', 'error', 'elapsed_s')}), flush=True)
    return row


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--kind', required=True, choices=circuits.CATALOG)
    parser.add_argument('--cell', help='Top name if different from template ID')
    parser.add_argument('--pre', required=True, type=Path, help='Dimensioned physical reference netlist')
    parser.add_argument('--pex', required=True, type=Path, help='Unmodified flat Magic RC extraction')
    parser.add_argument('--out', required=True, type=Path, help='New result directory')
    parser.add_argument('--nominal', action='store_true', help='Run the TT condition only, without the supplemental load')
    parser.add_argument('--jobs', type=int, default=3, choices=range(1, 9))
    parser.add_argument('--timeout', type=int, default=360)
    parser.add_argument('--reduce', action='store_true', help='Apply existing exact resistor-only star-mesh elimination')
    diagnostics = parser.add_mutually_exclusive_group()
    diagnostics.add_argument('--capacitance-only-diagnostic', action='store_true',
                             help='Accept an independent nominal C-only extraction, never a full RC verdict')
    diagnostics.add_argument('--coupled-rc-diagnostic', action='store_true',
                             help='Accept a derived sensitivity deck using lumped C with extracted R')
    args = parser.parse_args()
    if args.timeout <= 0:
        raise ValueError('Positive timeout required.')
    solver = shutil.which('ngspice')
    if not solver:
        raise SystemExit('ngspice is required.')
    kind, cell = args.kind, args.cell or args.kind
    diagnostic = args.capacitance_only_diagnostic
    coupled = args.coupled_rc_diagnostic
    if (diagnostic or coupled) and (not args.nominal or args.reduce):
        raise ValueError('Diagnostics require --nominal without --reduce.')
    if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*', cell):
        raise ValueError('Invalid top cell name.')
    spec = circuits.CATALOG[kind]
    meta = dict(id=kind, physical_adapter=True, parameters=circuits.parameters(kind, {}))
    project = dict(cell=cell, ports=spec['ports'], design_template=meta)
    out = args.out.resolve()
    out.mkdir(parents=True)
    post_name = 'cap-only.spice' if diagnostic else 'coupled-rc.spice' if coupled else 'pex.spice'
    files = {'pre': out / 'reference.spice', 'post': out / post_name}
    descriptions = {}
    for stage, source in [('pre', args.pre), ('post', args.pex)]:
        shutil.copyfile(source, files[stage])
        descriptions[stage] = read_netlist(files[stage], cell, spec['ports'], stage == 'post',
                                           capacitance_only=diagnostic and stage == 'post')
    if descriptions['pre']['primitive_counts'] != descriptions['post']['primitive_counts']:
        raise ValueError('Dimensioned primitive counts differ between reference and extracted netlist.')
    reduction = None
    if args.reduce:
        original = files['post']
        reduced, reduction = pex_reduce.reduce_text(original.read_text(), spec['ports'])
        files['post'] = out / 'pex-simulation.spice'
        files['post'].write_text(reduced)
        reduction['original'] = descriptions['post']
        descriptions['post'] = read_netlist(files['post'], cell, spec['ports'], True)
        save_json(out / 'pex-reduction.json', reduction)
    conditions = CONDITIONS[:1] if args.nominal else CONDITIONS
    plan = []
    models = {}
    for corner, supply, temperature in conditions:
        if corner not in models:
            high_poly = 'sky130_fd_pr__res_high_po_1p41' in descriptions['pre']['primitive_counts']
            deck = design.supported_model_deck(out, corner, high_poly=high_poly)
            models[corner] = dict(resources=design.model_resources(corner, high_poly=high_poly), filename=deck.name,
                                  sha256=profile.sha(deck))
        for analysis in spec['analyses']:
            settings = native.testbench({**circuits.settings(kind), 'corner': corner, 'supply_V': supply,
                                         'temperature_C': temperature, 'analysis': analysis})
            label = f'{corner}-{supply:g}V-{temperature}C-{analysis}'
            plan.append((label, settings))
    if not args.nominal and kind == 'adc_track_hold':
        settings = next(s for _, s in plan if s['analysis'] == 'tran' and s['corner'] == 'tt')
        plan.append(('tt-1.8V-27C-tran-load-2pF', native.testbench({**settings, 'load_F': 2e-12})))
    source_files = [Path(__file__), *(Path(module.__file__) for module in
                    (circuits, circuits.M, native, practical_passives, pex_reduce, design))]
    hashes = {p.name: profile.sha(p) for p in source_files}
    provenance = profile.ROOT.parent / 'provenance.json'
    report = dict(schema_version=1, edition='indust', checked_at=datetime.now(timezone.utc).isoformat(),
                  template_id=kind, cell=cell, netlists=descriptions, reduction=reduction,
                  comparison=('diagnostic-capacitance-only' if diagnostic else
                              'diagnostic-derived-lumped-capacitance-with-extracted-resistance' if coupled else
                              'distributed-rc'),
                  ngspice_version=subprocess.check_output([solver, '-v'], text=True).strip(),
                  executable_sha256=profile.sha(solver), model_decks=models, script_sha256=hashes,
                  pdk_provenance=json.loads(provenance.read_text()) if provenance.exists() else None,
                  fixtures=practical_passives.fixture_lines(kind, meta['parameters']),
                  limitations=['Public-model electrical comparison, independent DRC/LVS and extraction evidence required.',
                               'MOS conditions are directed joint points with typical process R/C.',
                               'External stimuli, output load and any listed sensor and leakage fixtures are ideal.',
                               'No mismatch, noise, corner yield, phase margin, foundry signoff or silicon qualification.'],
                  methods={'dimensions': 'µm with SPICE scale=1e-6',
                           'first_half_power_Hz': 'First downward magnitude crossing of the 10 Hz gain divided by sqrt(2), interpolating log magnitude against log frequency.',
                           'delta': 'post minus pre in the same SI units'},
                  planned_pairs=len(plan), pairs=[], completed=False, all_directed_criteria_passed=False)
    if diagnostic or coupled:
        report['limitations'].append('Separate sensitivity diagnostic. This does not replace the native distributed RC netlist.')
    if coupled:
        report['limitations'].append('Lumped capacitors from the same-layout capacitance-only extraction are attached to a distributed resistor network. Capacitance placement is approximate.')
    verification = args.pre.parent / 'verification.json'
    if verification.is_file():
        origin = json.loads(verification.read_text())
        if origin['cell'] != cell:
            raise ValueError('The verification record belongs to a different top cell.')
        report['origin'] = {key: origin[key] for key in ('cell', 'project_id', 'revision', 'geometry_hash', 'gds_sha256')}
        report['origin']['verification_sha256'] = profile.sha(verification)
    save_json(out / 'report.json', report)
    runs = {}
    with ThreadPoolExecutor(max_workers=args.jobs) as pool:
        tasks = {pool.submit(characterize, project, out, files[stage], descriptions[stage], settings,
                             stage, label, solver, args.timeout): (label, stage)
                 for label, settings in plan for stage in ('pre', 'post')}
        for task in as_completed(tasks):
            runs[tasks[task]] = task.result()
    for label, settings in plan:
        pre, post = (runs[(label, stage)] for stage in ('pre', 'post'))
        pre_metrics, post_metrics = pre.get('key_metrics', {}), post.get('key_metrics', {})
        delta = {k: post_metrics[k] - pre_metrics[k] for k in pre_metrics if k in post_metrics}
        report['pairs'].append(dict(label=label, condition=settings, pre=pre, post=post, delta=delta))
    report['summary'] = {
        stage: dict(planned=len(plan),
                    completed=sum(runs[label, stage]['execution_status'] == 'completed' for label, _ in plan),
                    passed=sum(runs[label, stage]['criteria_passed'] is True for label, _ in plan))
        for stage in ('pre', 'post')}
    report['source_stable'] = all(profile.sha(p) == hashes[p.name] for p in source_files)
    report['completed'] = report['source_stable'] and all(x['completed'] == len(plan) for x in report['summary'].values())
    report['all_directed_criteria_passed'] = report['completed'] and all(x['passed'] == len(plan) for x in report['summary'].values())
    save_json(out / 'report.json', report)
    print(json.dumps(dict(report=str(out / 'report.json'), summary=report['summary'], source_stable=report['source_stable'])))
    return 0 if report['all_directed_criteria_passed'] else 1


if __name__ == '__main__':
    sys.exit(main())
