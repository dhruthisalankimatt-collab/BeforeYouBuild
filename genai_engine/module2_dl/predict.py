"""
Module 2: Deep Learning Foundations - Inference & Sliding-Window Classifier
BeforeYouBuild AI - SDNET2018 6-Class Structural Component & Fault Classifier

Runs real PyTorch inference on individual patches or sliding-window blueprint/photo
scans across the 6 SDNET2018 classes, computing explicit fault probability.
"""

import os
import json
import numpy as np
from PIL import Image

try:
    import torch
    import torch.nn.functional as F
    from .model import StructuralCNNClassifier
    from .dataset import get_data_transforms
except ImportError:
    torch = None

CLASSES = [
    "Deck (Normal)",
    "Deck (Cracked Fault)",
    "Wall (Normal)",
    "Wall (Cracked Fault)",
    "Pavement (Normal)",
    "Pavement (Cracked Fault)"
]

CRACKED_INDICES = {1, 3, 5}

DEFAULT_WEIGHTS_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "weights", "structural_cnn_v1.pth")
)

_MODEL_INSTANCE = None
_LOADED_WEIGHTS_PATH = None


def get_loaded_model(weights_path=None):
    global _MODEL_INSTANCE, _LOADED_WEIGHTS_PATH
    if torch is None:
        return None

    path = weights_path or DEFAULT_WEIGHTS_PATH
    if _MODEL_INSTANCE is not None and _LOADED_WEIGHTS_PATH == path:
        return _MODEL_INSTANCE

    if os.path.exists(path):
        try:
            model = StructuralCNNClassifier(num_classes=len(CLASSES))
            model.load_state_dict(torch.load(path, map_location="cpu"))
            model.eval()
            _MODEL_INSTANCE = model
            _LOADED_WEIGHTS_PATH = path
            return model
        except Exception as e:
            print(f"[Warning] Failed to load CNN weights from {path}: {e}")
            return None
    return None


def predict_component(image_path_or_pil, weights_path=None):
    """
    Classifies a single 128x128 structural patch across the 6 SDNET2018 classes.
    Returns honest model status if weights or PyTorch are not available.
    """
    if torch is None:
        return {
            "model_trained": False,
            "error": "PyTorch not installed in Python environment",
            "predicted_class": None,
            "confidence": 0.0
        }

    model = get_loaded_model(weights_path)
    if model is None:
        return {
            "model_trained": False,
            "error": f"Model weights not found at {weights_path or DEFAULT_WEIGHTS_PATH}. Please train the model using notebook 02.",
            "predicted_class": None,
            "confidence": 0.0
        }

    transforms_dict = get_data_transforms()
    val_tf = transforms_dict["val"]

    if isinstance(image_path_or_pil, str):
        img = Image.open(image_path_or_pil).convert("RGB")
    else:
        img = image_path_or_pil.convert("RGB")

    tensor = val_tf(img).unsqueeze(0)

    with torch.no_grad():
        logits = model(tensor)
        probs = F.softmax(logits, dim=1).squeeze(0).numpy()

    best_idx = int(np.argmax(probs))
    best_class = CLASSES[best_idx]
    best_conf = float(probs[best_idx])
    fault_prob = float(sum(probs[i] for i in CRACKED_INDICES))

    prob_dict = {CLASSES[i]: round(float(probs[i]), 4) for i in range(len(CLASSES))}

    return {
        "model_trained": True,
        "predicted_class": best_class,
        "class_index": best_idx,
        "confidence": round(best_conf, 4),
        "fault_probability": round(fault_prob, 4),
        "is_fault_detected": fault_prob >= 0.50 or best_idx in CRACKED_INDICES,
        "probabilities": prob_dict
    }


def scan_blueprint_sliding_window(image_path_or_pil, tile_size=256, stride=192, weights_path=None):
    """
    Scans an uploaded structural image with overlapping sliding window tiles, runs batched
    PyTorch inference, and returns 6-class detections + overall fault probability.
    """
    if isinstance(image_path_or_pil, str):
        full_img = Image.open(image_path_or_pil).convert("RGB")
    else:
        full_img = image_path_or_pil.convert("RGB")

    w, h = full_img.size

    if torch is None or get_loaded_model(weights_path) is None:
        return {
            "model_trained": False,
            "detections": [],
            "fault_regions": [],
            "fault_probability": 0.0,
            "is_fault_detected": False,
            "image_dims": {"width": w, "height": h},
            "summary": "Model weights uninitialized - run training pipeline first"
        }

    model = get_loaded_model(weights_path)
    transforms_dict = get_data_transforms()
    val_tf = transforms_dict["val"]

    tiles, bboxes = [], []
    eff_tile_w = min(tile_size, w)
    eff_tile_h = min(tile_size, h)
    step_x = max(1, min(stride, eff_tile_w))
    step_y = max(1, min(stride, eff_tile_h))

    for y in range(0, max(1, h - eff_tile_h + 1), step_y):
        for x in range(0, max(1, w - eff_tile_w + 1), step_x):
            crop = full_img.crop((x, y, min(w, x + eff_tile_w), min(h, y + eff_tile_h)))
            tiles.append(val_tf(crop))
            bboxes.append({
                "x": round((x / w) * 100.0, 2),
                "y": round((y / h) * 100.0, 2),
                "width": round((min(eff_tile_w, w - x) / w) * 100.0, 2),
                "height": round((min(eff_tile_h, h - y) / h) * 100.0, 2)
            })

    if not tiles:
        tiles.append(val_tf(full_img))
        bboxes.append({"x": 0.0, "y": 0.0, "width": 100.0, "height": 100.0})

    batch_tensors = torch.stack(tiles)
    with torch.no_grad():
        logits = model(batch_tensors)
        probs = F.softmax(logits, dim=1).numpy()

    detections = []
    fault_regions = []
    class_counts = {c: 0 for c in CLASSES}
    fault_probs = []

    for i in range(len(bboxes)):
        p = probs[i]
        top_idx = int(np.argmax(p))
        conf = float(p[top_idx])
        tile_fault_prob = float(sum(p[idx] for idx in CRACKED_INDICES))
        fault_probs.append(tile_fault_prob)

        if conf >= 0.45:
            c_name = CLASSES[top_idx]
            class_counts[c_name] += 1
            det = {
                "class_index": top_idx,
                "class_name": c_name,
                "confidence": round(conf, 4),
                "fault_probability": round(tile_fault_prob, 4),
                "is_fault": top_idx in CRACKED_INDICES,
                "bbox": bboxes[i]
            }
            detections.append(det)
            if top_idx in CRACKED_INDICES or tile_fault_prob >= 0.55:
                fault_regions.append(det)

    max_fault_prob = float(max(fault_probs)) if fault_probs else 0.0
    mean_fault_prob = float(np.mean(fault_probs)) if fault_probs else 0.0

    return {
        "model_trained": True,
        "detections": detections,
        "fault_regions": fault_regions,
        "detected_count": len(detections),
        "fault_region_count": len(fault_regions),
        "fault_probability": round(max_fault_prob, 4),
        "mean_fault_probability": round(mean_fault_prob, 4),
        "is_fault_detected": len(fault_regions) > 0 or max_fault_prob >= 0.55,
        "class_summary": class_counts,
        "image_dims": {"width": w, "height": h}
    }


if __name__ == "__main__":
    import sys
    img_path = sys.argv[1] if len(sys.argv) > 1 else None
    if img_path:
        res = predict_component(img_path)
        print(json.dumps(res, indent=2))
    else:
        print("Usage: python predict.py <path_to_patch_image>")
