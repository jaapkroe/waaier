"""Teaches the painter's network what the teacher painted (docs/painter.md, "Teaching it").

  python painter/train.py --size middle --minutes 240 [--batch 2] [--crop 256] [--name look]

On an AMD or an NVIDIA GPU, or the CPU. Each step rides a clip, to and fro: the network gets the 3D picture
and its own last one moved along by the camera, and paints; what the teacher painted of the clip's one
picture, moved along too, is what each should look like. First it rides a while without learning, and at
times its last picture is spoiled: so it learns to mend what went wrong, where it else smears more with every
picture. It saves PAINTER_DATA/<name>.pt every some minutes, and goes on from there when it is there."""
import argparse, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image
from torchvision.models import VGG16_Weights, vgg16

from clips import DATA, GOOD, carry, clips, flow, like, read, says, sees, told
from net import SIZES, Painter

TREES_MORE, RIDERS_MORE = 2, 4  # trees are furthest from a photo, and riders small: so much more the eye heeds them
FINE = 0.6  # how much of its finest detail a picture loses, at most, when it is moved along
ABOUT = 0.12, 0.02  # how far from what is beside it a place may be of which the teacher says nothing; and the even sky
WILD = 6  # what it adds to the 3D picture's colour, on a logit's scale, that takes black to white
RIDE = [0, 1, 2, 3, 2, 1]  # the pictures of a clip in the order a step rides them, round and round


