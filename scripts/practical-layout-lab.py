"""Run each analog macro through Resistor's physical engine in an isolated workspace."""
import argparse
import base64
import json
import os
import shutil
import runpy
import sys
import tempfile
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'workers/eda'))
os.environ['MOS_STATE'] = tempfile.mkdtemp(prefix='resistor-analog-')
os.environ['MOS_WORKSPACE'] = os.environ['MOS_STATE']
os.environ['MOS_RUNTIME_KIND'] = 'linux-native'
os.environ['RESISTOR_EDITION'] = 'indust'
import server as S
import practical_analog as P
import floorplan
import geometry


def check_replay(kind, folder):
    """The masks must be byte-identical. Re-extraction may renumber internal R nodes."""
    out = folder/'app-replay'
    result = json.loads((out/'replay.json').read_text())
    reduction = json.loads((out/'pex-reduction.json').read_text())
    quality = json.loads((out/'pex-quality.json').read_text())
    reading = runpy.run_path(str(ROOT/'scripts/practical-layout-review.py'))
    parse = reading['parse']
    original = parse(folder/'layout.spice')
    metrics, caps = reading['rc_audit'](original, parse(out/'pex.spice'))
    baseline, expected = reading['rc_audit'](original, parse(folder/'pex.spice'))
    same = result['same_input']
    checks = dict(
        identical_masks=same[kind+'.gds'] and same['layout.oas'],
        same_bundle=S.profile.sha(folder/(kind+'.register.zip'))==result['bundle_sha256'],
        same_nets=metrics['mapped_nets']==baseline['mapped_nets']==quality['net_counts']['output'],
        clean_extraction=quality['valid'] and not quality['contact_warnings'],
        topology=not any(metrics[k] for k in ('shorted_nets','split_nets','unassigned_resistors','unassigned_capacitors')),
        exact_net_capacitances=caps==expected,
        preserves_C=reduction['capacitors_changed']==0 and not reduction['approximation'],
        input_hash=S.profile.sha(out/'pex.spice')==reduction['original_sha256'],
        output_hash=S.profile.sha(out/'pex-simulation.spice')==reduction['simulation_sha256'],
        post_layout=result['execution_status']=='completed' and result['freshness']=='current'
                    and result['analysis_stage']=='post-layout' and result['analysis_result']=='pass'
                    and result['reference_verification']['pass'] is True)
    S.dump(out/'replay-audit.json', dict(checks=checks, all_passed=all(checks.values()),
        reextracted=metrics, original_R_count=baseline['interconnect_resistors'],
        byte_identical_pex=same['pex.spice'], scope='Topology, C matrix and directed response. R segmentation may differ.'))
    print(kind, 'replay failures', [k for k, ok in checks.items() if not ok], flush=True)
    return all(checks.values())


def replay(kind, folder):
    """Reopen the portable project and use the same post-layout path as the UI."""
    expected = json.loads((folder/'verification.json').read_text())
    bundle = folder/(kind+'.register.zip')
    if S.profile.sha(bundle) != expected['bundle_sha256']:
        raise ValueError('Project archive checksum mismatch.')
    project = S.import_bundle(dict(mode='new', command_id=uuid.uuid4().hex,
        bundle_base64=base64.b64encode(bundle.read_bytes()).decode('ascii')))
    if project['runs'] or project['cell'] != kind:
        raise ValueError('Imported project retained runs or changed cell.')
    run = S.start_job(dict(project_id=project['id'], expected_revision=project['revision'],
        analysis='tran', post_layout=True, corner='tt', supply_V=1.8, temperature_C=27), 'simulation')
    while run['execution_status'] in ('queued','running'):
        time.sleep(.5)
        run = S.get_run(run['id'])
    source = Path(run['manifest_path']).parent
    out = folder/'app-replay'
    out.mkdir(exist_ok=False)
    for f in source.iterdir():
        if f.suffix in ('.json','.spice','.log','.dat') and f.name not in ('project.json','models.spice'):
            shutil.copyfile(f, out/f.name)
    result = {k:run.get(k) for k in ('id','revision','execution_status','analysis_stage','analysis_result',
                                      'message','tool','elapsed_s','parasitics','freshness','measurements','reference_verification')}
    print(kind, run['execution_status'], run['message'], source, flush=True)
    result['bundle_sha256'] = expected['bundle_sha256']
    result['same_input'] = {f:S.profile.sha(folder/f)==S.profile.sha(source/f) for f in (kind+'.gds','pex.spice')}
    result['same_input']['layout.oas'] = S.profile.sha(folder/'layout.oas') == S.profile.sha(source/'input.oas')
    S.dump(out/'replay.json', result)
    return check_replay(kind,folder)


