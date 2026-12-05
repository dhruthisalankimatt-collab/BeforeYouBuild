# Implementation Plan: Generative AI Applications (BAI505) in BeforeYouBuild AI

This comprehensive implementation plan details the integration of all five syllabus modules into **BeforeYouBuild AI**, transforming it into an exemplary Project-Based Learning (PBL) submission mapped to Course Outcomes **CO1 through CO5** for **DSATM / VTU (Course Code: BAI505)**.

---

## 🏛️ 1. Architecture: Dual-Engine Design

To ensure the project is immediately demonstrable in any evaluation setting:
1. **Interactive Web Suite (Node.js + HTML5 Canvas / WebGL)**: Runs live directly in the browser with zero external dependencies (interactive OpenCV-style image filtering, CLAHE histogram equalization, Canny edge detection, VAE anomaly heatmap overlays, and diffusion time-step sliders).
2. **Deep Learning Core (`genai_engine/`)**: Pristine Python / PyTorch / OpenCV / Diffusers modules with reproducible training loops, dataset loaders, loss functions, and inference scripts suitable for local execution and Google Colab.

```mermaid
flowchart TD
    subgraph S1 ["1. Input & Module 1 (Image Processing)"]
        A["Uploaded Blueprint (PNG/JPG)"] --> B1["OpenCV / Canvas Preprocessor"]
        B1 --> B2["CLAHE Histogram Equalization"]
        B1 --> B3["Bilateral Noise Filter"]
        B1 --> B4["Canny Edge Detection Map"]
    end

    subgraph S2 ["2. Module 2 (Deep Learning Foundations)"]
        B4 --> C1["Torchvision Data Augmentation Pipeline<br/>(Rotation, Flips, Scales, ColorJitter)"]
        C1 --> C2["PyTorch 4-Layer CNN Classifier<br/>(Conv2D + BatchNorm + ReLU + MaxPool + Dropout)"]
        C2 --> C3["Component Class & Confidence Score"]
    end

    subgraph S3 ["3. Module 3 (Generative Autoencoders & VAEs)"]
        B1 --> D1["Denoising Autoencoder (Cleans Paper & Scan Noise)"]
        B1 --> D2["Variational Autoencoder (VAE)<br/>(Encoder μ, σ -> Latent z -> Decoder)"]
        D2 --> D3["Latent Anomaly Reconstruction Loss Map"]
    end

    subgraph S4 ["4. Core Multi-Agent Reasoning"]
        C3 --> E["6-Agent Autonomous Engineering Pipeline<br/>(Groq Qwen-VL + GPT-OSS-120B)"]
        D3 --> E
    end

    subgraph S5 ["5. Modules 4 & 5 (GANs & Diffusion Synthesis)"]
        E --> F1["Module 4: Conditional GAN (cGAN)<br/>(Inpaints Missing Bracing & Reinforcements)"]
        E --> F2["Module 5: Denoising Diffusion (DDPM / Diffusers)<br/>(Photorealistic Stress & Crack Synthesis)"]
    end

    subgraph S6 ["6. Interactive Web UI Inspector"]
        F1 --> G["Multi-View Inspection Dashboard<br/>(Before/After Slider, Histograms, Latent Maps)"]
        F2 --> G
    end
```

---

## 📂 2. Directory Layout & Module Structure

