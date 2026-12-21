"""The teacher: a large model paints the middle picture of each clip as a photo (docs/painter.md, "Teaching it").

  python painter/teach.py [--only N] [--tries 2] [--model PATH] [--tag photo]

FLUX.2 klein 4B (Apache 2.0), on an AMD GPU with HSA_OVERRIDE_GFX_VERSION, or any other, or without. It is
not told where things are or how many: what it is told of, it makes big and near. <name>-photo.png beside each
clip; one that is there is kept, so it goes on where it stopped."""
import argparse, gc, time

import numpy as np
import torch
import torch.nn.functional as F
from diffusers import Flux2KleinPipeline
from PIL import Image

from clips import GOOD, KINDS, LAND, LANDS, LINES, RIDER, ROAD, SKY, TREES, clips, like, read, soft

ASK = ("Turn image 1, a simple 3D model, into a real photograph taken from a bicycle. The outline of every object,{} the edges and the lines of the "
       "road and the perspective stay pixel for pixel where they are. Nothing is added, and open land stays open. Only the surfaces change: {}. True to life, as on an "
       "ordinary day. {} {}"
       "Muted natural colours, fine detail, sharp and in focus everywhere, no motion blur. Not a render, not a video game, not a drawing.")
SEASON = {"spring": "It is spring, with fresh light green leaves and grass", "summer": "It is summer, with full green leaves",
          "autumn": "It is autumn, with leaves turning yellow, orange and brown", "winter": "It is winter, with dull grass"}
TIME = {"morning": "early in the morning, the sun low and soft", "day": "in the early afternoon", "evening": "in the evening, the sun low and golden"}
WEATHER = {"clear": "The sky is clear and blue, without clouds, and the sun itself is not in the picture.", "clouds": "The sky is overcast with grey clouds; the light is soft, without shadows.",
           "fog": "There is fog: what is far away fades into pale grey, as in image 1.", "rain": "It has rained: the sky is an even light grey, the road is wet and shines a little, and no rain falls now."}
# Where no sky is in the picture, not a word of it: else it makes room for one, and moves the mountains down.
SKYLESS = {"clear": "The sun shines.", "clouds": "The light is soft and grey, without shadows.", "fog": WEATHER["fog"], "rain": "It has rained: the road is wet and shines a little, and no rain falls now."}
# With a second picture, `shadows`. Told in words alone it leaves out three times as many on the road.
SHADE = "Image 2 is a map of the shadows on the same picture: black is in shadow, white is in the sun. The photograph has its shadows exactly there, dark, and nowhere else. "
TROPICS = {"CO", "BR", "RW"}
HILLS = "the hills and mountains behind it real hills and mountains, as high and as wide as they are"
UNDER = {"gravel": "pale, real pale gravel and dust without asphalt", "dirt": "brown, a real dirt road of earth and stones", "unpaved": "brown, a real dirt road of earth and stones"}


def light(c, sky=True):
    """The season, the hour and the weather of a clip, in words; sky: whether it is in the picture."""
    s = c["sky"]
    under = s["weather"] in ("clouds", "fog", "rain")  # no low sun under a grey sky
    return f"{'It is always green there' if c.get('land') in TROPICS else SEASON[s['season']]}{'' if under else ', ' + TIME[s['time']]}. {(WEATHER if sky else SKYLESS)[s['weather']]}"