def verify(kind, folder):
    folder.mkdir(parents=True, exist_ok=False)
    p = S.rpc('starter.create', dict(preset_id='physical_'+kind, mode='nominal',
                                    command_id=uuid.uuid4().hex))
    pid = p['id']
    route = S.STATE/'projects'/pid/'generator'/'routing-report.json'
    shutil.copyfile(route, folder/'routing-report.json')
    snapshot = S.snapshot_dir(p)
    for file in ('project.json', 'layout.oas', 'pdk-lock.json'):
        shutil.copyfile(snapshot/file, folder/file)
    bundle = S.export_bundle(dict(project_id=pid, inline=True))
    shutil.copyfile(bundle['path'], folder/(kind+'.register.zip'))
    restored = S.import_bundle(dict(mode='new', bundle_base64=bundle['bundle_base64'], command_id=uuid.uuid4().hex))
    layout = S.load_layout(restored)
    physical = floorplan.enforce(layout, kind, p['chip_limits'])
    if restored['schematic'] != p['schematic'] or restored['runs'] or geometry.semantic_hash(layout, layout.cell(kind)) != bundle['geometry_hash']:
        raise ValueError('Project round-trip changed reference or mask geometry, or copied a prior run.')
    record = dict(edition='indust', cell=kind, project_id=pid, revision=p['revision'],
                  geometry_hash=bundle['geometry_hash'], bundle_sha256=bundle['sha256'],
                  roundtrip=True, floorplan=physical, jobs={}, manufacturing_signoff=False)
    print(kind, physical['used_width_um'], physical['used_height_um'], pid, flush=True)
    for task in ('drc', 'lvs', 'pex'):
        run = S.start_job(dict(project_id=pid, expected_revision=p['revision']), task)
        while run['execution_status'] in ('queued', 'running'):
            time.sleep(.15)
            run = S.get_run(run['id'])
        source = Path(run['manifest_path']).parent
        if S.profile.sha(source/'input.oas') != S.profile.sha(snapshot/'layout.oas'):
            raise ValueError('Job input differs from the OASIS snapshot.')
        gds = source/(kind+'.gds')
        if task == 'drc':
            actual = S.geo.k.Layout()
            actual.read(str(gds))
            if geometry.semantic_hash(actual, actual.cell(kind)) != bundle['geometry_hash']:
                raise ValueError('GDS does not match the archived OASIS.')
            shutil.copyfile(gds, folder/gds.name)
        if S.profile.sha(gds) != S.profile.sha(folder/gds.name):
            raise ValueError('Verification jobs used different GDS streams.')
        for f in source.iterdir():
            if f.suffix in ('.tsv','.tcl','.json','.spice','.log','.nodes','.sim','.ext') and f.name != 'project.json':
                name = task+'-'+f.name if f.name in ('manifest.json','stdout.log','evidence.json') else f.name
                shutil.copyfile(f, folder/name)
        record['jobs'][task] = {k:run.get(k) for k in ('id','revision','execution_status','analysis_result',
                                                        'message','tool','elapsed_s','parasitics','freshness')}
        record['jobs'][task]['input_gds_sha256'] = S.profile.sha(gds)
        record['jobs'][task]['input_oas_sha256'] = S.profile.sha(source/'input.oas')
        record['gds_sha256'] = S.profile.sha(folder/gds.name)
        S.dump(folder/'verification.json', record)
        print(kind, task, run['execution_status'], run['analysis_result'], run['message'], flush=True)
        if run['execution_status'] != 'completed' or run['analysis_result'] != 'pass' or run['freshness'] != 'current':
            return False
    return True


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--kind', choices=sorted(P.CATALOG))
    parser.add_argument('--out', type=Path, required=True)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--replay', action='store_true', help='Run post-layout TT transient from existing exported bundles.')
    mode.add_argument('--check-replay', action='store_true', help='Read back retained post-layout runs without executing solvers.')
    args = parser.parse_args()
    print('Isolated engine state', S.STATE, flush=True)
    results = []
    for name in ([args.kind] if args.kind else P.CATALOG):
        try:
            operation = check_replay if args.check_replay else replay if args.replay else verify
            results.append(operation(name, args.out.resolve()/name))
        except Exception as error:
            import traceback
            traceback.print_exc()
            print(getattr(error,'details',None), flush=True)
            results.append(False)
    sys.exit(0 if all(results) else 1)
