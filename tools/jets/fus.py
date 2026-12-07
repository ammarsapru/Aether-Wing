"""Emit JET_CFG fus stations (pts profiles) from a reference: fus.py <id> <regex> <z list> [xmax_aft z_aft]"""
import os
import sys, json, re
import numpy as np
id_, fre, zs = sys.argv[1], sys.argv[2], [float(v) for v in sys.argv[3].split(',')]
xcap = float(sys.argv[4]) if len(sys.argv) > 4 else 99; zcap = float(sys.argv[5]) if len(sys.argv) > 5 else -99
d = json.load(open(os.path.join(os.environ.get('REFJSON', 'refjson'), f'{id_}.json')))
allp = np.concatenate([np.array(p).reshape(-1, 3) for p in d['parts']])
i = allp[:, 0].argmin(); ay = allp[i, 1]; cx = (allp[:, 0].min() + allp[:, 0].max()) / 2
def G(a): a = np.array(a).reshape(-1, 3); return np.stack([a[:, 2], a[:, 1] - ay, -(a[:, 0] - cx)], 1)
fr = re.compile(fre, re.I)
T = np.concatenate([G(p) for k, p in zip(d['names'], d['parts']) if fr.search(k)]).reshape(-1, 3, 3)
def section(T, val, axis=2):
    c = T[:, :, axis] - val; s = np.sign(c); m = (s.min(1) < 0) & (s.max(1) > 0); T, c = T[m], c[m]
    out = []
    for (i, j) in ((0, 1), (1, 2), (2, 0)):
        mm = (c[:, i] * c[:, j]) < 0
        t = c[mm, i] / (c[mm, i] - c[mm, j]); out.append(T[mm, i] + (T[mm, j] - T[mm, i]) * t[:, None])
    return np.concatenate(out)
lines = []
for z in zs:
    P = section(T, z); x = np.abs(P[:, 0]); y = P[:, 1]
    if z < zcap: k = x < xcap; x, y = x[k], y[k]
    top, bot = y.max(), y.min(); cy = (top + bot) / 2
    ang = np.degrees(np.arctan2(x, y - cy)); r = np.hypot(x, y - cy)
    pts = []
    for a0 in range(0, 181, 12):
        m = np.abs(ang - a0) <= 6
        if m.any(): k = np.argmax(np.where(m, r, -1)); pts.append([round(float(x[k]), 2), round(float(y[k] - cy), 2)])
    # light smoothing of the radius along the angle (keeps corners readable, removes single-sample spikes)
    if len(pts) > 4:
        R = [np.hypot(*p) for p in pts]; A = [np.arctan2(p[0], p[1]) for p in pts]
        Rs = [R[0]] + [min(R[k], .25 * R[k - 1] + .5 * R[k] + .25 * R[k + 1]) if R[k] > 1.15 * max(R[k - 1], R[k + 1]) else R[k] for k in range(1, len(R) - 1)] + [R[-1]]
        pts = [[round(float(r * np.sin(a)), 2), round(float(r * np.cos(a)), 2)] for r, a in zip(Rs, A)]
    if pts[0][0] > .05: pts.insert(0, [0, pts[0][1]])
    if pts[-1][0] > .05: pts.append([0, pts[-1][1]])
    w = max(p[0] for p in pts); ht = max(p[1] for p in pts); hb = -min(p[1] for p in pts)
    pj = json.dumps(pts).replace(' ', '').replace('0.', '.').replace('-.', '-.').replace(',', ', ')
    lines.append(f"      {{ z: {z}, w: {w:.2f}, ht: {ht:.2f}, hb: {hb:.2f}, cy: {cy:.2f}, pts: {pj} }},")
print('\n'.join(lines))
