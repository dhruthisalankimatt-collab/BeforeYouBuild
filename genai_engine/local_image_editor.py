"""Local-only optimized CAD visualization service; run in a separate CUDA venv."""
import base64
import io
import json
import threading
import textwrap
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from PIL import Image, ImageOps, ImageDraw, ImageFont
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
            source.thumbnail((768, 768))
            w, h = [max(64, round(v / 16) * 16) for v in source.size]
            source = source.resize((w, h), Image.Resampling.LANCZOS)
            specs = []
            for i, action in enumerate(req.actions, 1):
                if isinstance(action, dict):
                    detail = "; ".join(f"{k.replace('_', ' ')}: {v}" for k, v in action.items())
                else:
                    detail = str(action)
                specs.append(f"{i}. {detail}")
            prompt = ("Redraw this engineering CAD design as a revised design. Preserve the reference projection, "
                      "background, drawing style and unaffected parts. Visibly implement all geometric changes below. "
                      "Do not merely restyle. Do not invent dimensions or labels. "
                      + "\n".join(specs))
            model = get_pipe()
            # Reject overlong conditioning rather than silently dropping recommendations.
            tokenizer = model.tokenizer
            if len(tokenizer.encode(prompt)) > 512:
                # Keep every action in the exact schedule; use its geometric specification for conditioning.
                prompt = ("Revise the reference CAD geometry, preserving style and perspective. Apply: " +
                          "; ".join(str(a.get("target_component_or_gap", "")) + ": " +
                          str(a.get("recommended_specification", a)) if isinstance(a, dict) else str(a) for a in req.actions))
            if len(tokenizer.encode(prompt)) > 512:
                raise ValueError("Geometric recommendations exceed the model text budget; shorten specifications without removing changes.")
            with torch.inference_mode():
                image = model(image=source, prompt=prompt, width=w, height=h,
                              guidance_scale=1.0, num_inference_steps=4,
                              max_sequence_length=512,
                              generator=torch.Generator("cuda").manual_seed(42)).images[0].convert("RGB")
            # Render exact source specifications separately, never trust generated lettering.
            font = ImageFont.truetype("arial.ttf", 20) if __import__("os").name == "nt" else ImageFont.load_default(size=20)
            lines = ["PROPOSED OPTIMIZATIONS — geometry not verified", req.component,
                     "Conceptual visualization; not to scale. Specifications are proposed, not measured."]
            for item in specs + ["Material specifications:"] + [json.dumps(x, ensure_ascii=False) for x in req.materials]:
                lines.extend(textwrap.wrap(item, width=95) or [""])
                lines.append("")
            canvas = Image.new("RGB", (max(1200, w), h + 50 + 28 * len(lines)), "white")
            canvas.paste(image, ((canvas.width-w)//2, 0))
            draw = ImageDraw.Draw(canvas)
            for i, line in enumerate(lines):
                draw.text((24, h+20+i*28), line, fill="black", font=font)
            out = io.BytesIO()
            canvas.save(out, format="PNG")
            return {"image_base64": base64.b64encode(out.getvalue()).decode("ascii"), "provider": "local-flux2-klein"}
    except Exception as exc:
        raise HTTPException(500, str(exc)) from exc

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=5001)
