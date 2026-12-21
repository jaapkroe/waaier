"""Makes the data test/ui/painter.mjs compares the shaders with, as PyTorch has it.

test/data/painter.json: what a small network gives. Its weights and what it is given are made up by `numbers`, which
the check has too, so that only the answer is kept.

test/data/photo.json: what the network gets of the second of two pictures in a row (clips.py's sees and flow, net.py's
onward and given), and what it paints of that (net.py's paint), for the photo look's shaders (web/js/view/photo.js). A
made-up world: a road with a line, a wall of leaves, a shadow that moves on, and two riders who move on with theirs, seen by a
camera that moves and turns; each picture as capture.mjs writes it, and packed as the photo look packs it. Of each rule of
flow and carry, some pixels are kept or not by it alone."""
import base64, json, re
from pathlib import Path

import numpy as np
import torch

from clips import LAND, LINES, RIDER, ROAD, TREES, flow, sees
from net import LAND as LAND_NUMBERS, LOOK, MEMORY, SEES, Painter

ROOT = Path(__file__).parent.parent
W, H, SIZE = 48, 32, 8


def numbers(n, s=1):
    """n made-up numbers, -1..1."""
    out = np.empty(n)
    for i in range(n):
        s = (s * 1664525 + 1013904223) % 2 ** 32
        out[i] = s / 2 ** 31 - 1
    return out


net, at, told = Painter(SIZE), 0, torch.zeros(LOOK)
flat = numbers(sum(c.weight.numel() + c.bias.numel() for c in net.layers())).astype(np.float32)
for c in net.layers():
    k, b = c.weight.numel(), c.bias.numel()
    scale = 1.5 / c.weight[0].numel() ** 0.5
    flat[at: at + k] *= np.float32(scale)
    w, v = torch.from_numpy(flat[at: at + k].copy()), torch.from_numpy(flat[at + k: at + k + b].copy())
    c.weight.data, c.bias.data = w.view(c.weight.shape), v
    at += k + b
