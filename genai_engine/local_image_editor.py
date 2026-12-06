"""Local-only optimized CAD visualization service; run in a separate CUDA venv."""
import base64
import io
import os
import time
import secrets
import threading
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from PIL import Image, ImageOps, ImageChops, ImageStat, ImageDraw, ImageFont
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
            limit = int(os.getenv('CAD_EDIT_SIZE', '1024'))
            scale = limit / max(source.size)
            source = source.resize(tuple(max(64, round(v * scale)) for v in source.size), Image.Resampling.LANCZOS)
            w, h = [max(64, round(v / 16) * 16) for v in source.size]
            source = source.resize((w, h), Image.Resampling.LANCZOS)
            specs = []
            callouts = []
            for action in req.actions:
                if isinstance(action, dict):
                    specs.append(str(action.get("target_component_or_gap", "")) + ": " +
                                 str(action.get("recommended_specification") or action))
                    callouts.append((str(action.get("target_component_or_gap", "Component")), str(action.get("recommended_specification") or action)))
                else:
                    specs.append(str(action))
                    callouts.append(("Modification", str(action)))
            prompt = ("Create a revised technical CAD drawing of " + req.component +
                      ". Physically redraw the affected parts in every applicable view. "
                      "Show the new ribs, sections, joints or fasteners where specified. "
                      "Keep the reference drawing layout, projection, line style and unaffected geometry. "
                      "Output only the revised drawing, not a report or instruction list. "
                       "Replace obsolete dimensions with the exact new values, draw dimension arrows at the modified features, and show consistent geometry in side, front, top and detail views. Do not retain conflicting old labels. Changes: " + "; ".join(specs))
            model = get_pipe()
            # Use the full prompt, including the chat template overhead used by FLUX.
            # Increase the conditioning budget rather than dropping any remediation.
            messages = [{"role": "user", "content": prompt}]
            tokens = model.tokenizer.apply_chat_template(messages, tokenize=True, add_generation_prompt=True)
            token_count = len(tokens)
            sequence_length = max(512, ((token_count + 127) // 128) * 128 + 128)
            print(f"CAD prompt: {token_count} tokens; conditioning budget: {sequence_length}; {len(specs)} recommendations", flush=True)
            started = time.perf_counter()
            with torch.inference_mode():
                image = model(image=source, prompt=prompt, width=w, height=h,
                              guidance_scale=1.0, num_inference_steps=4,
                              max_sequence_length=sequence_length,
                              generator=torch.Generator("cuda").manual_seed(secrets.randbits(32))).images[0].convert("RGB")
            comparison = source.resize(image.size)
            delta = sum(ImageStat.Stat(ImageChops.difference(comparison, image)).mean) / 3
            print(f"CAD generation: {time.perf_counter()-started:.1f}s; mean pixel difference {delta:.2f}", flush=True)
            if delta < 1.0:
                raise ValueError("Generated drawing is nearly identical to the reference; regenerate to try another seed.")
            # Keep the drawing dominant; typeset exact proposed specifications in a compact side panel.
            # This is not a measurement of the generated geometry.
            image = image.resize((image.width * 2, image.height * 2), Image.Resampling.LANCZOS)
            font = ImageFont.truetype("arial.ttf" if os.name == "nt" else "DejaVuSans.ttf", 24)
            heading = ImageFont.truetype("arial.ttf" if os.name == "nt" else "DejaVuSans.ttf", 30)
            panel_width = 760
            def wrap(value):
                lines, line = [], ""
                for word in value.split():
                    candidate = (line + " " + word).strip()
                    if font.getlength(candidate) > panel_width - 48 and line:
                        lines.append(line)
                        line = word
                    else:
                        line = candidate
                return lines + ([line] if line else [])
            rows = []
            for i, (target, spec) in enumerate(callouts, 1):
                rows.extend(wrap(f"{i}. {target}: {spec}") + [""])
            height = max(image.height, 110 + len(rows) * 32)
            canvas = Image.new("RGB", (image.width + panel_width, height), "white")
            canvas.paste(image, (0, 0))
            draw = ImageDraw.Draw(canvas)
            x = image.width + 24
            draw.line((image.width, 0, image.width, height), fill="#183b63", width=3)
            draw.text((x, 20), "PROPOSED DIMENSIONS / MATERIALS", font=heading, fill="#183b63")
            draw.text((x, 62), "Conceptual drawing; geometry not verified", font=font, fill="#183b63")
            for i, line in enumerate(rows):
                draw.text((x, 104 + i * 32), line, font=font, fill="#183b63")
            out = io.BytesIO()
            canvas.save(out, format="PNG")
            return {"image_base64": base64.b64encode(out.getvalue()).decode("ascii"), "provider": "local-flux2-klein"}
    except Exception as exc:
        raise HTTPException(500, str(exc)) from exc

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=5001)