# What grows or lies on each kind of land (clips.py's LANDS), in spring and summer, and in autumn and winter.
GROWS = {
    "grass": ("a rough verge of tufted grass with weeds and a few small wild flowers", "a rough verge of tufted grass with dry stalks and some fallen leaves"),
    "meadow": ("a pasture of short thick grass", "a pasture of short thin grass"),
    "forest": ("a forest floor of moss, low grass and old brown leaves", "a forest floor covered with fallen brown leaves"),
    "heath": ("heather and wisps of dry grass", "brown heather and wisps of dry grass"),
    "sand": ("loose sand", "loose sand"), "rock": ("bare rock and loose stones", "bare rock and loose stones"),
    "town": ("a plain mown lawn", "a plain short lawn"), "park": ("a mown lawn with a few daisies", "a short lawn with some fallen leaves"),
    "cemetery": ("a mown lawn", "a short lawn"), "pitch": ("a sports field of short even grass", "a sports field of short worn grass"),
    "snow": ("snow, nothing but snow", "snow, nothing but snow"), "wet": ("marsh grass and low rushes", "pale marsh grass and low rushes"),
    "orchard": ("long orchard grass with buttercups", "orchard grass with fallen leaves"), "paved": ("concrete paving", "concrete paving"),
    "scrub": ("rough dry grass with herbs and stones", "rough dry grass with bare herbs and stones"), "vineyard": ("stony earth with low weeds", "stony bare earth"),
    "water": ("water with small ripples", "water with small ripples"), "sea": ("sea with small waves", "sea with small waves"),
}
DRY = "dry grass and bare earth"
FIELD = {"yellow": ("a field of ripe grain", "a field of stubble"), "brown": ("a field of ploughed earth", "a field of ploughed earth"), "green": ("a field of low young crops", "a field of low winter crops")}


def hue(R, G, B):
    """The colour of a piece of land, in words, and the plain name of it."""
    low, high = min(R, G, B), max(R, G, B)
    name = "grey" if high - low < 0.1 * high else "blue" if B > 1.1 * R and B > G else "green" if G > 1.04 * R else "yellow" if G > 0.86 * R and high > 165 else "brown"
    return ("pale " if high > 190 and name != "yellow" else "dark " if high < 110 else "") + name, name


