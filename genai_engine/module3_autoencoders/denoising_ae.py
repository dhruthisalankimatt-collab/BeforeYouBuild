"""
Module 3: Introduction to Generative Models - Denoising Autoencoder
BeforeYouBuild AI - Blueprint Noise Cleaning

Syllabus Topics Covered:
1. Autoencoders: Encoder-Decoder architecture, latent bottleneck.
2. Denoising Autoencoders: Artificial noise injection (salt-and-pepper / Gaussian)
   and mapping corrupted inputs back to clean blueprint lines.
"""

try:
    import torch
    import torch.nn as nn
    import torch.nn.functional as F
except ImportError:
    torch = None
    nn = object


class ConvDenoisingAutoencoder(nn.Module if torch else object):
    def __init__(self, in_channels=1):
        super().__init__()
        # Encoder: 128x128 -> 64x64 -> 32x32 -> 16x16
        self.encoder = nn.Sequential(
            nn.Conv2d(in_channels, 32, kernel_size=3, stride=2, padding=1), # 64x64
            nn.BatchNorm2d(32),
            nn.ReLU(True),
            nn.Conv2d(32, 64, kernel_size=3, stride=2, padding=1),          # 32x32
            nn.BatchNorm2d(64),
            nn.ReLU(True),
            nn.Conv2d(64, 128, kernel_size=3, stride=2, padding=1),         # 16x16
            nn.BatchNorm2d(128),
            nn.ReLU(True)
        )

        # Decoder: 16x16 -> 32x32 -> 64x64 -> 128x128
        self.decoder = nn.Sequential(
            nn.ConvTranspose2d(128, 64, kernel_size=3, stride=2, padding=1, output_padding=1), # 32x32
            nn.BatchNorm2d(64),
            nn.ReLU(True),
            nn.ConvTranspose2d(64, 32, kernel_size=3, stride=2, padding=1, output_padding=1),  # 64x64
            nn.BatchNorm2d(32),
            nn.ReLU(True),
            nn.ConvTranspose2d(32, in_channels, kernel_size=3, stride=2, padding=1, output_padding=1), # 128x128
            nn.Sigmoid() # Pixel intensity normalized to [0, 1]
        )

    def forward(self, x):
        latent = self.encoder(x)
        reconstruction = self.decoder(latent)
        return reconstruction

    @staticmethod
    def add_noise(images, noise_factor=0.3):
        """Injects Gaussian noise for denoising training."""
        noisy = images + noise_factor * torch.randn_like(images)
        return torch.clamp(noisy, 0.0, 1.0)