```text
b4ubuild/
├── genai_engine/
│   ├── requirements.txt              # PyTorch, Torchvision, OpenCV, Diffusers, HuggingFace
│   ├── app.py                        # FastAPI microservice bridge (port 5000)
│   ├── module1_cv/
│   │   ├── preprocessor.py           # CLAHE, Canny edge, Bilateral smoothing, Color space
│   │   ├── histogram_analyzer.py     # Channel histogram calculation & contrast metrics
│   │   └── run_cv_demo.py            # Standalone visual test script
│   ├── module2_dl/
│   │   ├── dataset.py                # Dataset loaders & Torchvision augmentation transforms
│   │   ├── model.py                  # PyTorch CNN with Dropout(0.3) & Regularization
│   │   ├── train_classifier.py       # Training & validation loop with accuracy/loss curves
│   │   └── predict.py                # Component classifier (Truss, Beam, Pier, Joint, Crack)
│   ├── module3_autoencoders/
│   │   ├── denoising_ae.py           # Convolutional Denoising Autoencoder
│   │   ├── vae.py                    # VAE with reparameterization trick & KL Divergence loss
│   │   ├── anomaly_detector.py       # Structural geometry anomaly score from reconstruction loss
│   │   └── train_vae.py              # VAE training & latent space manifold visualization
│   ├── module4_gans/
│   │   ├── dcgan.py                  # DCGAN architecture (Generator & Discriminator)
│   │   ├── cgan_inpaint.py           # Conditional Inpainting GAN (repairs structural design gaps)
│   │   └── train_cgan.py             # Adversarial training with BCE & L1 reconstruction losses
│   └── module5_diffusion/
│       ├── ddpm_toy.py               # Forward noise schedule q(x_t|x_{t-1}) & reverse sampling
│       ├── sd_pipeline.py            # Stable Diffusion / ControlNet-Canny stress rendering
│       └── run_diffusion_demo.py     # Multi-step reverse diffusion visualizer
├── public/
│   ├── js/
│   │   ├── app.js                    # Core web controller
│   │   └── genaiModules.js           # Live client-side Canvas OpenCV, VAE, & Diffusion visualizer
│   └── index.html                    # Extended with GenAI Modules Inspector tab panel
├── server/
│   ├── orchestrator.js               # Central 6-agent sequential coordinator
│   └── utils/genaiBridge.js          # REST client to Python engine with local fallback
└── GENAI_IMPLEMENTATION_PLAN.md      # This specification document
```

---

## 📊 3. Dataset Strategy & Class Taxonomy

### A. The 5 Structural Classes
To classify parts and defects across blueprints:
1. `0_beam_column`: Primary load-carrying linear members (I-beams, H-sections, rectangular columns).
2. `1_truss_brace`: Diagonal webs, Warren/Pratt truss members, cross-braces.
3. `2_bolted_flange_joint`: Fastened plates, weld joints, anchor bolt clusters.
4. `3_pier_bearing_pad`: Bridge elastomeric bearings, pier caps, abutment seats.
5. `4_stress_crack_defect`: Surface cracks, fracture propagation, structural yielding zones.

### B. Benchmark Data Sources
* **SDNET2018 / METU Dataset**: Benchmark concrete crack and steel surface fatigue imagery.
* **CODEBRIM**: Multi-target bridge defect inspection dataset (cracks, spalls, corrosion).
* **SESYD / FloorPlanCAD**: Synthetic and real technical blueprint symbol crops.
* **Synthetic Patch Generator (`genai_engine/module2_dl/generate_synthetic_patches.py`)**: Programmatically creates clean and noisy blueprint patches from workspace blueprints (River Crossing Bridge, tall steel frame, robot arm) for reproducible offline execution.
* **MNIST / Fashion-MNIST**: Included as quick-switch baseline datasets for direct compliance with Module 4 / Mini-Project #4 syllabus requirements during viva defense.

---

## 🛠️ 4. Detailed Module Implementation Specifications

### Module 1: Basics of Image Processing (OpenCV & Canvas)
* **Mathematical Operations**:
  - **Bilateral Filter**: $I^{filtered}(x) = \frac{1}{W_p} \sum_{x_i \in \Omega} I(x_i) f_r(\|I(x_i) - I(x)\|) g_s(\|x_i - x\|)$ (preserves sharp structural line edges while smoothing out paper scan noise).
  - **CLAHE**: Contrast Limited Adaptive Histogram Equalization prevents over-amplification of noise in homogeneous blueprint backgrounds by clipping the histogram at a defined slope.
  - **Canny Edge Detection**: Gaussian smoothing $\rightarrow$ gradient magnitude & direction $G = \sqrt{G_x^2 + G_y^2}$ $\rightarrow$ Non-maximum suppression $\rightarrow$ Hysteresis thresholding ($T_{high}, T_{low}$).
* **Outputs Generated**:
  1. Enhanced high-contrast blueprint (`_clahe.png`).
  2. Binary edge schematic (`_canny.png`).
  3. Interactive histogram chart comparing pixel distributions before and after enhancement.

