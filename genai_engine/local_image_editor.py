"""Local-only optimized CAD visualization service; run in a separate CUDA venv."""
import base64
import io
import os
import time
import secrets
import threading
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from PIL import Image, ImageOps, ImageChops, ImageStat
import torch

app = FastAPI()
lock = threading.Lock()
pipe = None

class EditRequest(BaseModel):
    image_base64: str
    component: str = ""
    actions: list
    materials: list = []

def get_pipe():
    global pipe
    if pipe is None:
        if not torch.cuda.is_available():
            raise RuntimeError("CUDA unavailable. Install CUDA-enabled PyTorch in the image editor environment.")
        from diffusers import Flux2KleinPipeline
        model = Flux2KleinPipeline.from_pretrained(
            "black-forest-labs/FLUX.2-klein-4B", torch_dtype=torch.bfloat16)
        model.enable_model_cpu_offload()
        pipe = model
    return pipe

@app.get("/health")
def health():
    return {"cuda": torch.cuda.is_available(), "loaded": pipe is not None}

@app.post("/edit")
def edit(req: EditRequest):
    if not req.actions:
        raise HTTPException(422, "No optimization recommendations supplied")
    try:
        with lock:
            source = ImageOps.exif_transpose(Image.open(io.BytesIO(base64.b64decode(req.image_base64)))).convert("RGB")
            limit = int(os.getenv('CAD_EDIT_SIZE', '640'))
            source.thumbnail((limit, limit))
            w, h = [max(64, round(v / 16) * 16) for v in source.size]
            source = source.resize((w, h), Image.Resampling.LANCZOS)
            specs = []
            for action in req.actions:
                if isinstance(action, dict):
                    specs.append(str(action.get("target_component_or_gap", "")) + ": " +
                                 str(action.get("recommended_specification") or action))
                else:
                    specs.append(str(action))
            prompt = ("Create a revised technical CAD drawing of " + req.component +
                      ". Physically redraw the affected parts in every applicable view. "
                      "Show the new ribs, sections, joints or fasteners where specified. "
                      "Keep the reference drawing layout, projection, line style and unaffected geometry. "
                      "Output only the revised drawing, not a report or instruction list. "
                      "Update affected dimension labels where specified. Changes: " + "; ".join(specs))
            model = get_pipe()
            if len(model.tokenizer.encode(prompt)) > 512:
                raise ValueError("Optimization instructions exceed model context; shorten geometric specifications.")
            started = time.perf_counter()
            with torch.inference_mode():
                image = model(image=source, prompt=prompt, width=w, height=h,
                              guidance_scale=1.0, num_inference_steps=4,
                              max_sequence_length=512,
                              generator=torch.Generator("cuda").manual_seed(secrets.randbits(32))).images[0].convert("RGB")
            comparison = source.resize(image.size)
            delta = sum(ImageStat.Stat(ImageChops.difference(comparison, image)).mean) / 3
            print(f"CAD generation: {time.perf_counter()-started:.1f}s; mean pixel difference {delta:.2f}", flush=True)
            if delta < 1.0:
                raise ValueError("Generated drawing is nearly identical to the reference; regenerate to try another seed.")
            out = io.BytesIO()
            image.save(out, format="PNG")
            return {"image_base64": base64.b64encode(out.getvalue()).decode("ascii"), "provider": "local-flux2-klein"}
    except Exception as exc:
        raise HTTPException(500, str(exc)) from exc

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=5001)