def surfaces(a, far, c):
    """What becomes what. Only what is there: told of red asphalt or water, it paints them where there are none. And not
    the riders: told of cyclists it adds some, told nothing it paints those there are."""
    # The colours as at noon: engine/sky.js's light taken off, and the shade.
    grey = {"clear": 0, "clouds": 0.75, "fog": 0.92, "rain": 0.9}[c["sky"]["weather"]] * 0.7
    tint = np.array({"morning": (1.02, 0.99, 0.93), "day": (1, 1, 1), "evening": (1.06, 0.95, 0.82)}[c["sky"]["time"]]) * (1 - grey) + grey
    rgb = a[..., :3] / tint / (a[..., 7:8] / 255).clip(0.3)
    kind, (R, G, B) = a[..., 3], np.moveaxis(rgb, -1, 0)
    road, land, flat, season = kind == ROAD, kind == LAND, a[..., 4] > 150, c["sky"]["season"]
    has = lambda what, share=0.004: what.mean() > share
    H, W = kind.shape
    foot = np.zeros_like(road)  # at the bottom, in the middle
    foot[int(H * 0.85):, int(W * 0.42): int(W * 0.58)] = road[int(H * 0.85):, int(W * 0.42): int(W * 0.58)]
    stones, red = c.get("under") == "paving_stones", R > 1.5 * G
    ours = foot.any() and (red & foot).sum() > 0.5 * foot.sum() and not stones
    out = ["the road we are on, flat " + (("brown, real old red-brown brick clinkers" if c["land"] == "NL" else "grey, real old grey cobblestones") if stones
                                           else UNDER.get(c.get("under")) or ("red, real red asphalt" if ours else "grey, real dark grey asphalt, smooth and whole"))]
    # The low stone wall along a mountain road, not a steel rail or concrete: untold it becomes asphalt, or white concrete.
    if has(road & (a[..., 4] < 90) & (far < 60) & (R > 1.07 * B) & (B > 0.75 * R) & (G <= 1.01 * R) & (G > 0.88 * R), 0.015):
        out.append("the low grey wall along the edge of the road a real low wall of grey stone")
    if not ours and has(road & red & (R >= 150)) and c["land"] in ("NL", "BE", "DE"):
        out.append("the flat red path beside it real red asphalt")
    if (ours or stones and c["land"] == "NL") and has(road & (R < 1.2 * G)):
        out.append("the flat grey road beside it real grey asphalt")
    # The land: the three kinds there is most of, told by their colour. Two of one colour it cannot tell apart.
    late, told = season in ("autumn", "winter") and c["land"] not in TROPICS, set()
    of = [(int((land & (a[..., 8] == i) & (flat | (far > 100))).sum()), name, land & (a[..., 8] == i)) for i, name in enumerate(LANDS) if name]
    water = ("water", "sea")
    for n, name, here in sorted(of, reverse=True, key=lambda x: (x[1] in water and x[0] > 0.006 * H * W, x[0])):
        # Told of a little, it paints all of it so; but not of water, which untold becomes a field.
        if n < (0.05 if told and name not in water else 0.006) * H * W or len(told) == 3:
            continue
        said, plain = hue(*np.median(rgb[here], 0))
        if plain in told and name not in (*water, "snow") or name in water and plain != "blue":  # green water: it floods the grass
            continue
        told.add(plain)
        if name == "rock" and said == "pale grey":
            said = "pale"
        dry = plain in ("yellow", "brown") and name in ("grass", "meadow", "town", "park", "orchard", "cemetery")
        grows = (FIELD.get(plain, FIELD["green"]) if name == "farm" else (DRY, DRY) if dry else GROWS[name])[late]
        out.append(f"the flat {said} {'water' if name in ('water', 'sea') else 'ground'} {'a real ' + grows[2:] if grows.startswith('a ') else 'real ' + grows}")
    steep, wall = land & (a[..., 4] <= 150) & (a[..., 4] >= 60), land & (a[..., 4] < 60)
    rock, high = a[..., 8] == LANDS.index("rock"), land & (a[..., 8] > 0) & ((a[..., 4] <= 200) | (far > 250))
    if has(steep & rock & (far < 150), 0.05):
        out.append("the steep grey slopes real bare rock")
    if has(high & ~rock & (G > 1.04 * R), 0.06):
        out.append("the green slopes and hills real green grassy slopes, as green as they are")
    # Land that slopes: level land or a river comes as high in a picture that looks down, and told of hills it puts them behind it.
    if has((land & (a[..., 8] > 0) & (a[..., 4] < 250) & (far > 250))[: int(H * 0.3)], 0.05) and c["sky"]["weather"] != "fog":
        out.append(HILLS)
    bush = kind == TREES + KINDS.index("bush")
    trees = (kind >= TREES) & (kind < RIDER) & ~bush
    if has(trees, 0.012):  # told of some far off, it adds big ones
        pines = np.isin(kind, [TREES + KINDS.index("pine"), TREES + KINDS.index("fir")]).sum() > 0.4 * trees.sum()
        bare = season == "winter" and not pines and ((G > 1.05 * R) & (G > 1.05 * B))[trees].mean() < 0.3  # through a bare crown is the sky
        out.append("the simple trees real " + ("pine " if pines else "bare, leafless " if bare else "") + "trees of the same size in the same place"
                   + ("" if pines or bare else ", with irregular natural crowns of many small leaves and gaps between them"))
    if has(bush, 0.01):
        out.append("the round bushes real wild bushes" + (", bare and twiggy" if late and season == "winter" else ""))
    if has(wall, 0.01):  # one kind for all: it makes them alike whatever it is told; `coloured` gives them their colours
        out.append("every wall real brick" if (wall & red).sum() > 0.3 * wall.sum() else "every wall real smooth plaster or concrete")
    return ", ".join(out)


def asks(a, far, c):
    """All it is told of a clip."""
    sky = (a[..., 3] == SKY).mean() > 0.02
    return ASK.format(" the skyline, the horizon," if sky else "", surfaces(a, far, c), light(c, sky), SHADE if c["sky"]["weather"] == "clear" else "")


def shadows(a, size):
    """Where our sun leaves the ground in the shade: black there, white elsewhere."""
    return Image.fromarray(np.where((a[..., 7] < 200) & np.isin(a[..., 3], (ROAD, LAND, LINES)), 0, 255).astype(np.uint8)).convert("RGB").resize(size)


def coloured(pic, a):
    """The teacher's picture with our colours on its buildings, its cyclists and the lines on the road, which it gives others:
    theirs are the bricks, the folds and the light."""
    ours, its = (torch.from_numpy(np.array(x)).permute(2, 0, 1)[None].float() + 8 for x in (a[..., :3], pic.convert("RGB")))
    for what, n in (((a[..., 3] == LAND) & (a[..., 8] == 0), 5), (a[..., 3] == RIDER, 2), (a[..., 3] == LINES, 2)):
        here = torch.from_numpy(what).float()[None, None]
        more = (soft(ours * here, n) / soft(its * here, n).clamp(min=1e-3)).clamp(0.3, 3) ** 0.85
        its = its * (1 + (more - 1) * soft(here, 1) * here)
    return Image.fromarray((its - 8).clamp(0, 255)[0].permute(1, 2, 0).round().byte().numpy())


