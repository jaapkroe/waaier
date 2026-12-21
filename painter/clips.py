"""The clips of capture.mjs, and how a picture moves along with the camera."""
import gzip, json, os
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from PIL import ImageFilter

DATA = Path(os.environ.get("PAINTER_DATA") or "painter/data")
SKY, ROAD, LINES, SMALL, LAND, TREES, RIDER = 0, 1, 2, 3, 4, 10, 20  # kinds of things; TREES and on: scenery.js's TREES in order
SKIES = {"season": ["spring", "summer", "autumn", "winter"], "time": ["morning", "day", "evening"], "weather": ["clear", "clouds", "fog", "rain"]}
KINDS = ["pine", "broad", "fir", "poplar", "birch", "willow", "fruit", "bush"]
# Kinds of land, in scenery.js's order, after the one of no land.
LANDS = ["", "grass", "farm", "meadow", "forest", "heath", "sand", "rock", "town", "water", "sea", "snow", "wet", "orchard", "paved", "park", "scrub", "cemetery", "pitch", "vineyard"]


def read(path, W, H):
    """A picture of capture.mjs: (H, W, 16) bytes, (H, W) metres, and (H, W, 3) metres: the place on its part of a rider."""
    b = np.frombuffer(gzip.decompress(Path(path).read_bytes()), np.uint8)
    f = np.frombuffer(b[W * H * 16:].tobytes(), np.float32)
    return b[: W * H * 16].reshape(H, W, 16), f[: W * H].reshape(H, W), f[W * H:].reshape(H, W, 3)


def flow(far, now, was, ex, x0=0, y0=0, size=None, riders=None, then=None):
    """Where each pixel of the picture `now` (its far: (H, W) metres) was in the one of `was`.

    (H, W, 2) as grid_sample takes it, and how far it was from that camera. The heights are drawn
    ex times as big above the ground under the camera, and that ground goes up and down with it.
    Of a piece of the picture: its far, where it starts and the (W, H) of the whole. riders: the
    rest of `read` there, its bytes and its places on a rider: these move on their own. then: the
    bytes of the whole picture `was`.
    """
    h, w = far.shape
    W, H = size or (w, h)
    M, N = (torch.tensor(c["M"], dtype=torch.float64).view(4, 4).T for c in (now, was))
    y, x = torch.meshgrid((torch.arange(h, dtype=torch.float64) + y0 + 0.5) / H, (torch.arange(w, dtype=torch.float64) + x0 + 0.5) / W, indexing="ij")
    ray = torch.stack([x * 2 - 1, 1 - y * 2, torch.zeros_like(x), torch.ones_like(x)], -1) @ torch.linalg.inv(M).T
    ray = ray[..., :3] / ray[..., 3:]
    sky = far <= 0
    p = ray / ray.norm(dim=-1, keepdim=True) * torch.where(sky, torch.tensor(1e6), far).double()[..., None]
    a, b = (torch.tensor(c["at"], dtype=torch.float64) for c in (now, was))
    # The sky is too far to come nearer.
    z = (p[..., 2] + a[2] - now["ground"] * (1 - ex)) / ex
    q = torch.stack([p[..., 0] + a[0] - b[0], p[..., 1] + a[1] - b[1], was["ground"] * (1 - ex) + z * ex - b[2]], -1)
    q = torch.where(sky[..., None], p, q)
    lost = torch.zeros_like(sky)
    if riders is not None and len(was["riders"]) != len(now["riders"]):
        # One came or went, as behind a hill, and nothing says which: these were nowhere.
        lost = torch.from_numpy(riders[0][..., 13] > 0)
    elif riders is not None and was["riders"]:
        part, own = torch.from_numpy(riders[0][..., 13].astype(np.int64)), torch.from_numpy(riders[1].astype(np.float64))
        here = part > 0
        who, bone = (part[here] - 1) // 16, (part[here] - 1) % 16
        at = torch.tensor([r["at"] for r in was["riders"]], dtype=torch.float64) - b + torch.tensor([0, 0, was["ground"] * (1 - ex)])
        bones = torch.tensor([r["bones"] for r in was["riders"]], dtype=torch.float64).view(len(at), -1, 4, 4)[who, bone]
        q[here] = at[who] + (torch.cat([own[here], torch.ones(len(who), 1)], -1)[:, None] @ bones)[:, 0, :3]
    c = torch.cat([q, torch.ones_like(q[..., :1])], -1) @ N.T
    # What is behind the camera was not in the picture.
    back = (c[..., 3:] <= 0.01) | lost[..., None]
    grid = torch.where(back, 9.0, torch.stack([c[..., 0], -c[..., 1]], -1) / c[..., 3:].clamp(min=0.01)).float()
    if riders is not None and then is not None:
        # What was there is not what is here: a rider that hid it, or a shadow that rides along with one. As far as the road
        # under it, it is no nearer, so `carry` would keep it. Nor what was right round a rider, above and below too: what it
        # painted over the edge of one, that the road would carry off.
        i, j = (((grid[..., k] + 1) * n / 2).long().clamp(0, n - 1).numpy() for k, n in ((1, H), (0, W)))
        was_there, here = then[i, j], riders[0]
        other = np.where(here[..., 13] > 0, was_there[..., 13] == 0, widen(then[..., 13] > 0, BESIDE)[i, j])
        other |= np.abs(was_there[..., 7].astype(int) - here[..., 7]) > LIGHT
        grid[torch.from_numpy(other)] = 9.0
    return grid, torch.where(sky, torch.tensor(0.0), q.norm(dim=-1).float())


