# Builds client/js/geodata.js: real terrain, rivers, lakes and landmark positions for the geographic stages
# (Kashmir, Kandahar, London, Berlin). Run from the repo root:  python3 tools/maps/build_maps.py
# Needs numpy, scipy, pillow and network access to the AWS Terrain Tiles bucket (cached in /tmp/tiles).
import base64, heapq, json, math, os, sys
import numpy as np
from scipy import ndimage
sys.path.insert(0, os.path.dirname(__file__))
from dem import Frame, sample

EXT = 16000
N = 161            # stored heightfield (200 m game spacing); the game interpolates and adds fine detail
NF = 321           # working grid for rivers and lakes (100 m, the game's terrain grid)

MAPS = {
    # India (team 0, Srinagar airport) v Pakistan (team 1, Muzaffarabad airport) down the Jhelum valley: the 1947-48 war
    # axis, the Line of Control at Uri and the Haji Pir pass of 1965. Horizontal 1:5.7, relief x0.42.
    'kashmir': dict(
        A=(33.987, 74.774), B=(34.339, 73.5085), zoom=10,
        relief=dict(mode='floor', k=.62, floorR=26, blur=10, base=16),
        rivers=[
            dict(name='Jhelum', w0=120, w1=170, pts=[(34.02, 74.93), (34.075, 74.80), (34.23, 74.66), (34.36, 74.60), (34.29, 74.47), (34.198, 74.35), (34.11, 74.15), (34.08, 74.03), (34.10, 73.90), (34.17, 73.74), (34.23, 73.62), (34.36, 73.48), (34.30, 73.40)]),
            dict(name='Neelum', w0=80, w1=130, pts=[(34.60, 73.93), (34.45, 73.62), (34.37, 73.47)]),
            dict(name='Sindh', w0=60, w1=90, pts=[(34.28, 75.05), (34.21, 74.75), (34.23, 74.66)]),
        ],
        lakes=[dict(name='Dal Lake', c=(34.115, 74.862), rx=2600, rz=4300, rot=20), dict(name='Wular Lake', c=(34.365, 74.60), rx=11000, rz=8500, rot=-10)],
        pts=dict(srinagar=(34.083, 74.797), harip=(34.102, 74.815), shankar=(34.0815, 74.8505), baramulla=(34.198, 74.343), uri=(34.085, 74.03),
                 kaman=(34.135, 73.965), hajipir=(33.98, 74.07), gulmarg=(34.05, 74.38), tithwal=(34.39, 73.775), muzaffarabad=(34.37, 73.47),
                 sopore=(34.29, 74.47), awantipur=(33.876, 74.976), chakothi=(34.10, 73.90)),
        loc=[(33.62, 74.25), (33.80, 74.10), (33.93, 74.12), (34.00, 74.04), (34.10, 73.99), (34.14, 73.96), (34.24, 73.86), (34.39, 73.78), (34.55, 73.88), (34.68, 74.02)],
        urban=[('srinagar', 4500, 1), ('baramulla', 1500, .7), ('muzaffarabad', 2500, .8), ('sopore', 1200, .6), ('uri', 700, .5)],
    ),
    # Kandahar Airfield (team 0) and a strip up the Arghandab (team 1); the city, the green zone and the
    # rock ridges between them. Horizontal 1:2, relief x1.
    'kandahar': dict(
        A=(31.5058, 65.8478), B=(31.7806, 65.5022), zoom=12,
        relief=dict(mode='floor', k=1.0, floorR=14, blur=8, base=14),
        rivers=[
            dict(name='Arghandab', w0=70, w1=110, pts=[(31.86, 65.93), (31.76, 65.78), (31.69, 65.67), (31.63, 65.61), (31.56, 65.53), (31.47, 65.40)]),
            dict(name='Tarnak', w0=40, w1=60, pts=[(31.70, 66.10), (31.58, 65.90), (31.53, 65.75), (31.47, 65.55)]),
        ],
        lakes=[dict(name='Dahla reservoir', c=(31.87, 65.92), rx=2400, rz=5200, rot=30)],
        pts=dict(city=(31.615, 65.71), kherqa=(31.6198, 65.7145), arg=(31.6145, 65.7062), chehelzina=(31.6005, 65.6355), kaf=(31.5058, 65.8478),
                 arghandab=(31.68, 65.66), panjwai=(31.55, 65.47), babawali=(31.66, 65.66), dahla=(31.86, 65.92), hwy_w=(31.60, 65.40), hwy_e=(31.45, 66.10)),
        urban=[('city', 5200, 1), ('arghandab', 1400, .55), ('panjwai', 1100, .45)],
    ),
    # Battle of Britain sector stations: RAF Biggin Hill (team 0) and RAF North Weald (team 1), with the
    # Blitz-era docks, the City and Westminster on the Thames between them. Horizontal 1:2, relief x2.2.
    'london': dict(
        A=(51.3308, 0.0325), B=(51.7217, 0.1543), zoom=12,
        relief=dict(mode='const', k=2.2, floor=0, base=14),
        rivers=[
            dict(name='Thames', w0=130, w1=330, pts=[(51.487, -0.40), (51.470, -0.32), (51.488, -0.23), (51.483, -0.15), (51.487, -0.125), (51.501, -0.121), (51.509, -0.104), (51.5055, -0.0754),
                                                   (51.502, -0.05), (51.508, -0.033), (51.488, -0.02), (51.486, -0.005), (51.503, 0.004), (51.499, 0.03), (51.497, 0.065), (51.508, 0.11),
                                                   (51.505, 0.155), (51.483, 0.18), (51.46, 0.24), (51.45, 0.32), (51.46, 0.42)]),
            dict(name='Lea', w0=30, w1=45, pts=[(51.66, -0.02), (51.58, -0.05), (51.545, -0.02), (51.51, 0.005)]),
        ],
        lakes=[],
        pts=dict(stpauls=(51.5138, -0.0984), bigben=(51.5007, -0.1246), parliament=(51.4995, -0.1248), towerbridge=(51.5055, -0.0754), tower=(51.5081, -0.0759),
                 battersea=(51.4816, -0.1447), westindia=(51.5055, -0.0235), royaldocks=(51.507, 0.05), surrey=(51.497, -0.045), greenwich=(51.4827, -0.0077),
                 hydepark=(51.5073, -0.1657), allypally=(51.5942, -0.1309), woolwich=(51.492, 0.07), beckton=(51.515, 0.08), dagenham=(51.525, 0.155),
                 epping=(51.66, 0.06), londonbridge=(51.508, -0.088), westminsterbr=(51.5008, -0.1219), blackfriars=(51.5095, -0.1043), trafalgar=(51.508, -0.128),
                 buckingham=(51.5014, -0.1419), regents=(51.527, -0.153), victoriapark=(51.536, -0.04)),
        urban=[('stpauls', 9000, 1), ('westindia', 7000, .95), ('greenwich', 6000, .8), ('dagenham', 6000, .6), ('allypally', 6000, .7), ('woolwich', 5000, .7)],
    ),
    # The Cold War divided city: Schoenefeld (team 0, east) and Tegel (team 1, west) with the Wall, the Spree,
    # the Havel lakes and Tempelhof between them. Horizontal 1:1.14, relief x3.5.
    'berlin': dict(
        A=(52.3800, 13.5225), B=(52.5597, 13.2877), zoom=13,
        relief=dict(mode='const', k=3.5, floor=29, base=14, lakes=True),
        rivers=[
            dict(name='Spree', w0=70, w1=90, pts=[(52.43, 13.66), (52.445, 13.575), (52.468, 13.52), (52.488, 13.47), (52.502, 13.445), (52.513, 13.415), (52.517, 13.40), (52.5195, 13.378),
                                                 (52.523, 13.36), (52.525, 13.34), (52.522, 13.31), (52.529, 13.28), (52.535, 13.21)]),
            dict(name='Havel', w0=90, w1=120, pts=[(52.62, 13.23), (52.585, 13.22), (52.535, 13.205), (52.50, 13.19), (52.44, 13.17), (52.42, 13.16)]),
            dict(name='Landwehrkanal', w0=30, w1=30, pts=[(52.497, 13.452), (52.4975, 13.42), (52.498, 13.39), (52.505, 13.36), (52.513, 13.33)]),
        ],
        lakes=[],
        pts=dict(brandenburg=(52.5163, 13.3777), reichstag=(52.5186, 13.3762), tvtower=(52.5208, 13.4094), siegessaeule=(52.5145, 13.3501), tiergarten=(52.5145, 13.362),
                 tempelhof=(52.4836, 13.3897), thf_field=(52.4730, 13.4039), teufelsberg=(52.4977, 13.2414), olympia=(52.5147, 13.2395), funkturm=(52.505, 13.278),
                 flak_zoo=(52.5085, 13.3375), flak_humboldt=(52.545, 13.385), flak_fhain=(52.528, 13.435), dom=(52.519, 13.401), oberbaum=(52.502, 13.445),
                 potsdamer=(52.5096, 13.376), checkpoint=(52.5075, 13.3904), alex=(52.5219, 13.4132), karlmarx=(52.5145, 13.44), gatow=(52.4744, 13.1381),
                 treptow=(52.488, 13.47), grunewald=(52.47, 13.24)),
        wall=[(52.66, 13.31), (52.62, 13.33), (52.5547, 13.3977), (52.538, 13.395), (52.533, 13.388), (52.5225, 13.378), (52.5163, 13.3777), (52.5096, 13.376),
              (52.5075, 13.3904), (52.507, 13.415), (52.502, 13.445), (52.49, 13.46), (52.47, 13.463), (52.44, 13.49), (52.42, 13.49), (52.405, 13.44),
              (52.40, 13.36), (52.395, 13.28), (52.41, 13.17), (52.38, 13.10)],
        urban=[('alex', 6500, 1), ('brandenburg', 6000, 1), ('tempelhof', 5000, .9), ('karlmarx', 5000, .9), ('funkturm', 4500, .85), ('flak_humboldt', 4500, .85), ('treptow', 4000, .7)],
    ),
    # Highland castle (original design) on Loch Shiel at Glenfinnan, with the real viaduct and monument. Bases
    # by Banavie on the Caledonian Canal (team 0) and below Acharacle (team 1). Horizontal 1:1.9, relief x1.1.
    'highland': dict(
        A=(56.862, -5.160), B=(56.722, -5.800), zoom=12,
        relief=dict(mode='const', k=1.1, floor=0, base=-2.5, lakes=True, lakeMax=12),
        rivers=[dict(name='Loch Shiel', w0=420, w1=560, eps=30, direct=True, pts=[(56.868, -5.442), (56.852, -5.486), (56.836, -5.526), (56.82, -5.567), (56.804, -5.608), (56.788, -5.648), (56.772, -5.689), (56.756, -5.729), (56.742, -5.765)]),
                dict(name='Finnan', w0=14, w1=22, pts=[(56.905, -5.445), (56.885, -5.435), (56.870, -5.438)])],
        lakes=[],
        pts=dict(monument=(56.8714, -5.4382), viaduct=(56.8763, -5.4319), castle=(56.858, -5.468), fortwilliam=(56.8198, -5.1052), bennevis=(56.7969, -5.0036),
                 acharacle=(56.735, -5.78), glenfinnan=(56.8725, -5.443), lochailort=(56.877, -5.66), corpach=(56.843, -5.122)),
        urban=[('fortwilliam', 1800, .8), ('glenfinnan', 600, .35), ('acharacle', 700, .4), ('corpach', 900, .5)],
    ),

}

