"""Pack the three sensor macros into rows of real SKY130 PCells."""
from collections import Counter

from geometry import EDAError


def plan_rows(groups, cache, ports, interior_width):
    """Keep matched inputs together and avoid routing local series nodes off-row."""
    def size(group):
        def width(d):
            key = d['model'], d['parameters']['w_um'], d['parameters']['l_um']
            return cache[key][1].bbox().width() + 4000
        return sum(map(width, group))

    # Separate MIM plates from active diffusion. Put the sensitive held node
    # closest to the switch, then compensation, then the VCM reservoir.
    active = [g for g in groups if g[0]['kind'] != 'capacitor']
    caps = [g for g in groups if g[0]['kind'] == 'capacitor']
    caps.sort(key=lambda g: (0 if 'HOLD_CAPACITOR' in g[0]['id'] else
                              2 if 'C_VCM' in g[0]['id'] else 1))
    # Only ports and nets connecting separate rows require vertical M4 trunks.
    # Add a track when a split creates a new crossing, then repack.
    reserved = len(ports)
    for _ in range(len(groups)+1):
        room = interior_width - 1200*reserved - 9000
        rows = []
        for bank in (active, caps):
            row, used = [], 0
            for group in bank:
                span = size(group)
                if span > room:
                    raise EDAError('CHIP_ENVELOPE_EXCEEDED', 'A matched group or PCell exceeds available row width.')
                if row and (used + span > room or (bank is caps and len(row) >= 6)):
                    rows.append(row)
                    row, used = [], 0
                row.extend(group)
                used += span
            if row:
                rows.append(row)
        counts = Counter(n for row in rows for n in {n for d in row for n in d['pins'].values()})
        trunks = sorted(n for n in counts if counts[n] > 1 or n in ports)
        if len(trunks) <= reserved:
            break
        reserved = len(trunks)
    else:
        raise EDAError('CHIP_ENVELOPE_EXCEEDED', 'The analog routing channel did not fit.')
    if Counter(d['id'] for row in rows for d in row) != Counter(d['id'] for g in groups for d in g):
        raise EDAError('INVALID_GEOMETRY', 'Analog placement lost or duplicated a device.')
    return rows, trunks
