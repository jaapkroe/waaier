"""The model that makes the pictures: FLUX.2 klein 4B of Black Forest Labs (Apache 2.0), on this computer's GPU
(docs/generate.md). Model().make(words, width, height, seed, wrap); wrap: its left and right edges meet, for a picture
all the way round.
"""
import torch
from diffusers import Flux2KleinPipeline

REPO = "black-forest-labs/FLUX.2-klein-4B"


class Model:
    def __init__(self):
        self.pipe = Flux2KleinPipeline.from_pretrained(REPO, torch_dtype=torch.bfloat16)
        # Each part on the GPU only while it works: the model of the words and the painter together are more than 16 GB.
        self.pipe.enable_model_cpu_offload()
        self.pipe.set_progress_bar_config(disable=True)

    def make(self, words, width, height, seed, wrap=False):
        ask = dict(prompt=words, num_inference_steps=4, guidance_scale=1.0)
        if not wrap:
            return self.pipe(**ask, width=width, height=height, generator=torch.Generator().manual_seed(seed)).images[0]
        # Wrapped while it paints: it paints a strip of p tokens (of 16 × 16 px) more on either side, and after each
        # step those are made the other end's again, so that every step sees across the seam. The strips are cut off.
        W, H = width // 16, height // 16
        p = W // 8
        noise = torch.randn((1, self.pipe.transformer.config.in_channels, H, W), generator=torch.Generator().manual_seed(seed))
        noise = torch.cat([noise[..., -p:], noise, noise[..., :p]], -1).to(torch.bfloat16)

        def step(pipe, i, t, kw):
            # It holds them as one row of tokens, row after row of the picture.
            x = kw["latents"]
            y = x.view(1, H, W + 2 * p, -1)[:, :, p:p + W]
            return {"latents": torch.cat([y[:, :, -p:], y, y[:, :, :p]], 2).reshape(x.shape)}

        pic = self.pipe(**ask, width=(W + 2 * p) * 16, height=H * 16, latents=noise, callback_on_step_end=step,
                        callback_on_step_end_tensor_inputs=["latents"]).images[0]
        return pic.crop((p * 16, 0, (p + W) * 16, H * 16))