def b64(a): return base64.b64encode(a.tobytes()).decode()
def rnd(v, k=0): return round(float(v), k) if k else int(round(float(v)))

def lcp(cost, a, b):
    """least-cost 8-connected path on a grid from cell a to cell b (row, col)."""
    H, W = cost.shape; INF = 1e18; dist = np.full(cost.shape, INF); prev = {}
    dist[a] = 0; pq = [(0, a)]
    while pq:
        d, (j, i) = heapq.heappop(pq)
        if (j, i) == b: break
        if d > dist[j, i]: continue
        for dj in (-1, 0, 1):
            for di in (-1, 0, 1):
                if not dj and not di: continue
                jj, ii = j + dj, i + di
                if 0 <= jj < H and 0 <= ii < W:
                    nd = d + cost[jj, ii] * (1.4142 if dj and di else 1)
                    if nd < dist[jj, ii]: dist[jj, ii] = nd; prev[(jj, ii)] = (j, i); heapq.heappush(pq, (nd, (jj, ii)))
    out = [b]
    while out[-1] != a: out.append(prev[out[-1]])
    return out[::-1]

def rdp(pts, eps):
    if len(pts) < 3: return pts
    a, b = np.array(pts[0]), np.array(pts[-1]); ab = b - a; L = np.hypot(*ab) or 1
    d = [abs(ab[0] * (p[1] - a[1]) - ab[1] * (p[0] - a[0])) / L for p in pts[1:-1]]
    k = int(np.argmax(d)) + 1
    if d[k - 1] > eps: return rdp(pts[:k + 1], eps)[:-1] + rdp(pts[k:], eps)
    return [pts[0], pts[-1]]

