"""A film of the ride kept apart, as the network paints it (docs/painter.md, "Teaching it").

  python painter/film.py [--name look] [--film film] [--out FILE.mp4]

Picture after picture as on a ride: each sees the 3D picture and its own last one moved along by the
camera. Left the 3D world as it is, right the painted one; and what it
says of itself: how much a picture differs from the last one moved along, where that says something, for both;
and how much the long ride spoils it: how far it is from the same picture a little after a start."""
import argparse, time

import imageio.v2 as imageio
import numpy as np
import torch

from clips import DATA, carry, clips, flow, read, sees, told
from net import SIZES, Painter


def rides(net, c, dev, n=None, first=0):
    """The painted pictures first..n of a clip (or a film), one after the other, with the 3D ones, as numpy; and how steady both are."""
    W, H, last, look = c["W"], c["H"], None, told(c)[None].to(dev)
    for k, cam in list(enumerate(c["frames"]))[first:n]:
        a, far, own = read(f"{c['name']}-{k:04d}.bin.gz" if len(c["frames"]) > 10 else f"{c['name']}-{k}.bin.gz", W, H)
        far = torch.from_numpy(far.copy())
        seen, steady = sees(a, far)[None].to(dev), None
        was, ok, memory = net.start(seen)
        if last:
            g, d = (x[None].to(dev) for x in flow(far, cam, last["cam"], c["ex"], riders=(a, own), then=last["a"]))
            was, ok, memory = net.onward(last["out"], last["memory"], last["far"], g, d)
            before, _ = carry(last["seen"], last["far"], g, d)
        out, memory, keep = net(seen, was, ok, memory, look)
        if last:
            s = ok.sum() * 3
            steady = [float(((x - y).abs() * ok).sum() / s * 255) for x, y in ((seen[:, :3], before), (out, was))]
        last = dict(out=out, memory=memory, seen=seen[:, :3], far=far[None].to(dev), cam=cam, a=a)
        yield a[..., :3], (out[0].permute(1, 2, 0).clamp(0, 1) * 255).round().byte().cpu().numpy(), steady, float(keep.mean())


def load(name, dev):
    s = torch.load(DATA / f"{name}.pt", map_location=dev)
    net = Painter(SIZES[s["size"]]).to(dev).eval().requires_grad_(False)
    net.load_state_dict(s["slow"])
    return net, s["n"]


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", default="look")
    ap.add_argument("--film", default="film", help="which of capture.mjs's FILMS")
    ap.add_argument("--only", type=int)
    ap.add_argument("--out")
    args = ap.parse_args()
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    net, n = load(args.name, dev)
    c = next(c for c in clips("film") if c["name"].endswith("/" + args.film))
    out = args.out or str(DATA / f"{args.name}-{args.film}.mp4")
    film, steady, t = imageio.get_writer(out, fps=c["rate"], codec="libx264", quality=8, macro_block_size=16, ffmpeg_log_level="error"), [], time.time()
    spoiled = []
    for k, (plain, painted, s, keep) in enumerate(rides(net, c, dev, args.only)):
        film.append_data(np.concatenate([plain, painted], 1))
        if s:
            steady.append(s)
        if k and k % 50 == 0:
            *_, (_, fresh, _, _) = rides(net, c, dev, k + 1, k - 8)
            spoiled.append(np.abs(fresh.astype(int) - painted).mean())
    film.close()
    print(f"{out}: {k + 1} pictures, step {n}, {time.time() - t:.0f} s; from one to the next the 3D picture differs {np.mean(steady, 0)[0]:.2f} of 255, the painted one {np.mean(steady, 0)[1]:.2f}; "
          f"the long ride spoils it by {np.mean(spoiled or [0]):.1f}, at the end {(spoiled or [0])[-1]:.1f}")
