"""Planform: python3 -I plan.py <id> <regex> <axis 0=x(span) 1=y(fin height)> <stations>  -> LE/TE z per station"""
import os
import sys, json, re
import numpy as np
id_, fre, ax, st = sys.argv[1], sys.argv[2], int(sys.argv[3]), [float(v) for v in sys.argv[4].split(',')]
d = json.load(open(os.path.join(os.environ.get('REFJSON', 'refjson'), f'{id_}.json')))
allp = np.concatenate([np.array(p).reshape(-1, 3) for p in d['parts']])
i = allp[:, 0].argmin(); ay = allp[i, 1]; cx = (allp[:, 0].min() + allp[:, 0].max()) / 2
def G(a): a = np.array(a).reshape(-1, 3); return np.stack([a[:, 2], a[:, 1] - ay, -(a[:, 0] - cx)], 1)
fr = re.compile(fre, re.I)
P = np.concatenate([G(p) for k, p in zip(d['names'], d['parts']) if fr.search(k)])
if ax == 0: P[:, 0] = np.abs(P[:, 0])
T = P.reshape(-1, 3, 3)
def section(T, val, axis):
    c = T[:, :, axis] - val; s = np.sign(c); m = (s.min(1) <= 0) & (s.max(1) >= 0) & (s.min(1) != s.max(1)); T, c = T[m], c[m]
    out = []
    for (i, j) in ((0, 1), (1, 2), (2, 0)):
        mm = (c[:, i] * c[:, j]) < 0
        t = c[mm, i] / (c[mm, i] - c[mm, j]); out.append(T[mm, i] + (T[mm, j] - T[mm, i]) * t[:, None])
    return np.concatenate(out) if out else np.zeros((0, 3))
print('extent', P.min(0).round(2), P.max(0).round(2))
for s in st:
    Q = section(T, s, ax)
    if not len(Q): print(s, 'none'); continue
    print(f'{s:5.2f}: LE z {Q[:,2].max():6.2f} TE z {Q[:,2].min():6.2f} chord {Q[:,2].max()-Q[:,2].min():5.2f} y {Q[:,1].mean():5.2f} x {Q[:,0].mean():5.2f}')
