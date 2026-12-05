"""
Module 1: Basics of Image Processing (OpenCV)
BeforeYouBuild AI - Engineering Blueprint Preprocessor

Concepts Covered:
1. Images as data: Pixels, Grayscale, BGR, HSV color spaces.
2. OpenCV reading, processing, and writing.
3. Smoothing & Noise removal: Gaussian Blur, Bilateral Filter (edge-preserving).
4. Edge Detection: Canny Edge Detector with hysteresis thresholding.
5. Histogram Analysis & Contrast Enhancement: CLAHE (Contrast Limited Adaptive Histogram Equalization).
"""

import os
import sys
import numpy as np

try:
    import cv2
except ImportError:
    cv2 = None


def check_opencv_available():
    if cv2 is None:
        raise ImportError(
            "OpenCV is not installed. Please install it using: pip install opencv-python numpy"
        )


def load_image(image_path: str):
    """Reads image from disk using OpenCV."""
    check_opencv_available()
    if not os.path.exists(image_path):
        raise FileNotFoundError(f"Image not found at path: {image_path}")
    image = cv2.imread(image_path)
    if image is None:
        raise ValueError(f"Failed to decode image from: {image_path}")
    return image


def convert_color_spaces(image: np.ndarray) -> dict:
    """
    Converts input BGR image into:
    - Grayscale (single channel intensity)
    - HSV (Hue, Saturation, Value - useful for drawing line isolation)
    - RGB (for matplotlib / web display)
    """
    check_opencv_available()
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
    return {"gray": gray, "hsv": hsv, "rgb": rgb}


def apply_clahe_enhancement(gray_image: np.ndarray, clip_limit: float = 2.5, tile_grid_size=(8, 8)) -> np.ndarray:
    """
    Applies CLAHE (Contrast Limited Adaptive Histogram Equalization).
    Unlike global histogram equalization, CLAHE operates in small contextual regions (tiles),
    preventing over-amplification of noise in homogeneous blueprint paper backgrounds while
    sharply boosting faded CAD lines and dimension annotations.
    """
    check_opencv_available()
    clahe = cv2.createCLAHE(clipLimit=clip_limit, tileGridSize=tile_grid_size)
    enhanced = clahe.apply(gray_image)
    return enhanced


def apply_bilateral_smoothing(gray_image: np.ndarray, d: int = 7, sigma_color: float = 50.0, sigma_space: float = 50.0) -> np.ndarray:
    """
    Bilateral filter: Smooths flat paper grain / noise while preserving sharp structural edges.
    Combines spatial Gaussian kernel with range Gaussian kernel based on pixel intensity differences.
    """
    check_opencv_available()
    smoothed = cv2.bilateralFilter(gray_image, d=d, sigmaColor=sigma_color, sigmaSpace=sigma_space)
    return smoothed


def apply_canny_edges(gray_or_smoothed: np.ndarray, low_thresh: int = 50, high_thresh: int = 150) -> np.ndarray:
    """
    Canny Edge Detection:
    1. Gradient magnitude and direction via Sobel operators.
    2. Non-maximum suppression along gradient normals.
    3. Double thresholding (low_thresh, high_thresh) & edge tracking by hysteresis.
    """
    check_opencv_available()
    edges = cv2.Canny(gray_or_smoothed, threshold1=low_thresh, threshold2=high_thresh)
    return edges


def process_blueprint(image_path: str, output_dir: str = None) -> dict:
    """
    Executes the complete Module 1 Image Processing pipeline:
    1. Read original blueprint
    2. Convert color spaces (Gray, HSV)
    3. Apply Bilateral Noise Filter
    4. Apply CLAHE Contrast Equalization
    5. Compute Canny Edge Map
    6. Saves outputs if output_dir is provided.
    """
    check_opencv_available()
    image = load_image(image_path)
    h, w = image.shape[:2]

    color_spaces = convert_color_spaces(image)
    gray = color_spaces["gray"]

    smoothed = apply_bilateral_smoothing(gray)
    enhanced = apply_clahe_enhancement(smoothed)
    edges = apply_canny_edges(enhanced)

    results = {
        "width": w,
        "height": h,
        "channels": image.shape[2] if len(image.shape) > 2 else 1,
        "mean_intensity_raw": float(np.mean(gray)),
        "std_intensity_raw": float(np.std(gray)),
        "mean_intensity_enhanced": float(np.mean(enhanced)),
        "std_intensity_enhanced": float(np.std(enhanced)),
        "edge_pixel_count": int(np.count_nonzero(edges)),
        "edge_density_percent": float((np.count_nonzero(edges) / (w * h)) * 100.0)
    }

    if output_dir:
        os.makedirs(output_dir, exist_ok=True)
        base = os.path.splitext(os.path.basename(image_path))[0]
        enhanced_path = os.path.join(output_dir, f"{base}_clahe.png")
        edges_path = os.path.join(output_dir, f"{base}_canny.png")
        gray_path = os.path.join(output_dir, f"{base}_gray.png")

        cv2.imwrite(enhanced_path, enhanced)
        cv2.imwrite(edges_path, edges)
        cv2.imwrite(gray_path, gray)

        results["enhanced_path"] = enhanced_path
        results["edges_path"] = edges_path
        results["gray_path"] = gray_path

    return results


if __name__ == "__main__":
    if len(sys.argv) > 1:
        img_in = sys.argv[1]
        out_dir = sys.argv[2] if len(sys.argv) > 2 else "./output_cv"
        res = process_blueprint(img_in, out_dir)
        print("[Module 1 OpenCV] Pipeline executed successfully:")
        for k, v in res.items():
            print(f"  {k}: {v}")
    else:
        print("Usage: python preprocessor.py <path_to_blueprint_image> [output_directory]")
