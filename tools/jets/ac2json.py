"""Parse an AC3D .ac file to a flat triangle list in world coordinates.
usage: python3 -I ac2json.py in.ac out.json [exclude_regex]
"""
import os
import sys, json, re, math

def main():
    src, dst = sys.argv[1], sys.argv[2]
    excl = re.compile(sys.argv[3], re.I) if len(sys.argv) > 3 and sys.argv[3] else None
    toks = open(src, encoding='latin-1').read().splitlines()
    i = [0]
    out = []
    names = []
    objs = {}

    def mat_mul(a, b):
        return [[sum(a[r][k] * b[k][c] for k in range(3)) for c in range(3)] for r in range(3)]

    def read_obj(parent_rot, parent_loc, skip):
        while not toks[i[0]].startswith('OBJECT'): i[0] += 1
        line = toks[i[0]].split(); i[0] += 1
        assert line[0] == "OBJECT", (i[0], line)
        name = ''; loc = [0, 0, 0]; rot = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
        verts = []; kids = 0
        while True:
            l = toks[i[0]]; p = l.split(); i[0] += 1
            if not p: continue
            k = p[0]
            if k == 'name': name = l.split(None, 1)[1].strip('"')
            elif k == 'loc': loc = list(map(float, p[1:4]))
            elif k == 'rot':
                v = list(map(float, p[1:10])); rot = [v[0:3], v[3:6], v[6:9]]
            elif k in ('data',):
                n = int(p[1]); i[0] += 1  # data line (may span; assume one)
            elif k == 'texture' or k == 'texrep' or k == 'texoff' or k == 'crease' or k == 'url' or k == 'subdiv' or k == 'hidden' or k == 'locked' or k == 'folded':
                pass
            elif k == 'numvert':
                n = int(p[1])
                for _ in range(n):
                    verts.append(list(map(float, toks[i[0]].split()[:3]))); i[0] += 1
            elif k == 'numsurf':
                ns = int(p[1])
                me_skip = skip or (excl is not None and excl.search(name))
                # world transform: v_world = parent_rot*(rot*v + loc) + parent_loc  (AC rot is row-major, applied as v*M)
                for _ in range(ns):
                    while not toks[i[0]].startswith('SURF'): i[0] += 1
                    flags = int(toks[i[0]].split()[1], 16); i[0] += 1
                    while toks[i[0]].split()[0] != 'refs': i[0] += 1
                    nr = int(toks[i[0]].split()[1]); i[0] += 1
                    refs = [int(toks[i[0] + r].split()[0]) for r in range(nr)]; i[0] += nr
                    if me_skip or (flags & 0xF) != 0 or nr < 3: continue
                    for t in range(1, nr - 1):
                        tri = [refs[0], refs[t], refs[t + 1]]
                        for r_ in tri:
                            v = xf(verts[r_], rot, loc, parent_rot, parent_loc)
                            out.append(v); objs.setdefault(name, []).extend(v)
            elif k == 'kids':
                kids = int(p[1])
                wr = mat_mul(rot, parent_rot)
                wl = xf([0, 0, 0], rot, loc, parent_rot, parent_loc)
                names.append(name)
                me_skip = skip or (excl is not None and excl.search(name) is not None)
                for _ in range(kids): read_obj(wr, wl, me_skip)
                return

    def xf(v, rot, loc, prot, ploc):
        # local: v*rot + loc ; then parent
        x = [sum(v[k] * rot[k][c] for k in range(3)) + loc[c] for c in range(3)]
        y = [sum(x[k] * prot[k][c] for k in range(3)) + ploc[c] for c in range(3)]
        return [round(y[0], 4), round(y[1], 4), round(y[2], 4)]

    while not toks[i[0]].startswith('OBJECT'): i[0] += 1
    try:
        while True: read_obj([[1, 0, 0], [0, 1, 0], [0, 0, 1]], [0, 0, 0], False)
    except IndexError:
        pass
    flat = [c for v in out for c in v]
    json.dump({'pos': flat, 'names': names, 'objs': objs}, open(dst, 'w'))
    xs, ys, zs = flat[0::3], flat[1::3], flat[2::3]
    print('tris', len(out) // 3, 'x', min(xs), max(xs), 'y', min(ys), max(ys), 'z', min(zs), max(zs))

main()
