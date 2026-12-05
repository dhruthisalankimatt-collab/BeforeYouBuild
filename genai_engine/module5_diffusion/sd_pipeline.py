"""
Module 5: Local Optimized Blueprint & Diffusion Image Generator
BeforeYouBuild AI - Local Image Generation for Optimized Design

Generates a full-width, high-resolution, crisp CAD engineering blueprint PNG
with no numbered callout overlays (1, 2, 3) and no side column.
"""

import os
import json
import numpy as np
from PIL import Image, ImageDraw, ImageFont

try:
    import cv2
except ImportError:
    cv2 = None


def get_diffusion_pipeline_status():
    """Checks presence of diffusers, transformers, and torch for Stable Diffusion execution."""
    try:
        import torch
        import diffusers
        import transformers
        return {
            "available": True,
            "torch_version": torch.__version__,
            "cuda_available": torch.cuda.is_available(),
            "diffusers_version": diffusers.__version__,
            "status": "Diffusers pipeline ready"
        }
    except ImportError as e:
        return {
            "available": False,
            "error": str(e),
            "status": "Local CV/DL CAD Blueprint Generator active (install diffusers for SD)"
        }


def generate_structural_damage_diffusion_prompt(component_name: str, failure_modes: list) -> dict:
    """Constructs engineering-conditioned prompt for Latent Diffusion."""
    failure_desc = ", ".join(failure_modes) if failure_modes else "shear yielding and flexural fatigue cracks"
    prompt = (
        f"Forensic engineering photograph of {component_name}, {failure_desc}, "
        f"realistic concrete crack propagation, rust staining on steel flange, "
        f"macro technical inspection photo, daylight, 8k resolution, photorealistic"
    )
    negative_prompt = "cartoon, drawing, sketch, blur, text, watermark, CGI, artistic distortion, fake"
    return {"prompt": prompt, "negative_prompt": negative_prompt}


def _load_font(size: int):
    for font_name in ["arial.ttf", "DejaVuSans.ttf", "consola.ttf"]:
        try:
            return ImageFont.truetype(font_name, size)
        except Exception:
            continue
    return ImageFont.load_default()


