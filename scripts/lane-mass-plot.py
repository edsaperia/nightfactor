#!/usr/bin/env python3
"""
Plot the drawn sideways place of a bike against the rules' place, over time, before and after the
lane-mass change, from the JSON that scripts/lane-mass-frames.cjs writes. One SVG panel per scene;
convert it to PNG with ImageMagick if wanted.

  python3 scripts/lane-mass-plot.py DIR [--size desktop] [--scenes single,sweep3,fast3] [--bike 0] > plot.svg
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
    size = arg('--size', 'desktop')
    scenes = arg('--scenes', 'single,sweep3,fast3').split(',')
    bike = int(arg('--bike', '0'))
    W, H, PAD = 560, 300, 46
    out = []
    total_h = H * len(scenes)
    out.append(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{total_h}" font-family="sans-serif" font-size="12">')
    out.append(f'<rect width="{W}" height="{total_h}" fill="#fff"/>')
    colours = {'rules': '#888', 'before': '#2a6fdb', 'after': '#e0601b'}
    for k, scene in enumerate(scenes):
        oy = k * H
        series = {}
        for label in ('before', 'after'):
            p = os.path.join(d, f'{label}-{size}-{scene}.json')
            if not os.path.exists(p):
                continue
            rows = json.load(open(p))
            series[label] = [(r['t'], r['drawn'][bike]) for r in rows if len(r['drawn']) > bike]
            series['rules'] = [(r['t'], r['rules'][bike]) for r in rows if len(r['rules']) > bike]
        pts = [p for s in series.values() for p in s]
        if not pts:
            continue
        t0, t1 = min(p[0] for p in pts), max(p[0] for p in pts)
        y0, y1 = min(p[1] for p in pts), max(p[1] for p in pts)
        y0, y1 = y0 - 0.1, y1 + 0.1

        def X(t):
            return PAD + (t - t0) / (t1 - t0) * (W - PAD - 12)

        def Y(y):
            return oy + 42 + (y1 - y) / (y1 - y0) * (H - 42 - 34)

        out.append(f'<text x="{PAD}" y="{oy + 14}" font-weight="bold">{scene}: bike {bike} across the road (lanes) against time (s)</text>')
        # lane grid
        lane = int(y0) - 1
        while lane <= y1:
            if y0 <= lane <= y1:
                out.append(f'<line x1="{PAD}" x2="{W - 12}" y1="{Y(lane):.1f}" y2="{Y(lane):.1f}" stroke="#ddd"/>')
                out.append(f'<text x="{PAD - 6}" y="{Y(lane) + 4:.1f}" text-anchor="end" fill="#666">{lane}</text>')
            lane += 1
        t = 0.0
        while t <= t1 + 1e-9:
            out.append(f'<text x="{X(t):.1f}" y="{oy + H - 16}" text-anchor="middle" fill="#666">{t:.1f}</text>')
            t += 0.2
        for label in ('rules', 'before', 'after'):
            if label not in series:
                continue
            path = ' '.join(f'{X(t):.1f},{Y(y):.1f}' for t, y in series[label])
            dash = ' stroke-dasharray="5 4"' if label == 'rules' else ''
            out.append(f'<polyline points="{path}" fill="none" stroke="{colours[label]}" stroke-width="2"{dash}/>')
        lx = PAD + 4
        for i, label in enumerate(('rules', 'before', 'after')):
            name = {'rules': "the rules' place", 'before': 'drawn, before', 'after': 'drawn, after'}[label]
            out.append(f'<line x1="{lx + i * 110}" x2="{lx + i * 110 + 14}" y1="{oy + 30}" y2="{oy + 30}" stroke="{colours[label]}" stroke-width="2"/>')
            out.append(f'<text x="{lx + i * 110 + 17}" y="{oy + 34}" font-size="10">{name}</text>')
    out.append('</svg>')
    print('\n'.join(out))


main()
