"""Verify complete three-macro ngspice evidence offline, using only NumPy and Python.

Example: python scripts/practical-postsim-verify.py .runtime/sim/release --physical .runtime/release
Recompute selected measurements from raw samples without importing any EDA worker code.
Hashes establish consistency with local evidence files, not authenticity or foundry signoff.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path

import numpy as np


KINDS = ('sensor_current_tia', 'adc_track_hold', 'sensor_schmitt')
STAGES = ('pre', 'post')
CONDITIONS = (('tt', 1.8, 27), ('ss', 1.6, 85), ('ff', 1.8, -40), ('ss', 1.62, 125))
FIXTURES = {'sensor_current_tia': ['CSENSOR_EXT IIN VGND 5e-12'],
            'adc_track_hold': ['RLEAK_EXT HOLD VCM 1000000000'], 'sensor_schmitt': []}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_text(encoding='utf8'))


def verify_file(root, name, expected):
    path = (root / name).resolve()
    require(root in path.parents, f'File outside evidence directory: {path}')
    require(hashlib.sha256(path.read_bytes()).hexdigest() == expected, f'Hash mismatch: {path}')


def expected_tests(kind):
    analyses = ('op', 'ac', 'tran') if kind == KINDS[0] else ('op', 'tran')
    plan = {(corner, supply, temp, analysis, 1e-13)
            for corner, supply, temp in CONDITIONS for analysis in analyses}
    if kind == 'adc_track_hold':
        plan.add(('tt', 1.8, 27, 'tran', 2e-12))
    return plan


def remeasure(path, kind, run, counts):
    """Use independently interpolated window boundaries and SI units."""
    settings = run['condition']
    supply = settings['supply_V']
    metrics = run['key_metrics']
    names = [trace['name'] for trace in run['traces']]
    samples = np.loadtxt(path, skiprows=1, ndmin=2)
    require(samples.shape == (run['axis']['count'], len(names) + 1) and
            np.isfinite(samples).all(), f'Invalid waveform: {path}')
    t = samples[:, 0]
    require(len(t) and np.all(np.diff(t) > 0), f'Invalid sample axis: {path}')
    values = dict(zip(names, samples[:, 1:].T))
    counts['sample_rows'] += len(samples)

    def same(key, value):
        require(np.isclose(metrics[key], value, rtol=1e-7, atol=1e-12),
                f'{key} differs from raw measurement {value} in {path}')
        counts['independently_remeasured_values'] += 1

    if settings['analysis'] == 'ac':
        gain = values['transimpedance_magnitude']
        require(np.all(gain > 0) and t[0] == 10 and np.isclose(t[-1], 1e8), f'AC sweep: {path}')
        y = 20 * np.log10(gain / gain[0])
        half_power = -10 * np.log10(2)
        crossings = np.flatnonzero(y <= half_power)
        require(len(crossings), f'No half-power crossing: {path}')
        indices = [crossings[0], crossings[0] - 1]
        same('first_half_power_Hz', 10 ** np.interp(half_power, y[indices], np.log10(t[indices])))
        same('low_frequency_transimpedance_V_per_A', values['transimpedance_real'][0])
        same('gain_error_ratio', abs(gain[0] / 200000 - 1))
        return
    if settings['analysis'] == 'op':
        require(len(t) == 1 and values['supply_current'][0] > 0 and
                abs(values['VCM'][0] - supply / 2) <= .025, f'Operating point: {path}')
        same('supply_current_A', values['supply_current'][0])
        same('supply_power_W', values['supply_current'][0] * supply)
        return
    require(t[0] == 0 and t[-1] >= 3.2e-4 - 1e-15, f'Incomplete transient: {path}')
    t = t * 1e6

    def window(y, a, b):
        points = np.r_[a, t[(t > a) & (t < b)], b]
        return points, np.interp(points, t, y)

    def mean(y, a, b):
        x, samples = window(y, a, b)
        return np.sum(np.diff(x) * (samples[:-1] + samples[1:])) / (2 * (b - a))

    same('average_power_W', mean(values['supply_current'], 20, 320) * supply)
    require(metrics['average_power_W'] > 0, f'Unexpected power: {path}')
    out = values['OUT']
    if kind == 'sensor_current_tia':
        delta = out - values['VCM']
        current = values['input_current']
        step = mean(current, 110, 140) - mean(current, 25, 45)
        require(np.isclose(step, 1e-6, atol=1e-12), f'Wrong sensor stimulus: {path}')
        offset = mean(delta, 25, 45)
        gain = (mean(delta, 110, 140) - offset) / step
        same('transimpedance_V_per_A', gain)
        same('gain_error_ratio', abs(gain / -200000 - 1))
        same('zero_input_offset_V', offset)
        same('zero_return_error_V', mean(delta, 290, 315) - offset)
    elif kind == 'adc_track_hold':
        errors = {key: [] for key in ('hold_error', 'acquisition_error', 'hold_droop', 'switching_step')}
        for start in (0, 100, 200):
            expected = mean(values['VIN'], start + 60, start + 68)
            for name, a, b in (('hold_error', 90, 118), ('acquisition_error', 60, 68)):
                errors[name].append(np.abs(window(out, start + a, start + b)[1] - expected).max())
            for name, a, b in (('hold_droop', 90, 118), ('switching_step', 69.99, 70.05)):
                endpoints = np.interp([start + a, start + b], t, values['HOLD'])
                errors[name].append(abs(endpoints[1] - endpoints[0]))
        for name, results in errors.items():
            same('max_abs_' + name + '_V', max(results))
    else:
        changes = np.diff((out >= supply / 2).astype(int))
        edges = np.flatnonzero(changes)
        require(changes[edges].tolist() == [1, -1], f'Unexpected Schmitt crossing count: {path}')
        rise, fall = [np.interp(supply / 2, out[idx], values['VIN'][idx])
                      for idx in ([edges[0], edges[0] + 1], [edges[1] + 1, edges[1]])]
        same('rising_threshold_V', rise)
        same('falling_threshold_V', fall)
        same('hysteresis_V', rise - fall)


def verify_stage(folder, report, pair, stage, counts, warnings):
    kind = folder.name
    run = pair[stage]
    path = (folder / run['path']).resolve()
    require(path.parent == folder and path.name == pair['label'] + '-' + stage and
            run['stage'] == stage and run['condition'] == pair['condition'] and
            run == read(path / 'result.json'), f'Stage identity: {path}')
    checks = run['verification']['checks']
    require(run['returncode'] == 0 and run['execution_status'] == 'completed' and
            run['criteria_passed'] is True and run['verification']['pass'] is True and
            checks and all(row['pass'] is True for row in checks), f'Failed stage: {path}')
    require({'waveform.dat', 'ngspice.log', 'testbench.spice'} <= run['files'].keys(),
            f'Incomplete artifact list: {path}')
    for name, digest in run['files'].items():
        verify_file(path, name, digest)
    settings = run['condition']
    model = report['model_decks'][settings['corner']]
    netlist = report['netlists'][stage]
    require(run['netlist_sha256'] == netlist['sha256'] and run['model_deck_sha256'] == model['sha256'],
            f'Netlist or model mismatch: {path}')
    deck = (path / 'testbench.spice').read_text().splitlines()
    sub = 'XU ' + ' '.join(netlist['pins']) + ' ' + kind
    include = '.include "../' + netlist['file'] + '"'
    expected = [sub, include, '.include "../' + model['filename'] + '"',
                f'CLOAD OUT VGND {settings["load_F"]:.12g}', f'VDD VPWR VGND {settings["supply_V"]:.12g}',
                f'.temp {settings["temperature_C"]}', *FIXTURES[kind]]
    require(all(deck.count(row) == 1 for row in expected), f'Stimulus or pin mismatch: {path}')
    remeasure(path / 'waveform.dat', kind, run, counts)
    counts['checks'] += len(checks)
    counts['completed'] += 1
    counts[kind] += 1
    warnings.update(run['warning_lines'])
    return [row for row in deck if row not in (sub, include)]


def verify_macro(folder, source, counts, warnings):
    kind = folder.name
    report = read(folder / 'report.json')
    origin = report['origin']
    plan = expected_tests(kind)
    require(report['completed'] and report['source_stable'] and report['all_directed_criteria_passed']
            and report['cell'] == report['template_id'] == origin['cell'] == kind
            and report['comparison'] == 'distributed-rc' and report['reduction'] is None
            and report['planned_pairs'] == len(plan) == len(report['pairs'])
            and report['fixtures'] == FIXTURES[kind], f'Wrong report or coverage: {folder}')
    verify_file(source, 'verification.json', origin['verification_sha256'])
    verify_file(source, kind + '.gds', origin['gds_sha256'])
    for stage, filename in (('pre', 'reference.spice'), ('post', 'pex.spice')):
        netlist = report['netlists'][stage]
        require(netlist['file'] == filename, f'Wrong {stage} filename: {folder}')
        for directory in (source, folder):
            verify_file(directory, filename, netlist['sha256'])
    for model in report['model_decks'].values():
        verify_file(folder, model['filename'], model['sha256'])
    for pair in report['pairs']:
        key = tuple(pair['condition'][k] for k in ('corner', 'supply_V', 'temperature_C', 'analysis', 'load_F'))
        require(key in plan, f'Duplicate or unexpected condition: {kind} {key}')
        plan.remove(key)
        pre, post = [verify_stage(folder, report, pair, stage, counts, warnings) for stage in STAGES]
        require(pre == post, f'Testbenches differ beyond pin order and DUT include: {kind} {key}')
        counts['equivalent_testbenches'] += 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path, help='Simulation evidence directory containing all three reports')
    parser.add_argument('--physical', type=Path, help='Physical root with GDS, verification and both SPICE files')
    args = parser.parse_args()
    root = args.root.resolve()
    physical = (args.physical or root.parent.parent / root.name).resolve()
    counts, warnings = Counter(), Counter()
    for kind in KINDS:
        verify_macro(root / kind, physical / kind, counts, warnings)
    plots = read(root / 'plot-provenance.json')
    require(plots['source_sha256'] and set(plots['output_sha256']) ==
            {'pre-post-waveforms.png', 'pre-post-waveforms.pdf'}, 'Missing figure provenance')
    for group in ('source_sha256', 'output_sha256'):
        for name, digest in plots[group].items():
            verify_file(root, name, digest)
    print(json.dumps(dict(verified=True, counts=counts, warning_lines=warnings), indent=2))


if __name__ == '__main__':
    main()