def generate_optimized_blueprint_local(
    pil_img: Image.Image,
    component_name: str = "Engineering Structure",
    failure_regions: list = None,
    remediation_actions: list = None,
    projected_fos: str = "Optimized"
) -> dict:
    """
    Generates a full-width, high-resolution, detailed CAD engineering blueprint PNG locally.
    No numbered 1/2/3 markers and no side column.
    """
    remediation_actions = remediation_actions or []

    # Optional: Local Stable Diffusion path when explicitly enabled
    if os.environ.get("USE_LOCAL_SD") == "1":
        try:
            import torch
            from diffusers import AutoPipelineForImage2Image
            device = "cuda" if torch.cuda.is_available() else "cpu"
            dtype = torch.float16 if device == "cuda" else torch.float32
            pipe = AutoPipelineForImage2Image.from_pretrained(
                "stabilityai/sd-turbo", torch_dtype=dtype, variant="fp16" if device == "cuda" else None
            ).to(device)
            rem_summary = ", ".join(
                r.get("recommended_specification", "") for r in remediation_actions[:3] if r.get("recommended_specification")
            )
            prompt = (
                f"Clean technical CAD engineering blueprint of {component_name}, reinforced structure, "
                f"{rem_summary}, crisp white and cyan lines on dark navy blueprint grid, "
                f"orthographic engineering drawing, ultra sharp, high precision"
            )
            init_img = pil_img.convert("RGB").resize((768, 512))
            out_img = pipe(prompt=prompt, image=init_img, strength=0.45, num_inference_steps=4, guidance_scale=0.0).images[0]
            return {"image": out_img, "provider": "local-sd-turbo"}
        except Exception as sd_err:
            print(f"[Local SD] Fallback to high-res CV CAD Blueprint Synthesizer: {sd_err}")

    # Full-width High-Resolution CAD Blueprint (1800x1100)
    W, H = 1800, 1100
    canvas = Image.new("RGB", (W, H), (8, 19, 36))
    draw = ImageDraw.Draw(canvas)

    # Subtle CAD Grid
    for gx in range(24, W - 24, 48):
        draw.line([(gx, 24), (gx, H - 24)], fill=(15, 34, 62), width=1)
    for gy in range(24, H - 24, 48):
        draw.line([(24, gy), (W - 24, gy)], fill=(15, 34, 62), width=1)

    # Outer CAD Frame
    draw.rectangle([24, 24, W - 24, H - 24], outline=(56, 189, 248), width=3)
    draw.rectangle([32, 32, W - 32, H - 32], outline=(30, 58, 95), width=1)

    # Full-width blueprint drawing area
    pad_x, top_y, bottom_pad = 44, 96, 86
    avail_w = W - 2 * pad_x
    avail_h = H - top_y - bottom_pad

    src_w, src_h = pil_img.size
    scale = min(avail_w / max(1, src_w), avail_h / max(1, src_h))
    target_w = max(100, int(src_w * scale))
    target_h = max(100, int(src_h * scale))
    paste_x = pad_x + (avail_w - target_w) // 2
    paste_y = top_y + (avail_h - target_h) // 2

    if cv2 is not None:
        # Resize first with Lanczos/Cubic so fine lines & text stay razor-sharp
        resized_pil = pil_img.convert("RGB").resize((target_w, target_h), Image.Resampling.LANCZOS)
        rgb = np.array(resized_pil)
        gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)

        # Edge-preserving denoise + local contrast enhancement (CLAHE)
        denoised = cv2.bilateralFilter(gray, d=5, sigmaColor=35, sigmaSpace=35)
        clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
        enhanced = clahe.apply(denoised)

        # Unsharp mask for crisp technical detail
        gaussian = cv2.GaussianBlur(enhanced, (0, 0), 1.5)
        sharpened = cv2.addWeighted(enhanced, 1.55, gaussian, -0.55, 0)

        # Normalize intensity so bright lines pop as crisp cyan-white on deep navy blueprint
        # Invert if background is bright (white-paper CAD drawing)
        if np.median(sharpened) > 127:
            line_intensity = 255.0 - sharpened.astype(np.float32)
        else:
            line_intensity = sharpened.astype(np.float32)

        # Extract crisp Canny micro-edges to boost fine geometry & text clarity
        edges = cv2.Canny(sharpened, 45, 135).astype(np.float32)
        combined = np.clip(line_intensity * 0.88 + edges * 0.45, 0, 255) / 255.0

        # Smooth gamma curve to suppress background noise while keeping crisp CAD lines
        combined = np.power(combined, 1.25)

        # Color-map onto deep CAD navy (8, 19, 36) -> bright CAD cyan/white (190, 240, 255)
        bg = np.array([8.0, 19.0, 36.0], dtype=np.float32)
        fg = np.array([195.0, 242.0, 255.0], dtype=np.float32)
        cad_rgb = bg[None, None, :] + combined[:, :, None] * (fg - bg)[None, None, :]
        cad_pil = Image.fromarray(np.clip(cad_rgb, 0, 255).astype(np.uint8))
        canvas.paste(cad_pil, (paste_x, paste_y))
    else:
        resized_pil = pil_img.convert("RGB").resize((target_w, target_h), Image.Resampling.LANCZOS)
        canvas.paste(resized_pil, (paste_x, paste_y))

    # Clean, minimal top header bar
    font_title = _load_font(20)
    font_sub = _load_font(13)
    font_small = _load_font(12)

    draw.rectangle([44, 40, W - 44, 84], fill=(12, 26, 48), outline=(16, 185, 129), width=2)
    draw.text((60, 48), f"PROPOSED OPTIMIZED DESIGN — {component_name.upper()}", fill=(52, 211, 153), font=font_title)
    right_meta = f"Projected FoS: {projected_fos}  •  {len(remediation_actions)} Optimizations Applied"
    draw.text((W - 460, 53), right_meta, fill=(148, 163, 184), font=font_sub)

    # Clean, compact bottom title strip (no side column)
    draw.rectangle([44, H - 72, W - 44, H - 36], fill=(12, 26, 48), outline=(30, 58, 95), width=1)
    draw.text((60, H - 62), "BeforeYouBuild AI  •  OPTIMIZED CAD BLUEPRINT (REV-OPT-1)", fill=(226, 232, 240), font=font_small)
    draw.text((W - 350, H - 62), "Schematic of proposed changes, not to scale", fill=(148, 163, 184), font=font_small)

    return {"image": canvas, "provider": "local-cv-blueprint"}


if __name__ == "__main__":
    st = get_diffusion_pipeline_status()
    print("Local Pipeline Status:", json.dumps(st, indent=2))
