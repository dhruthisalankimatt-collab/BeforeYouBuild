"""
Module 5: Diffusion Models - Denoising Diffusion Probabilistic Models (DDPM)
BeforeYouBuild AI - Structural Noise Scheduling & Reverse Diffusion

Syllabus Topics Covered:
1. Motivation & intuition behind diffusion models vs GANs.
2. Forward diffusion process: Fixed Markov chain adding Gaussian noise with variance schedule beta_t:
   q(x_t | x_{t-1}) = N(x_t; sqrt(1 - beta_t) * x_{t-1}, beta_t * I)
   q(x_t | x_0) = N(x_t; sqrt(alpha_bar_t) * x_0, (1 - alpha_bar_t) * I)
3. Reverse diffusion process: Neural network epsilon_theta predicts noise to denoise step-by-step:
   p_theta(x_{t-1} | x_t) = N(x_{t-1}; mu_theta(x_t, t), sigma_t^2 * I)
"""

import numpy as np

class LinearNoiseScheduler:
    """Implements the forward and reverse Gaussian diffusion variance schedules."""
    def __init__(self, timesteps=50, beta_start=0.0001, beta_end=0.02):
        self.timesteps = timesteps
        self.betas = np.linspace(beta_start, beta_end, timesteps)
        self.alphas = 1.0 - self.betas
        self.alphas_cumprod = np.cumprod(self.alphas)
        self.alphas_cumprod_prev = np.append(1.0, self.alphas_cumprod[:-1])

        # Calculations for diffusion q(x_t | x_0)
        self.sqrt_alphas_cumprod = np.sqrt(self.alphas_cumprod)
        self.sqrt_one_minus_alphas_cumprod = np.sqrt(1.0 - self.alphas_cumprod)

        # Variance for posterior q(x_{t-1} | x_t, x_0)
        self.posterior_variance = (
            self.betas * (1.0 - self.alphas_cumprod_prev) / (1.0 - self.alphas_cumprod)
        )

    def q_sample(self, x_start: np.ndarray, t: int, noise: np.ndarray = None) -> np.ndarray:
        """
        Closed-form forward diffusion sampling directly at timestep t:
        x_t = sqrt(alpha_bar_t) * x_0 + sqrt(1 - alpha_bar_t) * epsilon
        """
        if noise is None:
            noise = np.random.randn(*x_start.shape)

        sqrt_alpha_bar = self.sqrt_alphas_cumprod[t]
        sqrt_one_minus_alpha_bar = self.sqrt_one_minus_alphas_cumprod[t]

        return sqrt_alpha_bar * x_start + sqrt_one_minus_alpha_bar * noise

    def step_reverse(self, x_t: np.ndarray, t: int, predicted_noise: np.ndarray) -> np.ndarray:
        """
        One reverse denoising step from timestep t down to t - 1.
        """
        beta_t = self.betas[t]
        alpha_t = self.alphas[t]
        sqrt_one_minus_alpha_bar_t = self.sqrt_one_minus_alphas_cumprod[t]

        # Mean calculation
        mean = (1.0 / np.sqrt(alpha_t)) * (x_t - (beta_t / sqrt_one_minus_alpha_bar_t) * predicted_noise)

        if t > 0:
            sigma_t = np.sqrt(self.posterior_variance[t])
            z = np.random.randn(*x_t.shape)
            return mean + sigma_t * z
        else:
            return mean


def simulate_diffusion_progression(image_array: np.ndarray, steps=[0, 10, 20, 35, 49]) -> list:
    """Generates an illustrative progression array across diffusion timesteps for viva demonstration."""
    scheduler = LinearNoiseScheduler(timesteps=50)
    progression = []
    for step in steps:
        noisy_step = scheduler.q_sample(image_array, step)
        progression.append({
            "timestep": step,
            "alpha_bar": round(float(scheduler.alphas_cumprod[step]), 4),
            "signal_ratio": round(float(scheduler.sqrt_alphas_cumprod[step]), 4),
            "noise_ratio": round(float(scheduler.sqrt_one_minus_alphas_cumprod[step]), 4)
        })
    return progression