def widen(m, n):
    """A mask (H, W) and all within n pixels of it, across and up and down."""
    out = m.copy()
    for d in range(1, n + 1):
        out[:, d:] |= m[:, :-d]
        out[:, :-d] |= m[:, d:]
    rows = out.copy()
    for d in range(1, n + 1):
        out[d:] |= rows[:-d]
        out[:-d] |= rows[d:]
    return out


def carry(pic, far_was, grid, dist, sky=False):
    """A picture (B, C, H, W) moved along by flow's grid (B, H, W, 2), and where it has something to say: in the picture,
    not behind something else there, nor right beside something nearer, whose leaves it painted over the edge: they would
    stay behind in what is there. Far away nothing moves as much: there it says something nearly everywhere, as what is
    new in each picture there flickers most. Of the sky nothing, as the network needs no last picture of it, but with
    `sky`: then where it was open sky there too, well away from any leaves."""
    out = F.grid_sample(pic, grid, align_corners=False, padding_mode="border")
    seen = F.grid_sample(far_was[:, None], grid, mode="nearest", align_corners=False, padding_mode="border")[:, 0]
    inside = (grid.abs() <= 1).all(-1)
    # Beside, not above: along a row level ground is as far everywhere.
    near = -F.max_pool2d(-torch.where(far_was > 0, far_was, 1e6)[:, None], (1, 2 * BESIDE + 1), 1, (0, BESIDE))
    near = F.grid_sample(near, grid, mode="nearest", align_corners=False, padding_mode="border")[:, 0]
    off = (seen / dist.clamp(min=0.1) - 1).abs()
    same = (dist > 0) & (seen > 0) & ((off < 0.06) & (near > seen * 0.8) | (dist > AFAR) & (off < 0.3) & (near > AFAR * 0.8))
    if sky:
        open_sky = -F.max_pool2d((far_was > 0).float()[:, None], 2 * BESIDE + 1, 1, BESIDE)
        same |= (dist <= 0) & (F.grid_sample(open_sky, grid, mode="nearest", align_corners=False, padding_mode="border")[:, 0] == 0)
    return out, (inside & same)[:, None].float()


