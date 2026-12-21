"""The painter's network, as web/js/view/painter.js runs it: the same layers in the same order."""
import torch
import torch.nn as nn
import torch.nn.functional as F

from clips import carry

SEES = 15  # numbers of each pixel
LAND, MEMORY = 4, 8  # and of each 2 × 2: what it learned of its kind of land, and what it wrote down for itself at the last picture
LANDS = 20  # kinds of land, with none (clips.py's LANDS)
LOOK = 11  # what it is told of the ride: the season, the hour and the weather (clips.py's `told`)
SIZES = {"small": 16, "middle": 32, "large": 48}
DEPTH = 2


class Conv(nn.Conv2d):
    """3 × 3 (or 1 × 1), the last pixel going on at the edge. What it is told of the ride moves its biases: the same for
    a whole ride, so on the device it costs nothing."""

    def __init__(self, a, b, step=1, size=3):
        super().__init__(a, b, size, step)
        self.look = nn.Parameter(torch.zeros(b, LOOK))

    def forward(self, x, told):
        x = F.pad(x, (1, 1, 1, 1), mode="replicate") if self.kernel_size == (3, 3) else x
        return super().forward(x) + (told @ self.look.T)[:, :, None, None]


class Block(nn.Module):
    def __init__(self, c):
        super().__init__()
        self.a, self.b = Conv(c, c), Conv(c, c)
        nn.init.zeros_(self.b.weight)
        nn.init.zeros_(self.b.bias)

    def forward(self, x, told):
        return x + self.b(F.relu(self.a(x, told)), told)


class Painter(nn.Module):
    """Sees a picture (clips.py's `sees`), and the last one it made and what it wrote down then, moved along (`onward`), and is
    told (B, LOOK) of the ride. Gives its picture (B, 3, H, W), 0..1, what it writes down (B, MEMORY, H / 2, W / 2), and how much
    of the last picture it kept."""

    def __init__(self, w):
        super().__init__()
        c = [w, 2 * w, 4 * w, 6 * w]
        self.w = w
        self.land = nn.Embedding(LANDS, LAND)
        self.first = Conv(SEES * 4 + LAND + MEMORY, c[0])
        self.down = nn.ModuleList([nn.ModuleList([Block(k) for _ in range(DEPTH)]) for k in c])
        self.less = nn.ModuleList([Conv(c[i], c[i + 1], 2) for i in range(3)])
        self.up = nn.ModuleList([Conv(c[i + 1], c[i], size=1) for i in range(3)])
        self.back = nn.ModuleList([nn.ModuleList([Block(c[i]) for _ in range(DEPTH)]) for i in range(3)])
        self.last = Conv(c[0], 16 + MEMORY)
        # The 2 × 2 pixels one place becomes start alike: else their differences stay in the picture as a fine grid.
        for v in (self.last.weight.data, self.last.bias.data):
            v[:16] = v[:16:4].repeat_interleave(4, 0)

    def given(self, seen, was, ok, memory):
        """What goes in, (B, SEES * 4 + LAND + MEMORY, H / 2, W / 2), in the order of painter.js's SEES."""
        land = self.land(seen[:, 11].long()).permute(0, 3, 1, 2)
        return torch.cat([F.pixel_unshuffle(torch.cat([seen[:, :11], was, ok], 1), 2), F.avg_pool2d(land, 2), memory], 1)

    def raw(self, x, told):
        h, skips = self.first(x, told), []
        for i in range(4):
            for b in self.down[i]:
                h = b(h, told)
            if i < 3:
                skips.append(h)
                h = self.less[i](h, told)
        for i in (2, 1, 0):
            # Four alike: told apart, they would draw a grid that stays on the screen. The grain, that sticks to the world, is to
            # be where its texture comes from.
            h = F.interpolate(self.up[i](h, told), scale_factor=2, mode="nearest") + skips[i]
            for b in self.back[i]:
                h = b(h, told)
        return self.last(h, told)

    def forward(self, seen, was, ok, memory, told):
        return self.paint(self.raw(self.given(seen, was, ok, memory), told), seen, was, ok)

    @staticmethod
    def paint(raw, seen, was, ok):
        y = F.pixel_shuffle(raw[:, :16], 2)
        # What it paints is the 3D picture's colour and what it adds; what it keeps only where the last picture says something.
        new = torch.sigmoid(y[:, :3] + torch.logit(seen[:, :3].clamp(0.02, 0.98)))
        keep = torch.sigmoid(y[:, 3:] - 1) * ok
        return new * (1 - keep) + was * keep, torch.tanh(raw[:, 16:]), keep

    @staticmethod
    def onward(out, memory, far_was, grid, dist):
        """Its last picture and what it wrote down, moved along by flow's grid, and where they say something. Elsewhere they are 0."""
        was, ok = carry(out, far_was, grid, dist)
        H, W = grid.shape[1:3]
        # Of each 2 × 2 the first, half a pixel on.
        at = grid[:, ::2, ::2] + torch.tensor([1 / W, 1 / H], device=grid.device)
        return was * ok, ok, F.grid_sample(memory, at, align_corners=False, padding_mode="border") * ok[:, :, ::2, ::2]

    def start(self, seen):
        """As `onward`, where there is no last picture."""
        B, _, H, W = seen.shape
        return seen.new_zeros(B, 3, H, W), seen.new_zeros(B, 1, H, W), seen.new_zeros(B, MEMORY, H // 2, W // 2)

    def layers(self):
        """Its convolutions, in the order of painter.js's `layers`."""
        out = [self.first]
        for i in range(4):
            out += [c for b in self.down[i] for c in (b.a, b.b)] + ([self.less[i]] if i < 3 else [])
        for i in (2, 1, 0):
            out += [self.up[i]] + [c for b in self.back[i] for c in (b.a, b.b)]
        return out + [self.last]

    def weights(self, told):
        """All of them as painter.js takes them, for a ride of which it is told this (LOOK): each layer's [out][in][pixel],
        then its biases."""
        out = []
        for c in self.layers():
            out += [c.weight.reshape(-1), c.bias + c.look @ told.to(c.look)]
        return torch.cat(out).detach().float().cpu().numpy()
