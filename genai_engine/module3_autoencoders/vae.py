"""
Module 3: Introduction to Generative Models - Variational Autoencoder (VAE)
BeforeYouBuild AI - Structural Latent Modeling & Anomaly Detection

Syllabus Topics Covered:
1. Variational Autoencoders (VAEs): Probabilistic latent variable modeling.
2. Reparameterization Trick: z = mu + sigma * epsilon (epsilon ~ N(0, I)), enabling backpropagation.
3. Loss function: Reconstruction Loss (BCE / MSE) + Kullback-Leibler (KL) Divergence regularization.
"""

try:
    import torch
    import torch.nn as nn
    import torch.nn.functional as F
except ImportError:
    torch = None
    nn = object


class StructuralVAE(nn.Module if torch else object):
    def __init__(self, in_channels=1, latent_dim=32):
        super().__init__()
        self.latent_dim = latent_dim

        # Encoder Convolutional Backbone
        self.enc_conv = nn.Sequential(
            nn.Conv2d(in_channels, 32, kernel_size=4, stride=2, padding=1),  # 64x64
            nn.BatchNorm2d(32),
            nn.LeakyReLU(0.2, inplace=True),
            nn.Conv2d(32, 64, kernel_size=4, stride=2, padding=1),           # 32x32
            nn.BatchNorm2d(64),
            nn.LeakyReLU(0.2, inplace=True),
            nn.Conv2d(64, 128, kernel_size=4, stride=2, padding=1),          # 16x16
            nn.BatchNorm2d(128),
            nn.LeakyReLU(0.2, inplace=True),
            nn.Conv2d(128, 256, kernel_size=4, stride=2, padding=1),         # 8x8
            nn.BatchNorm2d(256),
            nn.LeakyReLU(0.2, inplace=True)
        )

        # Latent heads: Mean and Log-Variance vectors
        self.fc_mu = nn.Linear(256 * 8 * 8, latent_dim)
        self.fc_logvar = nn.Linear(256 * 8 * 8, latent_dim)

        # Decoder Backbone
        self.dec_fc = nn.Linear(latent_dim, 256 * 8 * 8)
        self.dec_conv = nn.Sequential(
            nn.ConvTranspose2d(256, 128, kernel_size=4, stride=2, padding=1), # 16x16
            nn.BatchNorm2d(128),
            nn.ReLU(True),
            nn.ConvTranspose2d(128, 64, kernel_size=4, stride=2, padding=1),  # 32x32
            nn.BatchNorm2d(64),
            nn.ReLU(True),
            nn.ConvTranspose2d(64, 32, kernel_size=4, stride=2, padding=1),   # 64x64
            nn.BatchNorm2d(32),
            nn.ReLU(True),
            nn.ConvTranspose2d(32, in_channels, kernel_size=4, stride=2, padding=1), # 128x128
            nn.Sigmoid()
        )

    def encode(self, x):
        h = self.enc_conv(x)
        h = h.view(h.size(0), -1)
        mu = self.fc_mu(h)
        logvar = self.fc_logvar(h)
        return mu, logvar

    def reparameterize(self, mu, logvar):
        """
        The Reparameterization Trick (Core VTU Syllabus requirement):
        Samples epsilon ~ N(0, I) and computes z = mu + std * epsilon.
        Isolates stochasticity into epsilon, allowing gradients to flow to mu and logvar.
        """
        std = torch.exp(0.5 * logvar)
        eps = torch.randn_like(std)
        return mu + eps * std

    def decode(self, z):
        h = self.dec_fc(z)
        h = h.view(-1, 256, 8, 8)
        recon = self.dec_conv(h)
        return recon

    def forward(self, x):
        mu, logvar = self.encode(x)
        z = self.reparameterize(mu, logvar)
        recon = self.decode(z)
        return recon, mu, logvar


def vae_loss_function(recon_x, x, mu, logvar, beta=1.0):
    """
    Combined Loss:
    1. Reconstruction Loss: Binary Cross Entropy (BCE) between input and decoded output.
    2. KL Divergence: D_KL( q(z|x) || p(z) ) where prior p(z) is standard normal N(0, I).
    """
    recon_loss = F.binary_cross_entropy(recon_x, x, reduction="sum")
    # KL = -0.5 * sum(1 + log(sigma^2) - mu^2 - sigma^2)
    kl_div = -0.5 * torch.sum(1 + logvar - mu.pow(2) - logvar.exp())
    return recon_loss + beta * kl_div, recon_loss, kl_div
