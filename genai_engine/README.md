# Generative AI Applications (BAI505) — Deep Learning Engine

This directory houses the standalone **PyTorch, OpenCV, and Diffusers** implementations for **DSATM / VTU Semester 5 PBL (Course Code: BAI505)**.

---

## 📚 Module Mapping to Syllabus

| Module | Python Source Files | Syllabus Topics Demonstrated |
| :--- | :--- | :--- |
| **Module 1: Basics of Image Processing** | `module1_cv/preprocessor.py`<br>`module1_cv/histogram_analyzer.py` | Color spaces (Grayscale, HSV), Bilateral noise filtering, CLAHE adaptive histogram equalization, Canny edge detection. |
| **Module 2: Deep Learning Foundations** | `module2_dl/dataset.py`<br>`module2_dl/model.py`<br>`module2_dl/predict.py` | 4-layer CNN with BatchNorm & Dropout (0.3), Torchvision augmentation (rotation, flips, scaling, color jitter), 5 structural element classes. |
| **Module 3: Generative Models (Autoencoders & VAEs)** | `module3_autoencoders/denoising_ae.py`<br>`module3_autoencoders/vae.py`<br>`module3_autoencoders/anomaly_detector.py` | Denoising Autoencoder with Gaussian/salt-and-pepper noise, Variational Autoencoder with **Reparameterization Trick** ($z = \mu + \sigma \odot \epsilon$), KL Divergence loss, and structural anomaly reconstruction mapping. |
| **Module 4: Generative Adversarial Networks (GANs)** | `module4_gans/dcgan.py`<br>`module4_gans/cgan_inpaint.py` | DCGAN Generator & Discriminator, Minimax adversarial loss, Conditional GAN (cGAN) with U-Net architecture for inpainting structural gaps. |
| **Module 5: Diffusion Models** | `module5_diffusion/ddpm_toy.py`<br>`module5_diffusion/sd_pipeline.py` | Forward Markov noise schedule $q(x_t \vert x_{t-1})$ with $\bar{\alpha}_t$, reverse denoising process, Hugging Face Diffusers pipeline integration. |

---

## 🛠️ Quick Start & Execution

### 1. Install Dependencies
```bash
cd genai_engine
pip install -r requirements.txt
```

### 2. Test Module 1 (OpenCV Blueprint Processing)
```bash
python module1_cv/preprocessor.py ../public/demo/river-crossing-bridge.png ./output_cv
python module1_cv/histogram_analyzer.py ../public/demo/river-crossing-bridge.png
```

### 3. Test Module 2 (PyTorch CNN Classifier)
```bash
python module2_dl/model.py
python module2_dl/predict.py ../public/demo/river-crossing-bridge.png
```

### 4. Test Module 3 (VAE & Denoising Autoencoder)
```bash
python -c "from module3_autoencoders.vae import StructuralVAE; import torch; m = StructuralVAE(); x = torch.randn(2, 1, 128, 128); recon, mu, logvar = m(x); print('VAE Output Shape:', recon.shape)"
```

### 5. Test Module 4 (DCGAN & cGAN Inpainting)
```bash
python -c "from module4_gans.dcgan import DCGANGenerator; import torch; g = DCGANGenerator(); z = torch.randn(2, 100, 1, 1); print('DCGAN Output Shape:', g(z).shape)"
```

### 6. Test Module 5 (DDPM Forward/Reverse Diffusion Schedule)
```bash
python -c "from module5_diffusion.ddpm_toy import LinearNoiseScheduler; import numpy as np; s = LinearNoiseScheduler(); x = np.ones((64, 64)); print('Noisy sample at t=25:', s.q_sample(x, 25).shape)"
```

---

## 🌐 Web Suite Integration
All five modules are also interactively available directly in the **BeforeYouBuild AI** web inspector:
Open `http://localhost:3000`, click **Try Demo** or upload a blueprint, and switch to tab:
**"🧪 6. Generative AI Lab Suite (BAI505)"**.
