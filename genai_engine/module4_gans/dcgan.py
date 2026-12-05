"""
Module 4: Generative Adversarial Networks (GANs) - DCGAN Architecture
BeforeYouBuild AI - Structural Element Generation

Syllabus Topics Covered:
1. GAN architecture: Generator G(z) vs Discriminator D(x).
2. Deep Convolutional GAN (DCGAN): Strided convolutions, transposed convolutions, batch normalization.
3. Loss functions: Adversarial Minimax Game:
   min_G max_D V(D, G) = E[log D(x)] + E[log(1 - D(G(z)))]
4. Generator with Tanh activation [-1, 1], Discriminator with Sigmoid activation [0, 1].
"""

try:
    import torch
    import torch.nn as nn
except ImportError:
    torch = None
    nn = object


class DCGANGenerator(nn.Module if torch else object):
    def __init__(self, latent_dim=100, feature_maps=64, out_channels=1):
        super().__init__()
        # Input z: (batch, latent_dim, 1, 1) -> Project and reshape to (batch, feature_maps*8, 4, 4)
        self.main = nn.Sequential(
            nn.ConvTranspose2d(latent_dim, feature_maps * 8, kernel_size=4, stride=1, padding=0, bias=False), # 4x4
            nn.BatchNorm2d(feature_maps * 8),
            nn.ReLU(True),
            nn.ConvTranspose2d(feature_maps * 8, feature_maps * 4, kernel_size=4, stride=2, padding=1, bias=False), # 8x8
            nn.BatchNorm2d(feature_maps * 4),
            nn.ReLU(True),
            nn.ConvTranspose2d(feature_maps * 4, feature_maps * 2, kernel_size=4, stride=2, padding=1, bias=False), # 16x16
            nn.BatchNorm2d(feature_maps * 2),
            nn.ReLU(True),
            nn.ConvTranspose2d(feature_maps * 2, feature_maps, kernel_size=4, stride=2, padding=1, bias=False),     # 32x32
            nn.BatchNorm2d(feature_maps),
            nn.ReLU(True),
            nn.ConvTranspose2d(feature_maps, out_channels, kernel_size=4, stride=2, padding=1, bias=False),        # 64x64
            nn.Tanh() # Output in range [-1, 1]
        )

    def forward(self, z):
        return self.main(z)


class DCGANDiscriminator(nn.Module if torch else object):
    def __init__(self, in_channels=1, feature_maps=64):
        super().__init__()
        # Input (batch, in_channels, 64, 64) -> Output probability (batch, 1, 1, 1)
        self.main = nn.Sequential(
            nn.Conv2d(in_channels, feature_maps, kernel_size=4, stride=2, padding=1, bias=False), # 32x32
            nn.LeakyReLU(0.2, inplace=True),
            nn.Conv2d(feature_maps, feature_maps * 2, kernel_size=4, stride=2, padding=1, bias=False), # 16x16
            nn.BatchNorm2d(feature_maps * 2),
            nn.LeakyReLU(0.2, inplace=True),
            nn.Conv2d(feature_maps * 2, feature_maps * 4, kernel_size=4, stride=2, padding=1, bias=False), # 8x8
            nn.BatchNorm2d(feature_maps * 4),
            nn.LeakyReLU(0.2, inplace=True),
            nn.Conv2d(feature_maps * 4, feature_maps * 8, kernel_size=4, stride=2, padding=1, bias=False), # 4x4
            nn.BatchNorm2d(feature_maps * 8),
            nn.LeakyReLU(0.2, inplace=True),
            nn.Conv2d(feature_maps * 8, 1, kernel_size=4, stride=1, padding=0, bias=False), # 1x1
            nn.Sigmoid() # Probability: 1 = Real, 0 = Generated
        )

    def forward(self, x):
        return self.main(x).view(-1, 1).squeeze(1)