assert np.array_equal(net.weights(told), flat)
# As the shaders have them: [y][x][channel].
n = SEES * 4 + LAND_NUMBERS + MEMORY
x = torch.from_numpy(numbers(n * (H // 2) * (W // 2), 2).astype(np.float32)).view(1, H // 2, W // 2, n).permute(0, 3, 1, 2)
with torch.no_grad():
    y = net.raw(x, told[None])[0].permute(1, 2, 0).contiguous().numpy()
out = ROOT / "test/data/painter.json"
out.write_text(json.dumps(dict(w=SIZE, W=W, H=H, output=base64.b64encode(y.tobytes()).decode())) + "\n")
print(out.name, out.stat().st_size, "bytes; most", abs(y).max())

# The photo look.
PW, PH = 32, 16
EX = float(re.search(r"export const EX = ([0-9.]+)", (ROOT / "web/js/engine/scenery.js").read_text())[1])
FAR = 15  # photo.js's: a distance goes in 16 bits as log2(1 + m) of this many
GROUND = 2.0  # m: the height of the ground, under the camera too
rng = np.random.default_rng(7)


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a, dtype=np.float32).tobytes()).decode()


def lens(yaw, pitch, aspect, fov=1.0, near=0.1, far=5000.0):
    """A camera's matrix: from the world as seen from where it is, heights as drawn, to the picture."""
    f = np.array([np.sin(yaw) * np.cos(pitch), np.cos(yaw) * np.cos(pitch), np.sin(pitch)])
    r = np.cross(f, [0, 0, 1.0])
    r /= np.linalg.norm(r)
    u = np.cross(r, f)
    view = np.eye(4)
    view[0, :3], view[1, :3], view[2, :3] = r, u, -f
    t = np.tan(fov / 2)
    return np.array([[1 / (aspect * t), 0, 0, 0], [0, 1 / t, 0, 0], [0, 0, (near + far) / (near - far), 2 * near * far / (near - far)], [0, 0, -1, 0]]) @ view


def turned(a):
    """A bone's matrix: turned about the upright by a."""
    m = np.eye(4)
    m[:2, :2] = [[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]
    return m


def far16(f):
    """A distance as the photo look packs it, and as it reads that back."""
    u = np.where(f > 0, np.clip(np.floor(np.log2(f + 1) / FAR * 65535 + 0.5), 1, 65535), 0).astype(np.int64)
    return u, np.where(u > 0, np.exp2(u.astype(np.float32) / np.float32(65535) * np.float32(FAR)) - np.float32(1), 0).astype(np.float32)


def picture(cam, riders, shade):
    """The made-up world seen from cam ({x, y, z, yaw, pitch}), with riders [(where it is drawn, its bone, how turned)] and a
    shadow from shade m east (of a cloud, say) on the road ahead: its
    bytes, how far each pixel is and where on its part of a rider, as capture.mjs writes them; the camera, as capture.mjs
    has it; and the picture packed as the photo look packs it."""
    M = lens(cam["yaw"], cam["pitch"], PW / PH)
    eye = np.array([cam["x"], cam["y"], cam["z"] - GROUND * (1 - EX)])
    drawn = [dict(at=np.array(p), bone=k, m=turned(t)) for p, k, t in riders]
    a, far, own = np.zeros((PH, PW, 16), np.uint8), np.zeros((PH, PW)), np.zeros((PH, PW, 3))
    inv = np.linalg.inv(M)
    for y in range(PH):
        for x in range(PW):
            q = inv @ [(x + 0.5) / PW * 2 - 1, 1 - (y + 0.5) / PH * 2, 0, 1]
            d = q[:3] / q[3]
            d /= np.linalg.norm(d)
            hit, kind, part, place = np.inf, 0, 0, None
            if d[2] < -1e-3:  # the ground
                hit, kind = (GROUND - cam["z"]) / d[2], ROAD
            t = (9 - cam["y"]) / d[1] if d[1] > 1e-3 else np.inf  # a wall of leaves, 9 m north, 3 m high
            if t < hit and -2 < cam["x"] + t * d[0] < 1.5 and 0 < t * d[2] + cam["z"] - GROUND < 3 * EX:
                hit, kind = t, TREES + 1
            for j, r in enumerate(drawn):
                # A rider: a board 0.6 m wide and 1.6 m high on its bone, across the road.
                t, u, v = np.linalg.solve(np.stack([d, -r["m"][:3, 0], -r["m"][:3, 2]], 1), r["at"] - eye)
                if 0 < t < hit and abs(u) < 0.3 and 0 < v < 1.6:
                    hit, kind, part, place = t, RIDER, 1 + 16 * j + r["bone"], np.array([u, 0, v])
            if hit > 4000:
                continue
            X, Y = d[0] * hit + cam["x"], d[1] * hit + cam["y"]
            if kind == ROAD:
                kind = LINES if abs(X) < 0.12 else ROAD if abs(X) < 2.5 else LAND
            a[y, x, 3] = kind
            a[y, x, 9:13] = kind
            if rng.random() < 0.2:
                a[y, x, 9 + rng.integers(4)] = rng.choice([ROAD, LAND, TREES + 3, RIDER, 0])
            # The shadow, and one round each rider on the ground, that rides along with it.
            a[y, x, 7] = 90 if shade < X < shade + 1.5 and 2.5 < Y < 6 else 255
            if kind in (ROAD, LINES, LAND) and any(np.hypot(X - r["at"][0], Y - r["at"][1]) < 0.6 for r in drawn):
                a[y, x, 7] = 120
            a[y, x, 8] = int(abs(X) * 3) % 19 + 1 if kind == LAND else 0
            a[y, x, 13] = part
            far[y, x] = hit
            if place is not None:
                own[y, x] = place
    a[..., :3] = rng.integers(0, 256, (PH, PW, 3))
    a[..., 4:7] = rng.integers(0, 256, (PH, PW, 3))
    u, f = far16(far)
    bones = np.tile(np.eye(4), (len(drawn), 16, 1, 1))
    for i, r in enumerate(drawn):
        bones[i, r["bone"]] = r["m"]
    frame = dict(M=list(M.T.reshape(-1)), at=[cam["x"], cam["y"], cam["z"]], ground=GROUND,
                 riders=[dict(at=list(r["at"]), bones=list(np.transpose(b, (0, 2, 1)).reshape(-1))) for r, b in zip(drawn, bones)])
    packed = np.zeros((5, PH, PW, 4), np.uint8)
    packed[..., 3] = 255
    packed[0, ..., :3] = a[..., :3]
    packed[1, ..., :3] = a[..., 9:12]
    packed[2, ..., :3] = np.stack([a[..., 12], a[..., 4], a[..., 8]], -1)
    packed[3, ..., :3] = a[..., 5:8]
    packed[4, ..., :3] = np.stack([u >> 8, u & 255, a[..., 13]], -1)
    return a, f, own, frame, packed


# The camera rides on and turns a little; the two riders ahead ride on too, and turn.
then = dict(x=0.1, y=0.0, z=GROUND + 1.5, yaw=0.02, pitch=-0.12)
now = dict(x=0.1, y=0.45, z=GROUND + 1.5, yaw=0.05, pitch=-0.11)
a0, f0, own0, c0, p0 = picture(then, [((-1.0, 4.6, GROUND * EX + 0.1), 4, 0.0), ((-1.9, 6.2, GROUND * EX + 0.1), 0, 0.3)], 1.0)
a1, f1, own1, c1, p1 = picture(now, [((-1.0, 5.0, GROUND * EX + 0.1), 4, 0.08), ((-1.9, 6.5, GROUND * EX + 0.1), 0, 0.25)], 1.5)
grid, dist = flow(torch.from_numpy(f1), c1, c0, EX, riders=(a1, own1), then=a0)
# Which pixels each rule leaves out by itself: where a rider was or is not, or right round one; where the sun changed.
lit = lambda a: np.concatenate([a[..., :7], np.full_like(a[..., 7:8], 255), a[..., 8:]], -1)
kept = lambda g: (Painter.onward(torch.zeros(1, 3, PH, PW), torch.zeros(1, MEMORY, PH // 2, PW // 2), torch.from_numpy(f0)[None], g[None], dist[None])[1] > 0)[0, 0]
by_riders = (kept(flow(torch.from_numpy(f1), c1, c0, EX, riders=(a1, own1))[0]) & ~kept(flow(torch.from_numpy(f1), c1, c0, EX, riders=(lit(a1), own1), then=lit(a0))[0]))
by_sun = kept(flow(torch.from_numpy(f1), c1, c0, EX, riders=(lit(a1), own1), then=lit(a0))[0]) & ~kept(grid)
last = torch.from_numpy((rng.integers(0, 257, (1, 3, PH, PW)) / 256).astype(np.float32))
written = torch.from_numpy((rng.integers(-256, 257, (1, MEMORY, PH // 2, PW // 2)) / 256).astype(np.float32))
was, ok, memory = Painter.onward(last, written, torch.from_numpy(f0)[None], grid[None], dist[None])
lands = (rng.integers(-256, 257, (20, LAND_NUMBERS)) / 256).astype(np.float32)
photo = Painter(SIZE)
photo.land.weight.data = torch.from_numpy(lands)
seen = sees(a1, torch.from_numpy(f1))[None]
with torch.no_grad():
    given = photo.given(seen, was, ok, memory)
    raw = torch.from_numpy((rng.integers(-512, 513, (1, 16 + MEMORY, PH // 2, PW // 2)) / 128).astype(np.float32))
    painted, wrote, _ = Painter.paint(raw, seen, was, ok)
hwc = lambda t: t[0].permute(1, 2, 0).numpy()
rider = a1[..., 13] > 0
data = dict(
    W=PW, H=PH, ex=EX,
    frames=[dict(packed=base64.b64encode(p.tobytes()).decode(), m=c["M"], cam=dict(x=c["at"][0], y=c["at"][1], z=c["at"][2], ground=c["ground"]),
                 riders=[dict(id=i, at=r["at"], bones=r["bones"]) for i, r in zip("ab", c["riders"])]) for p, c in ((p0, c0), (p1, c1))],
    last=b64(hwc(last)), written=b64(hwc(written)), lands=b64(lands), raw=b64(hwc(raw)),
    given=b64(hwc(given)), painted=b64(hwc(painted)), wrote=b64(hwc(wrote)))
out = ROOT / "test/data/photo.json"
out.write_text(json.dumps(data) + "\n")
print(out.name, out.stat().st_size, f"bytes; of {PW * PH} pixels {int(ok.sum())} keep the last picture; of {int(rider.sum())} of a rider"
      f" {int((rider & (ok[0, 0].numpy() > 0)).sum())}; sky {int((f1 == 0).sum())}; left out round the riders {int(by_riders.sum())}, where the sun changed {int(by_sun.sum())}")