class Eye(nn.Module):
    """What VGG16 makes of two pictures at four depths; how different that is, place by place; and how different their texture:
    which of it goes together in each piece of 64 pixels, wherever in it. Blades of grass count as that, not each in its place."""

    def __init__(self):
        super().__init__()
        f = vgg16(weights=VGG16_Weights.IMAGENET1K_V1).features.eval().requires_grad_(False)
        self.parts = nn.ModuleList([f[:4], f[4:9], f[9:16], f[16:23]])
        self.register_buffer("mean", torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1))
        self.register_buffer("std", torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1))
        # Of many channels, 48 mixes of them: the same each time.
        mix = torch.Generator().manual_seed(1)
        for i, c in enumerate((64, 128, 256)):
            self.register_buffer(f"mix{i}", F.normalize(torch.randn(48, c, 1, 1, generator=mix), dim=1))

    def texture(self, x, i):
        x = F.conv2d(x.float(), getattr(self, f"mix{i}"))
        B, C, H, W = x.shape
        n = 64 >> i
        x = x[:, :, : H // n * n, : W // n * n].reshape(B, C, H // n, n, W // n, n).permute(0, 2, 4, 1, 3, 5).flatten(4).flatten(0, 2)
        return x @ x.transpose(1, 2) / n ** 2

    def forward(self, a, b, heed):
        """heed (B, 1, H, W): how much each place counts."""
        a, b, out, all = (a - self.mean) / self.std, (b - self.mean) / self.std, 0, ([], [])
        texture = 0
        for i, p in enumerate(self.parts):
            a = p(a)
            with torch.no_grad():
                b = p(b)
            x, y = F.normalize(a, dim=1), F.normalize(b, dim=1)
            out = out + ((x - y).pow(2).sum(1, keepdim=True) * F.interpolate(heed, x.shape[2:], mode="area")).mean() / heed.mean()
            if i < 3:
                with torch.autocast(a.device.type, enabled=False):
                    ours, theirs = self.texture(a, i), self.texture(b, i)
                    texture = texture + ((ours - theirs).abs().mean((1, 2)) / theirs.abs().mean((1, 2)).clamp(min=1e-2)).div(3).log1p().mean()
            # As big as the critic's other numbers.
            all[0].append(x * a.shape[1] ** 0.5), all[1].append(y * a.shape[1] ** 0.5)
        return out, texture, *all


class Critic(nn.Module):
    """Tells the teacher's pictures from the network's, patch by patch, by what the eye sees at each depth and the 3D picture."""

    def __init__(self, w=64):
        super().__init__()
        n = nn.utils.spectral_norm
        self.parts = nn.ModuleList([nn.Sequential(n(nn.Conv2d(c + 11, w, 1)), nn.LeakyReLU(0.2), n(nn.Conv2d(w, w, 3, 1, 1)), nn.LeakyReLU(0.2),
                                                  n(nn.Conv2d(w, w, 3, 2, 1)), nn.LeakyReLU(0.2), n(nn.Conv2d(w, 1, 1))) for c in (64, 128, 256, 512)])

    def forward(self, feats, seen):
        return [p(torch.cat([f, F.interpolate(seen, f.shape[2:], mode="area")], 1)).float() for p, f in zip(self.parts, feats)]


def ghosts(was, ok, rider):
    """A last picture (B, 3, H, W) with a trail below each rider (B, 1, H, W), fading: copies of it, or dark as its shadow, as a
    network makes when what it painted round a rider is carried off by the road. Where it is to be the road again."""
    B, _, H, W = was.shape
    r = lambda *shape: torch.rand(*shape, device=was.device)
    out, step, n = was.clone(), 2 + (r(B) * 10).long(), 3 + (r(B) * 6).long()
    dark = r(B, 1, 1, 1) < 0.5
    for b in range(B):
        for i in range(1, int(n[b]) + 1):
            dy = int(step[b]) * i
            if dy >= H:
                break
            here = torch.zeros_like(rider[b])
            here[:, dy:] = rider[b][:, :-dy]
            look = torch.zeros_like(was[b])
            look[:, dy:] = was[b][:, :-dy]
            look = torch.where(dark[b], was[b] * 0.55, look)
            a = (0.7 * (1 - i / (int(n[b]) + 1)) * here * (1 - rider[b]) * ok[b])
            out[b] = out[b] * (1 - a) + look * a
    return out


def spoil(was):
    """A last picture (B, C, H, W) as a ride can go wrong: smeared along the way, off in colour, and with pieces of elsewhere or of noise."""
    B, _, H, W = was.shape
    r = lambda *shape: torch.rand(*shape, device=was.device)
    big, at, out = r(B) * 0.04, r(B, 2) * 2 - 1, 0
    for i in range(5):
        s = 1 - big * i
        grid = F.affine_grid(torch.stack([torch.stack([s, 0 * s, at[:, 0] * (1 - s)], 1), torch.stack([0 * s, s, at[:, 1] * (1 - s)], 1)], 1), was.shape, align_corners=False)
        out = out + F.grid_sample(was, grid, align_corners=False, padding_mode="border") / 5
    out = out + (r(B, 3, 1, 1) - 0.5) * 0.15
    other = torch.roll(was.flip(0), (H // 3, W // 3), (2, 3))
    noise = F.interpolate(r(B, 3, H // 4, W // 4).round(), scale_factor=4) if r(1) < 0.5 else r(B, 3, H, W).round()
    other = torch.where(r(B, 1, 1, 1) < 0.4, noise, other)
    y, x = torch.meshgrid(torch.arange(H, device=was.device), torch.arange(W, device=was.device), indexing="ij")
    for _ in range(3):
        cy, cx, ry, rx = (r(B, 1, 1) * n for n in (H, W, H / 5, W / 5))
        out = torch.where((((y - cy) / (ry + 4)) ** 2 + ((x - cx) / (rx + 4)) ** 2 < 1)[:, None], other, out)
    return out.clamp(0, 1)


def beside(target, sure, seen, far):
    """For where the teacher says nothing: what it made of the same thing close by, the sky, riders, road, lines, trees, walls or land,
    in the sun or in shade, on the whole; and where that is known. Else the road in a rider's shadow is to be as bright as beside it."""
    sky, road, tree, rider, wall = far[:, None] <= 0, seen[:, 5:6], seen[:, 6:7] > 0, seen[:, 7:8] > 0, seen[:, 4:5] < 60 / 255
    sun = seen[:, 10:11] > 0.9
    left, like, known = torch.ones_like(sky), 0, 0
    for what in (sky, rider, road > 0.75, road > 0.25, tree, wall, left):
        for lit in (sun, ~sun):
            here = (what & lit & left).float()
            near = F.avg_pool2d(torch.cat([target * here * sure, here * sure], 1), 8)
            near = F.interpolate(F.avg_pool2d(near, 9, 1, 4), scale_factor=8, mode="bilinear")
            like = like + here * near[:, :3] / near[:, 3:].clamp(min=1e-3)
            known = known + here * (near[:, 3:] > 0.01)
        left = left & ~what
    return like, known


class Clips(torch.utils.data.Dataset):
    """Crops of clips that have a teacher's picture: what the network sees, the target and the ways between its pictures."""

    def __init__(self, crop, tag):
        have = [c for c in clips() if Path(f"{c['name']}-{tag}.png").exists()]
        with ThreadPoolExecutor() as pool:
            good = list(pool.map(lambda c: like(Image.open(f"{c['name']}-{tag}.png"), read(f"{c['name']}-{c['taught']}.bin.gz", c["W"], c["H"])[0], c["sky"]), have))
        self.all = [c for c, g in zip(have, good) if g >= GOOD]
        print(f"{len(have)} pictures of the teacher, {len(have) - len(self.all)} left out: they went their own way", flush=True)
        self.crop, self.tag = crop, tag

    def __len__(self):
        return len(self.all)

    def __getitem__(self, i):
        c, n = self.all[i], self.crop
        W, H, t, cams = c["W"], c["H"], c["taught"], c["frames"]
        rng = np.random.default_rng(torch.randint(2 ** 31, ()).item())
        x0, y0 = int(rng.integers(0, (W - n) // 2 + 1) * 2), int(rng.integers(0, (H - n) // 2 + 1) * 2)
        cut = np.s_[..., y0: y0 + n, x0: x0 + n]
        pics = [read(f"{c['name']}-{k}.bin.gz", W, H) for k in range(len(cams))]
        far = [torch.from_numpy(p[1].copy()) for p in pics]
        riders = [(p[0][y0: y0 + n, x0: x0 + n], p[2][y0: y0 + n, x0: x0 + n]) for p in pics]
        photo = Image.open(f"{c['name']}-{self.tag}.png")
        teaches = says(photo, *pics[t][:2], c)
        photo = torch.from_numpy(np.asarray(photo.convert("RGB")).copy()).permute(2, 0, 1).float() / 255
        seen, target, sure = [], [], []
        for k in range(len(cams)):
            seen.append(sees(pics[k][0], far[k])[cut])
            if k == t:
                target.append(photo[cut]), sure.append(teaches[cut])
            else:
                g, d = flow(far[k][cut], cams[k], cams[t], c["ex"], x0, y0, (W, H), riders[k], pics[t][0])
                p, ok = carry(torch.cat([photo, teaches])[None], far[t][None], g[None], d[None], sky=True)
                target.append(p[0, :3]), sure.append(ok[0] * (p[0, 3:] > 0.99))
        ways = []
        for a, b in zip(RIDE, RIDE[1:] + RIDE[:1]):
            g, d = flow(far[b][cut], cams[b], cams[a], c["ex"], x0, y0, (W, H), riders[b], pics[a][0])
            # From the whole picture's −1..1 to the crop's.
            g = torch.stack([((g[..., 0] + 1) * W / 2 - x0) * 2 / n - 1, ((g[..., 1] + 1) * H / 2 - y0) * 2 / n - 1], -1)
            ways.append(torch.cat([g, d[..., None]], -1))
        return torch.stack(seen), torch.stack(target), torch.stack(sure), torch.stack(ways), torch.stack([f[cut] for f in far]), told(c)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--size", default="middle", choices=SIZES)
    ap.add_argument("--minutes", type=float, default=60)
    ap.add_argument("--batch", type=int, default=2)
    ap.add_argument("--crop", type=int, default=256)
    ap.add_argument("--steps", type=int, default=4, help="pictures a ride it learns from, 4 or more")
    ap.add_argument("--before", type=int, default=60, help="pictures it rides before those, at most; mostly fewer")
    ap.add_argument("--rate", type=float, default=2e-4, help="how fast it learns")
    ap.add_argument("--slower", type=float, default=0.33, help="the last part of the time in which it learns ever slower")
    ap.add_argument("--steady", type=float, default=5, help="how much flicker counts")
    ap.add_argument("--spoil", type=float, default=0.25, help="how often its last picture is spoiled")
    ap.add_argument("--ghosts", type=float, default=0.25, help="how often its last picture has a trail below the riders")
    ap.add_argument("--pingpong", type=float, default=1, help="how much it counts that a picture ridden there and back is the same")
    ap.add_argument("--texture", type=float, default=3, help="how much the likeness of textures counts")
    ap.add_argument("--critic", type=float, default=0.15, help="how much it counts what the critic says; 0: none")
    ap.add_argument("--critic-from", type=int, default=2000)
    ap.add_argument("--workers", type=int, default=6, help="that read the clips")
    ap.add_argument("--name", default="look")
    ap.add_argument("--tag", default="photo")
    args = ap.parse_args()
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    torch.manual_seed(int(time.time()))
    net, eye, critic = Painter(SIZES[args.size]).to(dev), Eye().to(dev), Critic().to(dev)
    # What is quickest: 16 bits on an NVIDIA card; on this server's AMD 32.
    half = dev == "cuda" and not torch.version.hip
    lies = torch.channels_last if half else torch.contiguous_format
    net, critic = net.to(memory_format=lies), critic.to(memory_format=lies)
    slow = Painter(SIZES[args.size]).to(dev).requires_grad_(False)  # the mean of its last weights, which is what is used
    slow.load_state_dict(net.state_dict())
    opt = torch.optim.AdamW(net.parameters(), args.rate, betas=(0.8, 0.99), weight_decay=1e-4)
    opt_c = torch.optim.AdamW(critic.parameters(), args.rate, betas=(0.5, 0.99))
    path, n = DATA / f"{args.name}.pt", 0
    if path.exists():
        s = torch.load(path, map_location=dev)
        for k, m in dict(net=net, slow=slow, critic=critic, opt=opt, opt_c=opt_c).items():
            m.load_state_dict(s[k])
        n = s["n"]

    def save():
        torch.save(dict(net=net.state_dict(), slow=slow.state_dict(), critic=critic.state_dict(), opt=opt.state_dict(), opt_c=opt_c.state_dict(), n=n, size=args.size), str(path) + ".new")
        (DATA / f"{args.name}.pt.new").replace(path)

    data = Clips(args.crop, args.tag)
    # Each season as often as the others, though there are more clips of the summer.
    season = [c["sky"]["season"] for c in data.all]
    often = torch.utils.data.WeightedRandomSampler([1 / season.count(s) for s in season], len(data))
    load = torch.utils.data.DataLoader(data, args.batch, sampler=often, num_workers=args.workers, drop_last=True, persistent_workers=True, prefetch_factor=1)
    print(f"{len(data)} clips, {args.size}: {sum(p.numel() for p in net.parameters()) / 1e6:.2f}M weights, on {torch.cuda.get_device_name() if dev == 'cuda' else dev}, from step {n}", flush=True)
    start = said = kept = time.time()
    sums, m = {}, 0
    auto = lambda: torch.autocast(dev, torch.bfloat16, enabled=half)
    while time.time() - start < args.minutes * 60:
        for batch in load:
            seen, target, sure, ways, far, look = (t.to(dev, non_blocking=True) for t in batch)
            for g in opt.param_groups + opt_c.param_groups:
                g["lr"] = args.rate * max(0.05, min(1, (1 - (time.time() - start) / (args.minutes * 60)) / max(args.slower, 1e-6)))
            B, first = len(seen), int(torch.randint(len(RIDE), ()))
            before = int((args.before + 1) * torch.rand(()) ** 3) if n > 500 else 0
            ride = [(first + j) % len(RIDE) for j in range(before + args.steps)]
            # It starts with nothing, as a ride does. Never with the target: then it learns that its last picture is right.
            was, ok, memory = net.start(seen[:, 0])
            on = lambda out, memory, at: net.onward(out, memory.float(), far[:, RIDE[at]], ways[:, at, ..., :2], ways[:, at, ..., 2])
            def raw(k):
                x = net.given(seen[:, k], was, ok, memory)
                with auto():
                    return net.raw(x.contiguous(memory_format=lies), look).float()
            with torch.no_grad():
                for at in ride[:before]:
                    out, memory, _ = net.paint(raw(RIDE[at]), seen[:, RIDE[at]], was, ok)
                    was, ok, memory = on(out, memory, at)
            if torch.rand(()) < args.spoil:
                was, memory = spoil(was) * ok, memory.flip(0).roll((7, 11), (2, 3)) * ok[:, :, ::2, ::2]
            ride, losses, outs = ride[before:], {}, []
            # A trail it does not make itself as quickly as on a long ride; nothing here says to keep it (steady counts from the next).
            if torch.rand(()) < args.ghosts:
                was = ghosts(was, ok, (seen[:, RIDE[ride[0]], 7:8] > 0.5).float())
            # A picture ridden there and back is to be the same both times: what rides along with the way it went is a trail.
            first_at = {}
            near, known = (t.unflatten(0, (B, -1)) for t in beside(*(t.flatten(0, 1) for t in (target, sure, seen, far))))
            # The teacher's own picture is sharp, what is moved along a little less: the eye looks at that one and
            # one other, the critic at that one alone.
            own = [j for j, at in enumerate(ride) if RIDE[at] == data.all[0]["taught"]]
            best = own[int(torch.randint(len(own), ()))]
            looks = {best, int(torch.randint(len(ride), ()))}
            for j, at in enumerate(ride):
                k = RIDE[at]
                if j:
                    was, ok, memory = on(outs[-1], memory, ride[j - 1])
                added = raw(k)
                out, memory, _ = net.paint(added, seen[:, k], was, ok)
                # Far beyond black and white no lesson reaches it any more, and its last picture drives it further each time.
                losses["wild"] = losses.get("wild", 0) + F.relu(added[:, :16].abs() - WILD).mean()
                outs.append(out)
                if k in first_at:
                    losses["pingpong"] = losses.get("pingpong", 0) + (out - outs[first_at[k]]).abs().mean()
                first_at.setdefault(k, j)
                t, s = target[:, k], sure[:, k]
                # Where the teacher's picture says nothing of this one, what it made counts as right as long as it is about as it
                # is beside there: with no lesson at all, noise and bars grow there, that live on in its last picture.
                free = torch.where(far[:, k, None] > 0, *ABOUT)
                about = torch.where(known[:, k] > 0, torch.maximum(torch.minimum(out.detach(), near[:, k] + free), near[:, k] - free), out.detach())
                goal = t * s + about * (1 - s)
                losses["pixel"] = losses.get("pixel", 0) + ((out - goal).pow(2) + 1e-6).sqrt().mean()
                if j in looks:
                    with auto():
                        far_off, texture, ours, theirs = eye(out, goal, 1 + TREES_MORE * seen[:, k, 6:7] + RIDERS_MORE * seen[:, k, 7:8])
                    losses["eye"] = losses.get("eye", 0) + far_off * len(ride) / len(looks)
                    losses["texture"] = losses.get("texture", 0) + texture * len(ride) / len(looks)
                    if j == best:
                        judged = ours, theirs, seen[:, k, :11]
                if j:
                    # What moving a sharp picture along alone does to it is no flicker.
                    fine = (out - F.avg_pool2d(F.pad(out, (1, 1, 1, 1), mode="replicate"), 3, 1)).abs().detach()
                    losses["steady"] = losses.get("steady", 0) + (F.relu((out - was).abs() - FINE * fine) * ok).mean()
            total = (losses["pixel"] * 1.0 + losses["eye"] * 0.6 + losses["texture"] * args.texture + losses.get("steady", 0) * args.steady + losses["wild"] * 0.5
                     + losses.get("pingpong", 0) * args.pingpong) / len(ride)
            use = args.critic > 0 and n >= args.critic_from
            if use:
                critic.requires_grad_(False)
                with auto():
                    losses["fool"] = -sum(d.mean() for d in critic(judged[0], judged[2])) / 4
                total = total + args.critic * losses["fool"]
            opt.zero_grad(set_to_none=True)
            total.backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            opt.step()
            if use:
                critic.requires_grad_(True)
                with auto():
                    a, b = critic(judged[1], judged[2]), critic([f.detach() for f in judged[0]], judged[2])
                bad = sum(F.relu(1 - x).mean() + F.relu(1 + y).mean() for x, y in zip(a, b)) / 4
                opt_c.zero_grad(set_to_none=True)
                bad.backward()
                opt_c.step()
                losses["critic"] = bad
            with torch.no_grad():
                f = min(0.999, (n + 1) / (n + 100))
                for a, b in zip(slow.parameters(), net.parameters()):
                    a.lerp_(b, 1 - f)
            n, m = n + 1, m + 1
            for k, v in losses.items():
                sums[k] = sums.get(k, 0) + float(v) / (len(ride) if k in ("pixel", "eye", "texture", "steady", "wild", "pingpong") else 1)
            now = time.time()
            if now - said > 60:
                print(f"step {n}, {(now - start) / 60:.0f} min, {(now - said) / m:.2f} s a step: " + ", ".join(f"{k} {v / m:.4f}" for k, v in sums.items()), flush=True)
                sums, m, said = {}, 0, now
            if now - kept > 300:
                save()
                kept = now
            if now - start > args.minutes * 60:
                break
    save()
    print(f"done: step {n}", flush=True)


if __name__ == "__main__":
    main()