def amd():
    """What some AMD GPUs need, as this server's (gfx1103): no MIOpen, which tries every kernel it has for minutes at each
    new size of a convolution; and attention written out, for which PyTorch has no fast kernel there: six times as fast."""
    torch.backends.cudnn.enabled = False
    own = F.scaled_dot_product_attention

    def attention(query, key, value, attn_mask=None, dropout_p=0.0, is_causal=False, scale=None, **more):
        if attn_mask is not None or is_causal or query.dim() != 4:
            return own(query, key, value, attn_mask=attn_mask, dropout_p=dropout_p, is_causal=is_causal, scale=scale, **more)
        B, N, L, C = query.shape
        a, b, c = (t.reshape(B * N, -1, C).to(torch.float16) for t in (query, key, value))
        w = torch.softmax(torch.baddbmm(a.new_empty(1), a, b.transpose(1, 2), beta=0, alpha=scale or C ** -0.5), -1)
        return torch.bmm(w, c).view(B, N, L, C).to(query.dtype)

    F.scaled_dot_product_attention = attention


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", type=int)
    ap.add_argument("--tries", type=int, default=2, help="for a picture that went its own way")
    ap.add_argument("--model", default="black-forest-labs/FLUX.2-klein-4B")
    ap.add_argument("--wide", type=int, default=960, help="how wide it paints: bigger keeps to the outlines better")
    ap.add_argument("--tag", default="photo")
    args = ap.parse_args()
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    pipe = Flux2KleinPipeline.from_pretrained(args.model, torch_dtype=torch.bfloat16)
    if dev == "cuda" and torch.version.hip:
        amd()
    pipe.set_progress_bar_config(disable=True)
    torch.set_grad_enabled(False)
    todo = clips()
    # Mixed, so that a part of them is of every route too.
    todo = [todo[i] for i in np.random.default_rng(1).permutation(len(todo))][: args.only]

    def there(c):
        try:
            Image.open(f"{c['name']}-{args.tag}.png").verify()
            return True
        except OSError:
            return False

    todo = [c for c in todo if not there(c)]
    seen = lambda c: read(f"{c['name']}-{c['taught']}.bin.gz", c["W"], c["H"])[:2]
    words = [asks(*seen(c), c) for c in todo]
    # First what reads the words, then what paints: a card of 16 GB holds them one at a time. What it read is some MB each.
    pipe.text_encoder.to(dev)
    said = {a: pipe.encode_prompt(a, device=dev, max_sequence_length=448)[0].cpu() for a in sorted(set(words))}
    pipe.text_encoder = None
    gc.collect()
    torch.cuda.empty_cache()
    pipe.to(dev)
    print(f"{len(todo)} to paint, {len(said)} ways to ask", flush=True)
    for i, (c, ask) in enumerate(zip(todo, words)):
        t, best, ours = time.time(), (-1, None), seen(c)[0]
        tall = args.wide * c["H"] // c["W"]
        given = [Image.open(c["name"] + ".png").convert("RGB").resize((args.wide, tall), Image.LANCZOS)] + [shadows(ours, (args.wide, tall))] * (SHADE in ask)
        for seed in range(args.tries):
            pic = pipe(image=given, prompt_embeds=said[ask].to(dev), height=tall, width=args.wide, num_inference_steps=4,
                       guidance_scale=1.0, generator=torch.Generator().manual_seed(seed + 1)).images[0].resize((c["W"], c["H"]), Image.LANCZOS)
            best = max(best, (like(pic, ours, c["sky"]), pic), key=lambda b: b[0])
            if best[0] >= GOOD:
                break
        coloured(best[1], ours).save(f"{c['name']}-{args.tag}.png")
        print(f"{i + 1}/{len(todo)} {c['name'].split('/')[-1]} {time.time() - t:.1f} s, like ours {best[0]:.2f}, tries {seed + 1}", flush=True)
