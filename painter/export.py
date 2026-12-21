"""Writes what the network learned for the photo look (docs/painter.md, "In a ride"): web/painter/<size>.bin.

  python painter/export.py [--name look] [--out web/painter]

In 16 bits, as web/js/view/photo.js's `weightsFor` reads them: of each layer in the order of painter.js's
`layers` its weights [out][in][pixel], its biases, and how much each of what it is told of a ride (LOOK)
adds to each bias; then of each kind of land its numbers. Not in git, as the worlds are not: make image
takes it in where it is there."""
import argparse
from pathlib import Path

import numpy as np
import torch

from film import load
from net import SIZES

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", default="look")
    ap.add_argument("--out", default=str(Path(__file__).parent.parent / "web/painter"))
    args = ap.parse_args()
    net, n = load(args.name, "cpu")
    parts = []
    for c in net.layers():
        parts += [c.weight.reshape(-1), c.bias, c.look.reshape(-1)]
    parts.append(net.land.weight.reshape(-1))
    flat = torch.cat(parts).detach().numpy()
    out = Path(args.out) / f"{next(k for k, w in SIZES.items() if w == net.w)}.bin"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(flat.astype("<f2").tobytes())
    print(f"{out}: {len(flat)} numbers of step {n}, most {np.abs(flat).max():.2f}")
