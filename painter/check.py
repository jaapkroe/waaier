"""Makes test/data/painter.json: what a small network gives in PyTorch, for test/ui/painter.mjs to compare the shaders with.

Its weights and what it is given are made up by `numbers`, which the check has too, so that only the answer is kept."""
import base64, json
from pathlib import Path

import numpy as np
import torch

from net import LAND, LOOK, MEMORY, SEES, Painter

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
n = SEES * 4 + LAND + MEMORY
x = torch.from_numpy(numbers(n * (H // 2) * (W // 2), 2).astype(np.float32)).view(1, H // 2, W // 2, n).permute(0, 3, 1, 2)
with torch.no_grad():
    y = net.raw(x, told[None])[0].permute(1, 2, 0).contiguous().numpy()
out = Path(__file__).parent.parent / "test/data/painter.json"
out.write_text(json.dumps(dict(w=SIZE, W=W, H=H, output=base64.b64encode(y.tobytes()).decode())) + "\n")
print(out.name, out.stat().st_size, "bytes; most", abs(y).max())
