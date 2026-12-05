"""
Module 3: VAE Anomaly Detector for Structural Geometry
BeforeYouBuild AI

Calculates per-pixel reconstruction loss:
AnomalyScore(x, y) = || Input(x, y) - Reconstructed(x, y) ||^2
Regions with high reconstruction error indicate structural deformation or unexpected stress cracks.
"""

import numpy as np

def calculate_anomaly_map(raw_patch, reconstructed_patch):
    """Computes difference map between original blueprint patch and VAE reconstruction."""
    diff = np.abs(raw_patch.astype(float) - reconstructed_patch.astype(float))
    diff_norm = (diff - np.min(diff)) / max(1e-5, (np.max(diff) - np.min(diff)))
    mean_anomaly_score = float(np.mean(diff_norm))
    return {
        "mean_anomaly_score": round(mean_anomaly_score, 4),
        "is_anomalous": mean_anomaly_score > 0.45,
        "max_defect_intensity": round(float(np.max(diff_norm)), 4)
    }
