"""Render nominal pre/post comparison from hash-verified distributed-RC ngspice runs."""
import argparse
import hashlib
import json
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
import numpy as np


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_pair(root, kind, analysis, sources):
    path = root / kind
    report = json.loads((path / 'report.json').read_text())
    if report['comparison'] != 'distributed-rc' or report['reduction'] is not None:
        raise ValueError('Figure requires actual unreduced distributed-RC data.')
    out = {}
    for stage in ('pre', 'post'):
        folder = path / f'tt-1.8V-27C-{analysis}-{stage}'
        result = json.loads((folder / 'result.json').read_text())
        settings = result['condition']
        if (result['stage'] != stage or result['execution_status'] != 'completed' or
                settings['analysis'] != analysis or settings['corner'] != 'tt' or
                settings['temperature_C'] != 27 or settings['supply_V'] != 1.8 or settings['load_F'] != 1e-13):
            raise ValueError(f'Wrong condition or incomplete run in {folder}.')
        file = folder / 'waveform.dat'
        netlist = path / report['netlists'][stage]['file']
        if digest(netlist) != result['netlist_sha256'] or digest(file) != result['files']['waveform.dat']:
            raise ValueError(f'Waveform or netlist hash mismatch in {folder}.')
        for source in (file, folder / 'result.json', netlist):
            sources[source.relative_to(root).as_posix()] = digest(source)
        data = np.loadtxt(file, skiprows=1)
        names = [trace['name'] for trace in result['traces']]
        if (data.shape != (result['axis']['count'], len(names) + 1)
                or not np.isfinite(data).all() or not (np.diff(data[:, 0]) > 0).all()):
            raise ValueError(f'Invalid waveform in {folder}.')
        out[stage] = dict(zip(['x', *names], data.T))
        out[stage]['measured'] = result['key_metrics']
        out[stage]['detail'] = result['measurements']
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path, help='Directory containing one report directory per macro')
    args = parser.parse_args()
    root = args.root.resolve()
    sources = {}
    tia = read_pair(root, 'sensor_current_tia', 'tran', sources)
    ac = read_pair(root, 'sensor_current_tia', 'ac', sources)
    hold = read_pair(root, 'adc_track_hold', 'tran', sources)
    schmitt = read_pair(root, 'sensor_schmitt', 'tran', sources)
    styles = {'pre': dict(color='#1474ac', linewidth=2.15),
              'post': dict(color='#c65321', linewidth=1.8, linestyle=(0, (4, 2)))}
    ink, muted, grid = '#172c3a', '#486170', '#dfe7ed'
    plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 10,
                         'axes.spines.right': False, 'axes.spines.top': False, 'axes.edgecolor': '#acbcc5',
                         'text.color': ink, 'axes.labelcolor': muted, 'xtick.color': muted, 'ytick.color': muted,
                         'axes.titleweight': 'semibold', 'axes.titlesize': 12, 'axes.titlepad': 10,
                         'lines.solid_capstyle': 'round', 'legend.frameon': False})
    fig, axes = plt.subplots(3, 2, figsize=(13.5, 10.2))
    fig.subplots_adjust(left=.079, right=.966, bottom=.09, top=.835, hspace=.74, wspace=.235)
    fig.text(.079, .948, 'Resistor Indust    /    Sensor-interface macros', fontsize=21, weight='bold')
    fig.text(.079, .908, 'SKY130A   ·   TT   ·   1.8 V   ·   27 °C   ·   100 fF output load   ·   ngspice samples',
             fontsize=11, color=muted)
    fig.legend([Line2D([0], [0], **style) for style in styles.values()],
               ['Physical schematic', 'After routing, native Magic RC'], ncol=2,
               loc='lower right', bbox_to_anchor=(.97, .9), borderaxespad=0, fontsize=10)
    for ax in axes.flat:
        ax.grid(color=grid, alpha=.9, linewidth=.75)
        ax.set_axisbelow(True)
        ax.tick_params(length=3)
    def chart(ax, title, xlabel, ylabel):
        ax.set_title(title, loc='left')
        ax.set(xlabel=xlabel, ylabel=ylabel)
    def value(pair, key, scale, precision):
        a, b = (pair[stage]['measured'][key] * scale for stage in styles)
        return f'{a:.{precision}f} → {b:.{precision}f}'
    ax, right = axes[0]
    for stage, style in styles.items():
        wave = tia[stage]
        ax.plot(wave['x'] * 1e6, wave['OUT'], **style)
        wave = ac[stage]
        right.semilogx(wave['x'], wave['transimpedance_magnitude'] / 1e3, **style)
    ax.set_xlim(49.8, 53.2)
    chart(ax, 'Sensor TIA    /    0 to 1 µA step', 'Time (µs)', 'Output (V)')
    right.set_xlim(1e4, 3e6)
    chart(right, 'TIA bandwidth    /    ' + value(ac, 'first_half_power_Hz', 1e-3, 1) + ' kHz',
          'Frequency (Hz)', 'Magnitude (kV/A)')
    ax.text(.97, .9, value(tia, 'transimpedance_V_per_A', 1e-3, 2) + ' kV/A',
            transform=ax.transAxes, ha='right', va='top', color=muted, fontsize=10)
    ax, right = axes[1]
    wave = hold['post']
    ax.plot(wave['x'] * 1e6, wave['VIN'], color='#647c80', linestyle=':', linewidth=1.8)
    ax.fill_between(wave['x'] * 1e6, 0, 1.2, where=wave['CLK'] > .9, color='#d8ebf0', alpha=.65)
    for stage, style in styles.items():
        wave = hold[stage]
        ax.plot(wave['x'] * 1e6, wave['OUT'], **style)
        expected = wave['detail']['sample_hold_cycles'][1]['expected_V']
        time_us = wave['x'] * 1e6
        mask = (time_us >= 190) & (time_us <= 218)
        right.plot(time_us[mask], (wave['OUT'][mask] - expected)*1e3, **style)
    ax.set(xlim=(10, 310), ylim=(.775, 1.025))
    chart(ax, 'Track/hold    /    dotted input, shaded tracking', 'Time (µs)', 'Voltage (V)')
    chart(right, 'Hold error    /    ' + value(hold, 'max_abs_hold_error_V', 1e3, 3) + ' mV max.',
          'Second hold window (µs)', 'Output − sample (mV)')
    ax, right = axes[2]
    for stage, style in styles.items():
        wave = schmitt[stage]
        time_us = wave['x'] * 1e6
        ax.plot(wave['VIN'], wave['OUT'], **style)
        mask = (time_us > 40) & (time_us < 140)
        right.plot(wave['VIN'][mask] * 1e3, wave['OUT'][mask], **style)
    chart(ax, 'Hysteresis    /    ' + value(schmitt, 'hysteresis_V', 1e3, 2) + ' mV',
          'Ramp input (V)', 'Output (V)')
    rising = [wave['measured']['rising_threshold_V']*1e3 for wave in schmitt.values()]
    right.set_xlim(min(rising) - 1.4, max(rising) + 1.4)
    right.axhline(.9, color='#768688', linewidth=.9, linestyle=':')
    chart(right, 'Rising trip    /    ' + value(schmitt, 'rising_threshold_V', 1e3, 2) + ' mV',
          'Rising input (mV)', 'Output (V)')
    fig.text(.079, .024, 'Identical test fixtures before and after routing. The first half-power point uses the 10 Hz gain. '
             'Trip points use the VDD/2 output crossing.', color=muted, fontsize=9)
    outputs = {}
    for suffix, dpi in (('png', 165), ('pdf', 165)):
        file = root / ('pre-post-waveforms.' + suffix)
        fig.savefig(file, dpi=dpi, facecolor='white')
        outputs[file.name] = digest(file)
    print(root / 'pre-post-waveforms.png')
    provenance = dict(schema_version=1, source='ngspice wrdata, original distributed R+C and dimensioned physical reference',
                      source_sha256=sources, output_sha256=outputs,
                      script_sha256=digest(Path(__file__)), matplotlib=matplotlib.__version__, numpy=np.__version__)
    (root / 'plot-provenance.json').write_text(json.dumps(provenance, indent=2) + '\n')


if __name__ == '__main__':
    main()
