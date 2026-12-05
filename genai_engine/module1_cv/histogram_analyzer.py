"""
Module 1: Histogram Analysis & Contrast Metrics
BeforeYouBuild AI - Engineering Blueprint Preprocessor

Calculates:
1. 256-bin grayscale & RGB channel intensity histograms.
2. Dynamic range, entropy, and contrast enhancement ratios.
3. Quantifies visibility improvement before and after CLAHE.
"""

import os
import json
import numpy as np

try:
    import cv2
except ImportError:
    cv2 = None


def compute_histogram_metrics(image_path: str) -> dict:
    if cv2 is None:
        raise ImportError("OpenCV required. pip install opencv-python numpy")

    img = cv2.imread(image_path)
    if img is None:
        raise FileNotFoundError(f"Could not load image at {image_path}")

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    # 1. Compute raw histogram (256 bins)
    hist_raw, _ = np.histogram(gray, bins=256, range=(0, 256))
    hist_raw = hist_raw.tolist()

    # 2. Compute CLAHE enhanced image
    clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
    enhanced = clahe.apply(gray)
    hist_enhanced, _ = np.histogram(enhanced, bins=256, range=(0, 256))
    hist_enhanced = hist_enhanced.tolist()

    # 3. Dynamic contrast metrics
    min_raw, max_raw = int(np.min(gray)), int(np.max(gray))
    min_enh, max_enh = int(np.min(enhanced)), int(np.max(enhanced))
    dynamic_range_raw = max_raw - min_raw
    dynamic_range_enh = max_enh - min_enh

    # 4. Image Shannon entropy (measure of information density)
    prob_raw = np.array(hist_raw) / float(gray.size)
    prob_raw = prob_raw[prob_raw > 0]
    entropy_raw = -float(np.sum(prob_raw * np.log2(prob_raw)))

    prob_enh = np.array(hist_enhanced) / float(enhanced.size)
    prob_enh = prob_enh[prob_enh > 0]
    entropy_enh = -float(np.sum(prob_enh * np.log2(prob_enh)))

    return {
        "dynamic_range_raw": dynamic_range_raw,
        "dynamic_range_enhanced": dynamic_range_enh,
        "contrast_gain_ratio": float(dynamic_range_enh / max(1, dynamic_range_raw)),
        "entropy_raw_bits": round(entropy_raw, 3),
        "entropy_enhanced_bits": round(entropy_enh, 3),
        "raw_histogram_256": hist_raw,
        "enhanced_histogram_256": hist_enhanced
    }


if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1:
        res = compute_histogram_metrics(sys.argv[1])
        print(json.dumps({k: v for k, v in res.items() if not k.endswith("_256")}, indent=2))
    else:
        print("Usage: python histogram_analyzer.py <path_to_image>")