### Module 2: Deep Learning Foundations (CNNs & Data Augmentation)
* **Architecture**:
  - `Input (3 x 128 x 128)`
  - `Conv2d(3, 32, kernel=3, padding=1)` $\rightarrow$ `BatchNorm2d` $\rightarrow$ `ReLU` $\rightarrow$ `MaxPool2d(2, 2)`
  - `Conv2d(32, 64, kernel=3, padding=1)` $\rightarrow$ `BatchNorm2d` $\rightarrow$ `ReLU` $\rightarrow$ `MaxPool2d(2, 2)`
  - `Conv2d(64, 128, kernel=3, padding=1)` $\rightarrow$ `BatchNorm2d` $\rightarrow$ `ReLU` $\rightarrow$ `MaxPool2d(2, 2)`
  - `Dropout(0.3)` (prevents co-adaptation of features)
  - `Linear(128 * 16 * 16, 256)` $\rightarrow$ `ReLU` $\rightarrow$ `Dropout(0.3)`
  - `Linear(256, 5)` (Softmax classification)
* **Augmentation Pipeline**:
  - `RandomRotation(degrees=(-15, 15))`
  - `RandomHorizontalFlip(p=0.5)`
  - `RandomVerticalFlip(p=0.2)`
  - `ColorJitter(brightness=0.3, contrast=0.3)`
  - `Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])`

### Module 3: Introduction to Generative Models (Autoencoders & VAEs)
* **Denoising Autoencoder**:
  - Perturbs input $x$ with noise $\tilde{x} \sim \mathcal{N}(x, \sigma^2)$ or salt-and-pepper noise.
  - Objective: $\min_{\theta, \phi} \frac{1}{N} \sum \|x - f_\theta(g_\phi(\tilde{x}))\|^2$.
* **Variational Autoencoder (VAE)**:
  - Encoder $q_\phi(z|x)$ produces mean $\mu(x)$ and log-variance $\log\sigma^2(x)$.
  - **Reparameterization Trick**: $z = \mu + \sigma \odot \epsilon$ where $\epsilon \sim \mathcal{N}(0, I)$, allowing backpropagation through stochastic nodes.
  - **Loss Function**:
    $$\mathcal{L}(\theta, \phi; x) = -\mathbb{E}_{q_\phi(z|x)}[\log p_\theta(x|z)] + D_{KL}(q_\phi(z|x) \parallel p(z))$$
    where $D_{KL} = -\frac{1}{2} \sum_{j=1}^d \left(1 + \log(\sigma_j^2) - \mu_j^2 - \sigma_j^2\right)$.
  - **Structural Anomaly Detection**:
    $\text{AnomalyMap}(x, y) = |x(x, y) - \hat{x}(x, y)|^2$. Higher reconstruction loss signals damaged, bent, or uncharacteristic structural geometry.

### Module 4: Generative Adversarial Networks (cGAN Inpainting)
* **Architecture**:
  - **Generator $G$**: U-Net architecture with skip connections between mirrored layers to preserve fine blueprint lines and coordinates.
  - **Discriminator $D$**: PatchGAN (evaluates $N \times N$ patches as real vs. synthetic rather than the entire global image).
* **Adversarial Objective**:
  $$\min_G \max_D \mathcal{L}_{cGAN}(G, D) + \lambda \mathcal{L}_{L1}(G)$$
  where $\mathcal{L}_{L1}(G) = \mathbb{E}[\|y - G(x, z)\|_1]$.
* **Project Role**: When Agent 3 detects a structural gap (e.g. *"Missing diagonal wind bracing in Bay 2"*), the mask corresponding to that bay is fed to $G$ to synthesize the reinforced member directly onto the blueprint canvas.

### Module 5: Diffusion Models (DDPM & Diffusion Synthesis)
* **Forward Diffusion Process**:
  $$q(x_t | x_{t-1}) = \mathcal{N}(x_t; \sqrt{1 - \beta_t} x_{t-1}, \beta_t I)$$
  $$q(x_t | x_0) = \mathcal{N}(x_t; \sqrt{\bar{\alpha}_t} x_0, (1 - \bar{\alpha}_t) I) \quad \text{where } \alpha_t = 1 - \beta_t, \; \bar{\alpha}_t = \prod_{s=1}^t \alpha_s$$
