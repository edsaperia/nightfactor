#!/usr/bin/env python3
"""
Plot drawn lane against rules lane over time, before and after calm lane changes, from the JSON that
scripts/calm-frames.cjs writes. One panel per scene (the lead bike, and for six bikes the last one too),
with the calm (0..1) shaded underneath. Writes SVG; convert to PNG with ImageMagick.

  python3 scripts/calm-plot.py DIR [--scenes one,six,six-run,obstacle,appear] > plot.svg
"""
import json
import os
import sys


def arg(name, default):
    if name in sys.argv:
        return sys.argv[sys.argv.index(name) + 1]
    return default


def main():
    d = sys.argv[1]
    scenes = arg('--scenes', 'one,six,six-run,obstacle,appear').split(',')
    W, H, PAD = 640, 250, 50
    total_h = H * len(scenes) + 30
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{total_h}" font-family="sans-serif" font-size="12">',
           f'<rect width="{W}" height="{total_h}" fill="#fff"/>']
    col = {'rules': '#777', 'before': '#2a6fdb', 'after': '#e0601b', 'calm': '#f6dcc8'}
    for k, scene in enumerate(scenes):
        oy = k * H
        data = {}
        for label in ('before', 'after'):
            p = os.path.join(d, f'{label}-{scene}.json')
            if os.path.exists(p):
                data[label] = json.load(open(p))
        if not data:
            continue
        rows = data.get('after') or data['before']
        bikes = [0] if len(rows[0]['rules']) == 1 else [0, len(rows[0]['rules']) - 1]
        t0, t1 = 0.0, max(r['t'] for r in rows)
        # lanes relative to each bike's starting lane
        lo, hi = 0.0, 0.0
        for rs in data.values():
            for r in rs:
                for b in bikes:
                    base = rs[0]['rules'][b]
                    for v in (r['rules'][b] - base, r['drawn'][b] - base):
                        lo, hi = min(lo, v), max(hi, v)
        lo, hi = lo - 0.15, hi + 0.15
        X = lambda t: PAD + (t - t0) / (t1 - t0) * (W - PAD - 10)
        Y = lambda v: oy + 30 + (hi - v) / (hi - lo) * (H - 70)
        out.append(f'<text x="{PAD}" y="{oy + 18}" font-weight="bold">{scene}</text>')
        # calm shading (after)
        if 'after' in data:
            pts = ' '.join(f'{X(r["t"]):.1f},{oy + H - 40 - r["calm"] * 14:.1f}' for r in data['after'] if r['t'] >= 0)
            out.append(f'<polyline points="{pts}" fill="none" stroke="#c98a5a" stroke-width="1" stroke-dasharray="2,2"/>')
            out.append(f'<text x="{W - 150}" y="{oy + H - 44}" fill="#c98a5a" font-size="10">calm (after), 0..1</text>')
        for v in range(int(lo) - 1, int(hi) + 2):
            if lo <= v <= hi:
                out.append(f'<line x1="{PAD}" x2="{W - 10}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" stroke="#eee"/>')
                out.append(f'<text x="{PAD - 6}" y="{Y(v) + 4:.1f}" text-anchor="end" fill="#999">{v}</text>')
        for s in range(0, int(t1) + 1):
            out.append(f'<text x="{X(s):.1f}" y="{oy + H - 22}" text-anchor="middle" fill="#999">{s} s</text>')
        for b in bikes:
            dash = '' if b == 0 else ' stroke-dasharray="5,3"'
            rs = rows
            base = rs[0]['rules'][b]
            pts = ' '.join(f'{X(r["t"]):.1f},{Y(r["rules"][b] - base):.1f}' for r in rs if r['t'] >= 0)
            out.append(f'<polyline points="{pts}" fill="none" stroke="{col["rules"]}" stroke-width="1.5"{dash}/>')
            for label, rs2 in data.items():
                base = rs2[0]['rules'][b]
                pts = ' '.join(f'{X(r["t"]):.1f},{Y(r["drawn"][b] - base):.1f}' for r in rs2 if r['t'] >= 0)
                out.append(f'<polyline points="{pts}" fill="none" stroke="{col[label]}" stroke-width="2"{dash}/>')
            ob = [r for r in rows if r.get('obstacleAhead') is not None]
            if ob and b == 0:
                out.append(f'<line x1="{X(ob[0]["t"]):.1f}" x2="{X(ob[0]["t"]):.1f}" y1="{oy + 26}" y2="{oy + H - 40}" stroke="#c00" stroke-dasharray="3,3"/>')
                out.append(f'<text x="{X(ob[0]["t"]) + 4:.1f}" y="{oy + 38}" fill="#c00" font-size="10">obstacle {ob[0]["obstacleAhead"]} s ahead</text>')
    ly = total_h - 12
    out.append(f'<text x="{PAD}" y="{ly}" fill="{col["rules"]}">rules lane</text>')
    out.append(f'<text x="{PAD + 90}" y="{ly}" fill="{col["before"]}">drawn, before</text>')
    out.append(f'<text x="{PAD + 200}" y="{ly}" fill="{col["after"]}">drawn, after</text>')
    out.append(f'<text x="{PAD + 300}" y="{ly}" fill="#555">solid: lead bike; dashed: last bike (lanes from its start)</text>')
    out.append('</svg>')
    print('\n'.join(out))


if __name__ == '__main__':
    main()