def sees(a, far):
    """What the network sees of a picture, but for what it made of the last one: (12, H, W), of which the last is the kind of
    land, a number in LANDS. painter.js's SEES says what the rest is."""
    a = torch.from_numpy(a.copy())
    part = lambda f: f(a[..., 9:13]).float().mean(-1)  # of a pixel's four
    return torch.stack([*(a[..., k].float() / 255 for k in range(3)), torch.log2(far.clamp(min=1)) / 14, a[..., 4].float() / 255,
                        part(lambda k: (k == ROAD) * 0.5 + (k == LINES) * 1.0), part(lambda k: (k >= TREES) & (k < RIDER)), part(lambda k: k == RIDER),
                        *(a[..., k].float() / 255 for k in (5, 6, 7)), a[..., 8].float()])


AFAR = 60  # m
BESIDE = 6  # pixels beside something nearer in which the last picture says nothing
LIGHT = 64  # of 255: sunlight that changes more than this from one picture to the next is a shadow that moved on
REACH = 64  # pixels round a rider in which a shadow on the road is its own
GOOD = 0.92  # a photo less like ours than this teaches nothing


def strays(photo, a, sky):
    """Where a photo has sky and our picture has not, or the other way round, (H, W): a mountain or a tree left out or thought up.
    In fog far things look like the sky, and through bare trees it is seen; water and snow shine as it does."""
    p, kind = np.asarray(photo.convert("RGB")).astype(int), a[..., 3]
    ours, H = kind == SKY, len(a)
    low, high = a[..., :3].min(-1), a[..., :3].max(-1)
    dry = (kind > LINES) & (kind != RIDER) & ((kind != LAND) | (a[..., 2] <= 1.15 * a[..., 0]) & ((high < 185) | (low < 0.7 * high)))
    if sky["season"] == "winter":
        dry &= (kind < TREES) | np.isin(kind, [TREES + KINDS.index(k) for k in ("pine", "fir")])
    even = abs(p - np.asarray(photo.convert("RGB").filter(ImageFilter.BoxBlur(4))).astype(int)).max(-1) < 5
    dry &= sky["weather"] != "fog"
    # A blue sky it can be told by, wherever it is.
    out = dry & even & (p[..., 2] > p[..., 0] + 25) & (p[..., 2] > 150) & (a[..., 4] < 250) if sky["weather"] == "clear" else np.zeros_like(ours)
    if ours.mean() > 0.01:
        # Its sky, row by row: the middle colour of where ours is.
        rows = np.array([np.median(p[y][ours[y]], 0) if ours[y].sum() > 20 else (-1, -1, -1) for y in range(H)])
        known = np.flatnonzero(rows[:, 0] >= 0)
        if len(known):
            rows = np.stack([np.interp(np.arange(H), known, rows[known, k]) for k in range(3)], -1)
            off = abs(p - rows[:, None]).max(-1)
            out |= np.where(ours, off > 45, (off < 14) & even & dry & (np.arange(H)[:, None] < known.max()))
    return out