def chaikin(pts, n=2):
    for _ in range(n):
        out = [pts[0]]
        for p, q in zip(pts, pts[1:]):
            out += [(.75 * p[0] + .25 * q[0], .75 * p[1] + .25 * q[1]), (.25 * p[0] + .75 * q[0], .25 * p[1] + .75 * q[1])]
        pts = out + [pts[-1]]
    return pts

def build(mid, C):
    F = Frame(C['A'], C['B'])
    print(f'{mid}: scale 1:{F.s:.2f}, map up = bearing {F.bearing:.0f}', flush=True)
    e = sample(F, NF, EXT, C['zoom'])                     # real elevation, m (row = z, col = x)
    R = C['relief']
    if R['mode'] == 'floor':                              # relief above the local valley floor
        fl = ndimage.minimum_filter(e, size=2 * R['floorR'] + 1)
        fl = ndimage.gaussian_filter(fl, R['blur'])
        fl = np.minimum(fl, e)
        h = R['base'] + (e - fl) * R['k']
    else:
        h = R['base'] + (e - R['floor']) * R['k']
    gx = np.linspace(-EXT, EXT, NF)
    toG = lambda ll: F.to_game(*ll)
    cell = lambda x, z: (int(np.clip(round((z + EXT) / (2 * EXT) * (NF - 1)), 0, NF - 1)), int(np.clip(round((x + EXT) / (2 * EXT) * (NF - 1)), 0, NF - 1)))
    # rivers: least-cost paths along the real valley bottoms between the waypoints, smoothed
    cost = 1 + np.maximum(0, e - ndimage.minimum_filter(e, size=9)) ** 1.3
    rivers = []
    for rv in C['rivers']:
        wp = [toG(p) for p in rv['pts']]
        path = []
        for p, q in zip(wp, wp[1:]):
            seg = lcp(cost, cell(*p), cell(*q))
            path += seg if not path else seg[1:]
        xy = [(gx[i], gx[j]) for j, i in path]
        if rv.get('direct'): xy = [tuple(p) for p in wp]   # a loch: straight between its waypoints
        xy = rdp(chaikin(rdp(xy, rv.get('eps', 60)), 3 if rv.get('eps') else 2), 12)
        n = len(xy)
        rivers.append(dict(name=rv['name'], pts=[[rnd(x), rnd(z), rnd(rv['w0'] + (rv['w1'] - rv['w0']) * k / max(1, n - 1))] for k, (x, z) in enumerate(xy)]))
    # lakes: hand-placed ellipses (sizes in real metres), plus SRTM's flattened water bodies where asked
    lakes = []
    for L in C['lakes']:
        x, z = toG(L['c'])
        lakes.append([rnd(x), rnd(z), rnd(L['rx'] / F.s / 2), rnd(L['rz'] / F.s / 2), rnd(math.radians(L['rot'] - F.bearing), 3)])
    lake = np.zeros_like(h, dtype=bool)
    if R.get('lakes'):
        win = ndimage.maximum_filter(e, 3) - ndimage.minimum_filter(e, 3)
        lake = (win < .35) & (e < R['floor'] + R.get('lakeMax', 7)) & (e > R['floor'] + .8)
        lake = ndimage.binary_opening(lake, iterations=1)
        lab, nl = ndimage.label(lake)
        sizes = ndimage.sum(lake, lab, range(1, nl + 1))
        lake = np.isin(lab, [k + 1 for k, s in enumerate(sizes) if s >= 6])
        lake = ndimage.binary_closing(lake, iterations=2)
    # stored heightfield: N x N, decimetres + 1000 m offset, uint16 little-endian
    hs = ndimage.zoom(ndimage.gaussian_filter(h, .6), (N - 1) / (NF - 1) + 1e-9, order=1)[:N, :N]
    hq = np.clip(np.round((hs + 1000) * 10), 0, 65535).astype('<u2')
    lk = ndimage.zoom(ndimage.gaussian_filter(lake.astype(float), .7), (N - 1) / (NF - 1) + 1e-9, order=1)[:N, :N]
    lq = np.clip(np.round(lk * 255), 0, 255).astype(np.uint8)
    pts = {k: [rnd(v) for v in toG(p)] for k, p in C['pts'].items()}
    out = dict(n=N, ext=EXT, scale=round(F.s, 3), bearing=round(F.bearing, 1), h=b64(hq), lake=b64(lq) if lake.any() else None,
               rivers=rivers, lakes=lakes, pts=pts, urban=[[*pts[k], r / F.s, d] for k, r, d in C['urban']])
    out['urban'] = [[rnd(a), rnd(b), rnd(c), d] for a, b, c, d in out['urban']]
    for key in ('loc', 'wall'):
        if key in C: out[key] = [[rnd(v) for v in toG(p)] for p in C[key]]
    print(f'  height {hs.min():.0f}..{hs.max():.0f} m, rivers {[len(r["pts"]) for r in rivers]}, lake cells {int(lake.sum())}')
    return out

if __name__ == '__main__':
    only = sys.argv[1:] or list(MAPS)
    path = os.path.join(os.path.dirname(__file__), '../../client/js/geodata.js')
    old = {}
    if os.path.exists(path):
        src = open(path).read(); old = json.loads(src[src.index('{'):src.rindex('}') + 1])
    for k in only: old[k] = build(k, MAPS[k])
    with open(path, 'w') as f:
        f.write('// Generated by tools/maps/build_maps.py: real terrain (AWS Terrain Tiles: SRTM, GMTED and other public\n')
        f.write('// elevation data), river courses traced along the real valley floors, and landmark positions, in game metres.\n')
        f.write('export const GEO = ' + json.dumps(old, separators=(',', ':')) + ';\n')
    print('wrote', path, os.path.getsize(path), 'bytes')
