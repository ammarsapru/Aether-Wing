# Real-world elevation for the geographic stages. Fetches Terrarium tiles (AWS Open Data "Terrain Tiles",
# Mapzen/Tilezen; SRTM, GMTED and other public sources) and samples them in a stage's game frame.
#
# Game frame: x, z in metres, +z is "up" on the in-game map and +x is to the LEFT (battle.js drawFullMap).
# Team 0's airbase sits at (0, -11200), team 1's at (0, +11200). A stage pins two real places to those
# two points, which fixes the frame's centre, rotation and horizontal scale.
import math, os, io, urllib.request
import numpy as np
from PIL import Image

CACHE = os.environ.get('DEM_CACHE', '/tmp/tiles')
R_E = 6371008.8

def tile_xy(lat, lon, z):
    n = 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y

def get_tile(z, x, y):
    os.makedirs(CACHE, exist_ok=True)
    p = f'{CACHE}/{z}_{x}_{y}.png'
    if not os.path.exists(p):
        url = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
        with urllib.request.urlopen(url, timeout=60) as r: open(p, 'wb').write(r.read())
    a = np.asarray(Image.open(p).convert('RGB')).astype(np.float64)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768

class Frame:
    def __init__(self, A, B, half=11200.0):
        self.lat0 = (A[0] + B[0]) / 2; self.lon0 = (A[1] + B[1]) / 2
        self.kx = math.cos(math.radians(self.lat0)) * math.pi / 180 * R_E; self.ky = math.pi / 180 * R_E
        ae, an = self.enu(*A); be, bn = self.enu(*B)
        L = math.hypot(be - ae, bn - an)
        self.s = L / (2 * half)                       # real metres per game metre
        self.up = ((be - ae) / L, (bn - an) / L)       # unit (east, north) of game +z
        self.right = (self.up[1], -self.up[0])         # game -x
        self.bearing = math.degrees(math.atan2(self.up[0], self.up[1])) % 360
    def enu(self, lat, lon): return ((lon - self.lon0) * self.kx, (lat - self.lat0) * self.ky)
    def to_ll(self, x, z):
        e = self.s * (z * self.up[0] - x * self.right[0]); n = self.s * (z * self.up[1] - x * self.right[1])
        return self.lat0 + n / self.ky, self.lon0 + e / self.kx
    def to_game(self, lat, lon):
        e, n = self.enu(lat, lon); e /= self.s; n /= self.s
        return (-(e * self.right[0] + n * self.right[1]), e * self.up[0] + n * self.up[1])

def sample(frame, N, ext, zoom):
    g = np.linspace(-ext, ext, N)
    X, Z = np.meshgrid(g, g)                        # row j = z, column i = x
    lat = np.empty_like(X); lon = np.empty_like(X)
    for j in range(N):
        for i in range(N):
            lat[j, i], lon[j, i] = frame.to_ll(X[j, i], Z[j, i])
    tx, ty = np.vectorize(lambda a, b: tile_xy(a, b, zoom))(lat, lon)
    x0, x1 = int(tx.min()), int(tx.max()); y0, y1 = int(ty.min()), int(ty.max())
    mos = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256))
    for ty_ in range(y0, y1 + 1):
        for tx_ in range(x0, x1 + 1):
            mos[(ty_ - y0) * 256:(ty_ - y0 + 1) * 256, (tx_ - x0) * 256:(tx_ - x0 + 1) * 256] = get_tile(zoom, tx_, ty_)
    px = (tx - x0) * 256 - .5; py = (ty - y0) * 256 - .5
    i0 = np.clip(np.floor(px).astype(int), 0, mos.shape[1] - 2); j0 = np.clip(np.floor(py).astype(int), 0, mos.shape[0] - 2)
    u = np.clip(px - i0, 0, 1); v = np.clip(py - j0, 0, 1)
    return (mos[j0, i0] * (1 - u) + mos[j0, i0 + 1] * u) * (1 - v) + (mos[j0 + 1, i0] * (1 - u) + mos[j0 + 1, i0 + 1] * u) * v

def hillshade(h, gs):
    gy, gx = np.gradient(h, gs)
    n = np.dstack([-gx, np.ones_like(h), -gy]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    L = np.array([.5, .7, .5]); L /= np.linalg.norm(L)
    return np.clip(n @ L, 0, 1)