def like(photo, a, sky):
    """How well a photo keeps to our picture: the share of the upper two thirds where both or neither are sky, or of the road
    where both or neither are red, whichever is less. It leaves out roads of clinkers."""
    wrong = strays(photo, a, sky)[: len(a) * 2 // 3].mean()
    road, red = a[..., 3] == ROAD, a[..., 0] > 1.5 * a[..., 1]
    road &= (a[..., 0] < 1.2 * a[..., 1]) | red & (a[..., 0] >= 180)  # grey or red; a clinker road is between them
    p = np.asarray(photo.convert("RGB").filter(ImageFilter.BoxBlur(6))).astype(int)  # bricks and what is between them as one
    return float(min(1 - wrong, ((p[..., 0] > 1.2 * p[..., 1]) == red)[road].mean() if road.any() else 1))


def soft(x, n):
    """(B, C, H, W) blurred over some n pixels each way."""
    for _ in range(3):
        x = F.avg_pool2d(F.pad(x, (n, n, n, n), mode="replicate"), 2 * n + 1, 1)
    return x


def shade(photo, a, far, c):
    """Where a teacher's photo (3, H, W), 0..1, has a shadow on the road or the land near by that is not there, or none where one
    is: (1, H, W), 1 there. All that teaches is that there is often shade some way ahead, and that then rides along."""
    out = missed = torch.zeros(1, 1, *photo.shape[1:])
    if c["sky"]["weather"] != "clear":
        return out[0]
    a, far = torch.from_numpy(a.copy()), torch.from_numpy(far.copy())
    road, red = a[..., 3] == ROAD, a[..., 0] > 1.2 * a[..., 1].float()
    broad = soft(photo[None], 4 if c.get("under") == "paving_stones" else 1)[0]  # between stones it is dark too
    sun = a[..., 7] > 250
    for what in (road & red, road & ~red, a[..., 3] == LINES):
        if (what & sun).float().mean() > 0.002:
            lit = torch.quantile(broad[:, what & sun][:, ::7], 0.7, 1).view(3, 1, 1)
            bright = (broad / lit).mean(0)
            # Not the grass that hangs over its side.
            dark = what & sun & (bright < 0.85) & (broad[1] < 1.06 * torch.maximum(broad[0], broad[2]))
            out = torch.maximum(out, dark.float()[None, None])
            missed = torch.maximum(missed, (what & (a[..., 7] < 180) & (bright > 0.9)).float()[None, None])
    # Those of trees lie across the road; the narrow dark side of it is to be learned. But close to a rider it is the rider's
    # shadow, as thin as its wheels: one the 3D has not would be carried off by the road, a trail behind the rider.
    across = (F.avg_pool2d(out, (1, 41), 1, (0, 20)) > 0.6).float()
    rider = torch.from_numpy(widen(a[..., 13].numpy() > 0, REACH) & (a[..., 3] == ROAD).numpy()).float()[None, None]
    out = torch.maximum(out * torch.maximum(F.max_pool2d(across, (1, 41), 1, (0, 20)), rider), (soft(missed, 2) > 0.5).float())
    # On each kind of land, rougher and with more light and dark of its own.
    near = (a[..., 3] == LAND) & (a[..., 8] > 0) & (far < 80)
    for i in torch.unique(a[..., 8][near]):
        what = near & (a[..., 8] == i)
        if (what & sun).sum() > 500:
            here = what.float()[None, None]
            bright = (soft(photo.mean(0) * here, 3) / soft(here, 3).clamp(min=1e-3))[0, 0]
            bright = bright / torch.median(bright[what & sun])
            out = torch.maximum(out, ((what & sun & (bright < 0.65)) | (what & (a[..., 7] < 170) & (bright > 0.9))).float()[None, None])
    # Not on a rider, whose legs stand in the shadow round it.
    return F.max_pool2d(out, 5, 1, 2)[0] * (a[..., 3] != RIDER)


def says(photo, a, far, c):
    """Where a teacher's photo is to be learned from, (1, H, W), 1 there: not where it thought up a shadow, nor where it has
    much sky for a mountain, or a tree for the sky. Small bits it may: sky between leaves is what makes a tree."""
    p = torch.from_numpy(np.asarray(photo.convert("RGB")).copy()).permute(2, 0, 1).float() / 255
    astray = soft(torch.from_numpy(strays(photo, a, c["sky"])).float()[None, None], 5) > 0.5
    return 1 - torch.maximum(shade(p, a, far, c), F.max_pool2d(astray.float(), 13, 1, 6)[0])


def told(c):
    """What the network is told of a clip's ride: its season, hour and weather, a 1 for what it is."""
    return torch.tensor([float(c["sky"][k] == v) for k, all in SKIES.items() for v in all])


def clips(what="clips"):
    return [json.loads(p.read_text()) | {"name": str(p)[:-5]} for p in sorted((DATA / what).glob("*.json"))]
