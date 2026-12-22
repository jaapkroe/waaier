"""The model that makes the pictures: FLUX.2 klein 4B of Black Forest Labs (Apache 2.0), on this computer's GPU
(docs/generate.md). Model(all words).make(words, width, height, seed, wrap); wrap "round": its left and right edges
meet, for a picture all the way round; "tile": its top and bottom ones too, for a picture laid side by side.
"""
import gc

import torch
from diffusers import Flux2KleinPipeline

REPO = "black-forest-labs/FLUX.2-klein-4B"


class Model:
    def __init__(self, words):
        """Ready to paint each of words. The model of the words and the painter are each some 7.5 GB, together more
        than a GPU of 16 GB holds: first the one reads all the words, then the other paints, each alone on it."""
        reader = Flux2KleinPipeline.from_pretrained(REPO, torch_dtype=torch.bfloat16, transformer=None, vae=None).to("cuda")
        with torch.no_grad():
            self.read = {w: reader.encode_prompt(prompt=w, device="cuda")[0] for w in dict.fromkeys(words)}
        del reader
        gc.collect()
        torch.cuda.empty_cache()
        self.pipe = Flux2KleinPipeline.from_pretrained(REPO, torch_dtype=torch.bfloat16, text_encoder=None, tokenizer=None)
        self.pipe.to("cuda")
        # Back to a picture in tiles that overlap: a whole sky at once does not fit beside the painter.
        self.pipe.vae.enable_tiling()
        self.pipe.set_progress_bar_config(disable=True)

    def make(self, words, width, height, seed, wrap=False):
        ask = dict(prompt_embeds=self.read[words], num_inference_steps=4, guidance_scale=1.0)
        if not wrap:
            return self.pipe(**ask, width=width, height=height, generator=torch.Generator().manual_seed(seed)).images[0]
        # Wrapped while it paints: it paints a strip of p tokens (of 16 × 16 px) more on either side (for "tile" above
        # and below too), and after each step those are made the other end's again, so that every step sees across
        # the seam. The strips are cut off.
        W, H = width // 16, height // 16
        p, q = W // 8, (H // 8 if wrap == "tile" else 0)
        x = torch.randn((1, self.pipe.transformer.config.in_channels, H, W), generator=torch.Generator().manual_seed(seed))

        def pad(x, a, b):  # x: (…, H, W) → (…, H + 2b, W + 2a), the other end's on each side
            x = torch.cat([x[..., -a:], x, x[..., :a]], -1)
            return torch.cat([x[..., -b:, :], x, x[..., :b, :]], -2) if b else x

        def step(pipe, i, t, kw):
            # It holds them as one row of tokens, row after row of the picture.
            y = kw["latents"]
            g = y.view(1, H + 2 * q, W + 2 * p, -1).permute(0, 3, 1, 2)[..., q:q + H, p:p + W]
            return {"latents": pad(g, p, q).permute(0, 2, 3, 1).reshape(y.shape)}

        pic = self.pipe(**ask, width=(W + 2 * p) * 16, height=(H + 2 * q) * 16, latents=pad(x, p, q).to(torch.bfloat16),
                        callback_on_step_end=step, callback_on_step_end_tensor_inputs=["latents"]).images[0]
        return pic.crop((p * 16, q * 16, (p + W) * 16, (q + H) * 16))
