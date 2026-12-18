"""Physical partition for the three practical SKY130 sensor macro references.

Keep the user schematic intact. Only the explicitly named environment models
move to the testbench. Precision poly and MIM sizing estimates are checked
against the model deck in the independent pre/post-layout simulation.
"""
import copy
import math

import digital_units
from geometry import EDAError
import native
import physical_library as cells
import practical_analog


# Paths, terminal order and requested value must all match before removing a
# fixture. A similar part in edited circuitry must never disappear silently.
_FIXTURES = {
    'sensor_current_tia': ('SENSOR_CURRENT_FRONTEND.SENSOR_INPUT_CAPACITANCE',
                           'capacitor', 'IIN', 'VGND', 'input_F', 'CSENSOR_EXT'),
    'adc_track_hold': ('TRACK_AND_STORAGE.EXPLICIT_HOLD_LEAKAGE',
                       'resistor', 'HOLD', 'VCM', 'leakage_Ohm', 'RLEAK_EXT'),
}
_FEEDBACK = 'SENSOR_CURRENT_FRONTEND.FEEDBACK_RESISTANCE'
_HIGH = 'sky130_fd_pr__res_high_po_1p41'


def _fixtures(kind, v):
    if kind not in _FIXTURES:
        return []
    path, device, a, b, key, element = _FIXTURES[kind]
    return [dict(source_device=path, kind=device, pins={'+': a, '-': b},
                 value_SI=v[key], parameter=key, element=element,
                 scope='External environment model in both pre- and post-layout testbenches. Excluded from DUT LVS.')]


def fixture_lines(kind, values=None):
    v = practical_analog.parameters(kind, {} if values is None else values)
    return [f"{f['element']} {f['pins']['+']} {f['pins']['-']} {f['value_SI']:.12g}"
            for f in _fixtures(kind, v)]


def _high_nominal(length):
    # SKY130 res_high_po_1p41.model.spice, zero terminal drop, 27 C.
    # ngspice pow() uses the magnitude of the base for this model's powers.
    contact = 254.77 * (1 + (.0762 * 1.4 + .198 * 1.4**2 + .0881 * 1.4**3)
                        * .705 * (1 - .00468 * (27 - 30)) / length)
    return 230.05 * length + contact


def _feedback_chain(source):
    """Split RF into opposite-temperature-coefficient PCells, in series."""
    requested = native.num(source['parameters']['value'])
    # The public xhigh body alone drifts beyond the original 5% target from
    # -40 to 125 C. This fixed split reduces first-order drift while allowing
    # for quadratic curvature. Each body remains explicitly tied to VGND.
    sections = []
    chain = []
    for model, fraction, ceiling in ((cells.RES, .29, 42000.), (_HIGH, .71, 7120.)):
        count = math.ceil(requested * fraction / ceiling)
        target = requested * fraction / count
        if model == cells.RES:
            width = cells.RES_WIDTH
            length = round((target - cells.RES_CONTACT) / cells.RES_SLOPE, 2)
            estimate = cells.RES_CONTACT + length * cells.RES_SLOPE
        else:
            width = 1.41
            length = min((i / 100 for i in range(50, 3001)),
                         key=lambda x: abs(_high_nominal(x) - target))
            estimate = _high_nominal(length)
        if not .5 <= length <= 30:
            raise EDAError('PASSIVE_RANGE', 'Feedback segment cannot be realized by the supported poly PCell.')
        sections.append(dict(model=model, instances=count, w_um=width, l_um=length,
                             requested_SI=target * count, nominal_geometry_SI=count * estimate))
        chain.extend([(model, target, width, length)] * count)
    nodes = ['OUT'] + [f'RF_SERIES_{i}' for i in range(1, len(chain))] + ['IIN']
    devices = []
    for i, (model, target, width, length) in enumerate(chain):
        d = copy.deepcopy(source)
        d.update(id=source['id'] + f':p{i}', name=source['name'] + f'_P{i}', model=model,
                 pins={'+': nodes[i], '-': nodes[i+1], 'B': 'VGND'},
                 parameters=dict(value=target, w_um=width, l_um=length))
        native.validate_device(d)
        devices.append(d)
    replacement = dict(source_device=source['name'], kind='resistor', requested_SI=requested,
                       nominal_geometry_SI=sum(s['nominal_geometry_SI'] for s in sections),
                       instances=len(devices), sections=sections, topology='series',
                       value_scope='Opposite-TC precision poly, 29% xhigh and 71% high. Zero-drop 27 C estimate. The PDK model determines the actual resistance.')
    return devices, replacement


def materialize(kind, ir, values=None):
    """Return flat PCell schematic, replacement records, external fixtures."""
    v = practical_analog.parameters(kind, {} if values is None else values)
    fixtures = _fixtures(kind, v)
    flat = digital_units.flattened(ir)
    expected = {f['source_device']: (f['kind'], f['pins'], f['value_SI']) for f in fixtures}
    if kind == 'sensor_current_tia':
        expected[_FEEDBACK] = ('resistor', {'+': 'OUT', '-': 'IIN'}, v['feedback_Ohm'])
    found = {}
    keep = []
    for d in flat['devices']:
        path = d['id']
        if path not in expected:
            keep.append(d)
            continue
        device_kind, pins, value = expected[path]
        if (d['kind'] != device_kind or d.get('model') or d['pins'] != pins
                or native.num(d['parameters']['value']) != value or path in found):
            raise EDAError('INVALID_TEMPLATE', 'Practical analog physical mapping changed at ' + path)
        found[path] = d
    if set(found) != set(expected):
        raise EDAError('INVALID_TEMPLATE', 'Practical analog physical mapping is missing required parts.')
    if _FEEDBACK in found:
        chain, record = _feedback_chain(found[_FEEDBACK])
        existing = {net for d in keep for net in d['pins'].values()}
        if any(d['pins']['-'] in existing for d in chain[:-1]):
            raise EDAError('FLAT_NAME_COLLISION', 'Feedback segment net collides with a schematic net.')
        keep.extend(chain)
    flat['devices'] = keep
    physical, replacements = cells.materialize(flat)
    # Magic centers each plate and poly body with a 5 nm half-grid. Rounding
    # full lengths to 10 nm keeps their GDS and extracted dimensions equal.
    geometry = {}
    for row in replacements:
        count = row['instances']
        value = row['requested_SI']
        if row['kind'] == 'capacitor':
            side = round((math.sqrt(.76**2 + 8 * value * 1e15 / count) - .76) / 4, 2)
            width = length = side
            estimate = count * (2 * side**2 + .76 * side) * 1e-15
        else:
            # Every allowed on-chip resistor is >=1 kOhm, so the shared
            # converter always emits one series chain, never parallel strings.
            width = cells.RES_WIDTH
            length = round((value / count - cells.RES_CONTACT) / cells.RES_SLOPE, 2)
            estimate = count * (cells.RES_CONTACT + length * cells.RES_SLOPE)
        row.update(w_um=width, l_um=length, nominal_geometry_SI=estimate)
        for i in range(count):
            geometry[row['source_device'] + f'_P{i}'] = (width, length)
    for d in physical['devices']:
        if d['name'] in geometry:
            width, length = geometry.pop(d['name'])
            d['parameters'].update(w_um=width, l_um=length)
            native.validate_device(d)
    if geometry:
        raise EDAError('INVALID_TEMPLATE', 'Physical replacement has no matching PCell.')
    if _FEEDBACK in found:
        replacements.append(record)
    return physical, replacements, fixtures