* **Reverse Diffusion Process**:
  $$p_\theta(x_{t-1} | x_t) = \mathcal{N}(x_{t-1}; \mu_\theta(x_t, t), \Sigma_\theta(x_t, t))$$
* **Implementation**:
  - `genai_engine/module5_diffusion/ddpm_toy.py`: Standalone script animating the forward noise addition and reverse sampling on structural symbols across $T=50$ timesteps.
  - `genai_engine/module5_diffusion/sd_pipeline.py`: Uses Hugging Face Diffusers to condition on the Canny edge blueprint from Module 1, synthesizing a photorealistic simulation of crack propagation and stress deflection.

---

## 🎓 5. VTU Viva Voce & Evaluation Defense Guide

| Module & Concept | Questions Examiners Ask | How BeforeYouBuild AI Demonstrates It |
| :--- | :--- | :--- |
| **Module 1 (OpenCV)** | *"Why use Bilateral Filtering instead of Gaussian Blur?"* | Gaussian blur blurs structural lines; Bilateral filtering incorporates both spatial distance and pixel intensity differences, removing noise while keeping line edges sharp. |
| **Module 1 (CLAHE)** | *"Why CLAHE over standard Global Histogram Equalization?"* | Global histogram equalization overamplifies background noise in white spaces of CAD drawings; CLAHE operates locally on $8 \times 8$ tiles with contrast clipping. |
| **Module 2 (CNN & Augmentation)** | *"Why is Dropout needed and how does Augmentation prevent overfitting?"* | Dropout randomly zeros neurons (rate 0.3) to prevent feature co-dependence; data augmentation forces the CNN to recognize rotated, scaled, or faded members. |
| **Module 3 (Autoencoders & VAEs)** | *"Explain the Reparameterization Trick in VAEs."* | Directly sampling $z \sim \mathcal{N}(\mu, \sigma^2)$ is non-differentiable. By setting $z = \mu + \sigma \odot \epsilon$ with $\epsilon \sim \mathcal{N}(0, I)$, randomness is isolated into an external parameter $\epsilon$, making $\frac{\partial z}{\partial \mu}$ and $\frac{\partial z}{\partial \sigma}$ backpropagatable. |
| **Module 4 (GANs)** | *"Why is PatchGAN discriminator used in image-to-image/inpainting?"* | A global discriminator produces blurry images; PatchGAN penalizes high-frequency structure locally, forcing the generator to produce crisp structural lines. |
| **Module 5 (Diffusion)** | *"What is the difference between DDPM and GAN training stability?"* | GANs suffer from minimax instability and mode collapse; Diffusion models optimize a stable $L_2$ denoising objective ($\mathbb{E}[\|\epsilon - \epsilon_\theta(x_t, t)\|^2]$) across Markovian steps. |

---

## 🚀 6. Next Execution Steps

1. **Deploy Module 1 (OpenCV & Canvas Preprocessor)**:
   - Create `genai_engine/module1_cv/preprocessor.py` (Python).
   - Create `public/js/genaiModules.js` (JavaScript Canvas implementation for instant in-browser demonstration).
2. **Deploy Module 2 (PyTorch CNN Classifier & Synthetic Dataset)**:
   - Create `genai_engine/module2_dl/dataset.py`, `model.py`, and `predict.py`.
3. **Deploy Module 3 (VAE & Denoising Autoencoder)**:
   - Create `genai_engine/module3_autoencoders/vae.py` and `denoising_ae.py`.
4. **Deploy Module 4 (cGAN Inpainting)**:
   - Create `genai_engine/module4_gans/cgan_inpaint.py`.
5. **Deploy Module 5 (DDPM Forward/Reverse Simulation)**:
   - Create `genai_engine/module5_diffusion/ddpm_toy.py`.
6. **Extend Frontend UI**:
   - Add the **"Generative AI & CV Lab Suite"** tab inside the Visual Failure Inspector in `public/index.html`.
