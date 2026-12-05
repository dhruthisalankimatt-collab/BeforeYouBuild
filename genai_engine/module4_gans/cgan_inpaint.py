"""
Module 4: Generative Adversarial Networks - Conditional Inpainting GAN (cGAN)
BeforeYouBuild AI - Structural Gap Inpainting & Remediation

Syllabus Topics Covered:
1. Conditional GAN (cGAN): Conditioning generation on contextual input (masked blueprint).
2. Image Inpainting: Filling missing structural elements (unbraced bays, missing bearings).
3. Objective: Adversarial Loss + L1 Reconstruction Loss:
   L_cGAN(G, D) = E[log D(x, y)] + E[log(1 - D(x, G(x)))] + lambda * E[||y - G(x)||_1]
"""

try:
    import torch
    import torch.nn as nn
except ImportError:
    torch = None
    nn = object


class UNetInpaintGenerator(nn.Module if torch else object):
    """U-Net Generator with skip connections to preserve crisp blueprint line coordinates."""
    def __init__(self, in_channels=2, out_channels=1): # 2 channels: Grayscale blueprint + Binary Mask
        super().__init__()
        # Encoder
        self.e1 = nn.Sequential(nn.Conv2d(in_channels, 64, 4, 2, 1), nn.LeakyReLU(0.2, True))   # 64x64
        self.e2 = nn.Sequential(nn.Conv2d(64, 128, 4, 2, 1), nn.BatchNorm2d(128), nn.LeakyReLU(0.2, True)) # 32x32
        self.e3 = nn.Sequential(nn.Conv2d(128, 256, 4, 2, 1), nn.BatchNorm2d(256), nn.LeakyReLU(0.2, True)) # 16x16
        self.e4 = nn.Sequential(nn.Conv2d(256, 512, 4, 2, 1), nn.BatchNorm2d(512), nn.LeakyReLU(0.2, True)) # 8x8

        # Decoder with skip connections
        self.d1 = nn.Sequential(nn.ConvTranspose2d(512, 256, 4, 2, 1), nn.BatchNorm2d(256), nn.ReLU(True)) # 16x16
        self.d2 = nn.Sequential(nn.ConvTranspose2d(512, 128, 4, 2, 1), nn.BatchNorm2d(128), nn.ReLU(True)) # 32x32
        self.d3 = nn.Sequential(nn.ConvTranspose2d(256, 64, 4, 2, 1), nn.BatchNorm2d(64), nn.ReLU(True))   # 64x64
        self.d4 = nn.Sequential(nn.ConvTranspose2d(128, out_channels, 4, 2, 1), nn.Tanh())                 # 128x128

    def forward(self, x, mask):
        # Concatenate masked image with mask channel
        inp = torch.cat([x, mask], dim=1)
        e1 = self.e1(inp)
        e2 = self.e2(e1)
        e3 = self.e3(e2)
        e4 = self.e4(e3)

        d1 = self.d1(e4)
        d2 = self.d2(torch.cat([d1, e3], dim=1)) # Skip connection
        d3 = self.d3(torch.cat([d2, e2], dim=1)) # Skip connection
        d4 = self.d4(torch.cat([d3, e1], dim=1)) # Skip connection
        return d4


class PatchGANDiscriminator(nn.Module if torch else object):
    """PatchGAN evaluates local 16x16 patches for photorealism rather than global scalar."""
    def __init__(self, in_channels=2): # Condition + Real/Fake patch
        super().__init__()
        self.net = nn.Sequential(
            nn.Conv2d(in_channels, 64, 4, 2, 1),
            nn.LeakyReLU(0.2, True),
            nn.Conv2d(64, 128, 4, 2, 1),
            nn.BatchNorm2d(128),
            nn.LeakyReLU(0.2, True),
            nn.Conv2d(128, 256, 4, 2, 1),
            nn.BatchNorm2d(256),
            nn.LeakyReLU(0.2, True),
            nn.Conv2d(256, 1, 4, 1, 1),
            nn.Sigmoid()
        )

    def forward(self, condition, target):
        inp = torch.cat([condition, target], dim=1)
        return self.net(inp)
