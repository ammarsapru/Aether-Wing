"""Measure a reference jet: python3 -I measure.py <id> <fusRegex> <z1,z2,...>
Game axes: +Z nose, +Y up, X lateral; nose tip at Z = L/2; Y=0 at the nose tip height."""
import os
import sys, json, re
import numpy as np
id_, fre, zs = sys.argv[1], sys.argv[2], [float(v) for v in sys.argv[3].split(',')]
d = json.load(open(os.path.join(os.environ.get('REFJSON', 'refjson'), f'{id_}.json')))
allp = np.concatenate([np.array(p).reshape(-1, 3) for p in d['parts']])
i = allp[:, 0].argmin(); ay = allp[i, 1]; cx = (allp[:, 0].min() + allp[:, 0].max()) / 2
yoff = float(sys.argv[4]) if len(sys.argv) > 4 else 0
def G(a): a = np.array(a).reshape(-1, 3); return np.stack([a[:, 2], a[:, 1] - ay - yoff, -(a[:, 0] - cx)], 1)
fr = re.compile(fre, re.I)
T = np.concatenate([G(p) for k, p in zip(d['names'], d['parts']) if fr.search(k)]).reshape(-1, 3, 3)
def section(T, val, axis=2):
    c = T[:, :, axis] - val; s = np.sign(c); m = (s.min(1) < 0) & (s.max(1) > 0); T, c = T[m], c[m]
    out = []
    for (i, j) in ((0, 1), (1, 2), (2, 0)):
        mm = (c[:, i] * c[:, j]) < 0
        t = c[mm, i] / (c[mm, i] - c[mm, j]); out.append(T[mm, i] + (T[mm, j] - T[mm, i]) * t[:, None])
    return np.concatenate(out) if out else np.zeros((0, 3))
for z in zs:
    P = section(T, z)
    if not len(P): print(f'z {z:6.2f}: none'); continue
    x = np.abs(P[:, 0]); y = P[:, 1]
    top, bot = y.max(), y.min(); cy = (top + bot) / 2
    # polar profile around (0, cy): for each angle from top (0) to bottom (180) the farthest point
    ang = np.degrees(np.arctan2(x, y - cy)); r = np.hypot(x, y - cy)
    pts = []
    for a0 in range(0, 181, 15):
        m = np.abs(ang - a0) < 7.5
        if m.any(): k = np.argmax(np.where(m, r, -1)); pts.append([round(float(x[k]), 2), round(float(y[k] - cy), 2)])
    print(f'z {z:6.2f}: w {x.max():.2f} top {top:.2f} bot {bot:.2f} cy {cy:.2f} pts {json.dumps(pts)}')
