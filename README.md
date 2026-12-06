# BeforeYouBuild AI — Multi-Agent Engineering Simulation & Structural Fault Prediction Platform

**BeforeYouBuild AI** is a multi-engine structural failure prediction, defect detection, and design optimization platform combining a **Python Deep Learning & Computer Vision Microservice (`genai_engine/`)** with a **Node.js / Express 5 Multi-Agent LLM Pipeline** and **vanilla HTML5 / CSS3 / JavaScript** frontend.

Users upload an engineering drawing, blueprint, CAD rendering, or structural inspection photo (PNG, JPG, WEBP). Trained deep learning models first provide supplementary surface-defect and anomaly indicators, then six autonomous AI agents sequentially deconstruct every physical part and fastener, formulate real-world environmental load schedules, audit structural integrity and design gaps, generate localized failure overlays, synthesize a local high-resolution Optimized Design CAD blueprint, and conduct an independent verification audit.

---

## 🏗️ System Architecture

```
                     [ User Blueprint / Photo Upload (PNG/JPG/WEBP) ]
                                            │
                                            ▼
                         [ Central Orchestrator (orchestrator.js) ]
                                            │
                                            ▼
        ┌───────────────────────────────────────────────────────────────────────┐
        │ STEP 0: Local Python GenAI Engine (genai_engine/app.py • Port 5000)   │
        │  • OpenCV (Bilateral + CLAHE + Canny Edge Density)                    │
        │  • Denoising Autoencoder (denoising_ae_v1.pth)                        │
        │  • 6-Class SDNET2018 CNN (structural_cnn_v1.pth) -> Fault Verdict     │
        │  • VAE Anomaly Detector (vae_structural_v1.pth) -> Anomaly Score      │
        └───────────────────────────────────────────────────────────────────────┘
                                            │
    ┌──────────────┬──────────────┬─────────┴────┬──────────────┬──────────────┐
    ▼              ▼              ▼              ▼              ▼              ▼
[ Agent 1 ] ──► [ Agent 2 ] ──► [ Agent 3 ] ──► [ Agent 4 ] ──► [ Agent 5 ] ──► [ Agent 6 ]
 Vision &       Real-World     Structural      Visual         Design         Independent
 Structural     Scenario &     Integrity,      Failure        Optimization   Verification
 Deconstruction Environmental  Gaps & Stress   Highlighting   & Local FLUX   & Master Report
 (Groq Vision)  Loads (Groq)   (Groq)          (Overlay)      Blueprint      (Groq)
```

---

## 🧠 Trained Deep Learning & Computer Vision Engine (`genai_engine/`)

### Dataset: SDNET2018 (6-Class Balanced)
Training dataset described by the project: `data/Decks`, `data/Walls`, and `data/Pavements` (2,000 images per class = 12,000 resized `128×128` images across `train` / `val` / `test` splits):
- `0_Deck_Normal` / `1_Deck_Cracked`
- `2_Wall_Normal` / `3_Wall_Cracked`
- `4_Pavement_Normal` / `5_Pavement_Cracked`

### Models & Training Notebooks (`notebooks/`)
1. **Module 1 — OpenCV Preprocessing (`genai_engine/module1_cv/`):**
   - Bilateral edge-preserving denoising, CLAHE local contrast equalization, Canny edge detection, and 256-bin histogram analysis.
2. **Module 2 — 6-Class Structural CNN (`notebooks/02_train_cnn_classifier.ipynb` → `weights/structural_cnn_v1.pth`):**
   - 4-layer PyTorch CNN (`Conv2d + BatchNorm + ReLU + MaxPool + Dropout(0.3)`) with sliding-window inference (`genai_engine/module2_dl/predict.py`) to compute `fault_probability`, `is_fault_detected`, `top_surface_class`, and flagged `fault_regions`.
3. **Module 3 — VAE Anomaly Detector & Denoising Autoencoder (`notebooks/03_train_vae_anomaly.ipynb`, `04_train_denoising_ae.ipynb`):**
   - **VAE (`weights/vae_structural_v1.pth`):** Trained strictly on normal (`*_Normal`) structural surfaces so cracks and deformations trigger high reconstruction loss.
   - **DAE (`weights/denoising_ae_v1.pth`):** Cleans scan and camera sensor noise from uploaded images.
4. **Unified Damage Endpoint (`POST /api/analyze-damage`):**
   - Runs OpenCV + DAE + 6-Class CNN + VAE together in Step 0 and passes the unified damage verdict (`DAMAGE / DEFECT DETECTED` vs. `NO DAMAGE DETECTED (SOUND)`), confidence, and flagged coordinates directly into **Agents 1, 3, and 6** (with graceful fallback to Groq-only mode if the Python service is offline).
5. **Local Optimized Design Image Editor (port 5001):**
   - `genai_engine/local_image_editor.py` runs FLUX.2 Klein 4B independently of the analysis engine. The Node image provider sends the original image and Agent 5 remediation actions to `POST /edit`.
   - The earlier port-5000 schematic/Stable Diffusion generator remains in the repository, but is not the primary live image generation route.

**CAD input caveat:** SDNET2018 models were trained on concrete surface photographs, not CAD drawings. Drawing lines can trigger false positives. CNN/VAE outputs are supplementary indicators, not proof of a design fault; CAD design risk assessment primarily uses vision-language interpretation and scenario-based LLM reasoning.

### Local optimized image generation workflow

```text
Original CAD image + Agent 5 recommended specifications
                 |
          Node imageProvider.js
                 |
       POST 127.0.0.1:5001/edit
                 |
     FLUX.2 Klein 4B (CUDA / BF16 / CPU offload)
                 |
       Revised standalone PNG drawing
                 |
     Optimized Design / Before & After / Download
```

- Model: [black-forest-labs/FLUX.2-klein-4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B).
- Reference-conditioned editing requests physical changes, revised dimensions, local material callouts and consistent drawing views, without an appended instruction panel.
- Default longest side: 1280 pixels (dimensions rounded to multiples of 16); four inference steps, randomized seed and dynamically sized text conditioning.
- The service loads the model lazily, caches it in memory, serializes generation requests and rejects nearly identical outputs using a basic pixel-difference check.
- No paid image-generation API or OpenAI API key is required. Groq is still required for live agent analysis.
- Generated drawings are raster conceptual visualizations: exact dimensions, lettering, geometry and implementation of every recommendation are not guaranteed. Pixel difference is not engineering verification.

---

## 🤖 The 6 Specialized Agents (`server/agents/`)

1. **Agent 1: Vision & Structural Deconstruction Specialist (`visionAgent.js`)**
   - **Model:** `qwen/qwen3.8-27b` (`GROQ_VISION_MODEL`).
   - Catalogs every structural element, connection/fastener, dimension, and material grade, cross-referenced against Step 0's CNN and OpenCV findings.
2. **Agent 2: Real-World Scenario & Environmental Load Specialist (`scenarioAgent.js`)**
   - **Model:** `openai/gpt-oss-120b` (`GROQ_REASONING_MODEL`).
   - Formulates dead loads, live loads (AASHTO / Eurocode), wind pressure, seismic base shear, thermal gradients, scour, and overload impact cases.
3. **Agent 3: Structural Integrity, Sustainability & Gap Detection Specialist (`structuralAgent.js`)**
   - Traces load paths, estimates Factors of Safety ($\text{FoS}$), flags design gaps, and outputs normalized `(0–100%)` failure region coordinates informed by CNN & VAE anomaly scores.
4. **Agent 4: Visual Failure Highlighting & Damage Generator (`highlightAgent.js`)**
   - Grounds failure zones onto the original drawing, de-overlaps pins, preserves unlocated underground/internal findings honestly, and supplies shared failure-zone coordinates to the Annotated Overlay and Damage Simulation views.
5. **Agent 5: Design Optimization & Remediation Specialist (`optimizationAgent.js`)**
   - Formulates concrete dimensional resizes, stiffener ribs, fastener upgrades, and material alternatives, triggering local **Optimized Design** CAD blueprint generation.
6. **Agent 6: Independent Verification & Master Report Specialist (`reportAgent.js`)**
   - Audits dimensional/unit consistency and equilibrium, issuing an executive verdict (`PASS`, `CONDITIONAL`, or `CRITICAL FAILURE`) and master report.

---

## 🚀 Quick Start

### 1. Prerequisites
- Node.js 20+ recommended.
- Python 3.12 recommended.
- Groq API key from [console.groq.com/keys](https://console.groq.com/keys).
- NVIDIA CUDA-capable GPU for local FLUX generation. A 12 GB VRAM GPU with CPU offloading and 32 GB system RAM is a practical starting configuration, not a guaranteed minimum.
- Sufficient disk space for the one-time model download and Python environments.

### 2. Configure environment variables
Create or edit `.env` (see `.env.example`):
```env
PORT=3000
GROQ_API_KEY=gsk_your_groq_api_key_here
MOCK_AI=0
```
Never commit real API keys.

### 3. Install Node.js and analysis engine dependencies (Windows PowerShell)
From the repository root:
```powershell
npm install
py -3.12 -m venv .venv-analysis
.\.venv-analysis\Scripts\Activate.ps1
python -m pip install -r genai_engine/requirements.txt
deactivate
```

### 4. Install the separate local image editor environment
```powershell
py -3.12 -m venv .venv-image
.\.venv-image\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128
python -m pip install -U diffusers transformers accelerate safetensors sentencepiece protobuf huggingface_hub pillow fastapi uvicorn
python -c "import torch; print(torch.cuda.is_available()); print(torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'No CUDA GPU')"
hf download black-forest-labs/FLUX.2-klein-4B
deactivate
```
CUDA 12.8 wheels are an example suitable for recent NVIDIA GPUs including RTX 50-series; use compatible drivers and PyTorch builds for your hardware. If activation is blocked, use `Set-ExecutionPolicy -Scope Process Bypass` in that PowerShell session. The model download is normally needed only once.

### 5. Start all three services
Open three separate terminals in the project root.

**Terminal 1 — Analysis engine (port 5000)**
```powershell
.\.venv-analysis\Scripts\Activate.ps1
python genai_engine/app.py
```

**Terminal 2 — Local image editor (port 5001)**
```powershell
.\.venv-image\Scripts\Activate.ps1
$env:CAD_EDIT_SIZE="1280"
$env:CAD_EDIT_STEPS="4"
python genai_engine/local_image_editor.py
```

**Terminal 3 — Website (port 3000)**
```powershell
npm start
```

Open [http://localhost:3000](http://localhost:3000). Upload a PNG, JPEG or WebP drawing, run the analysis and inspect the optimized design. Use Regenerate to retry image generation.

### 6. Troubleshooting

| Symptom | Action |
| --- | --- |
| CUDA unavailable | Check `nvidia-smi`, drivers and CUDA-enabled PyTorch in the image environment. |
| Image editor unavailable | Start port 5001 and check [health](http://127.0.0.1:5001/health). |
| Slow first generation | Model loading and CPU offloading can take time; keep the service running. |
| GPU memory error | Restart the editor with `$env:CAD_EDIT_SIZE="1024"` or `"768"`. |
| Drawing nearly identical | Regenerate to use another random seed. |
| Stale interface after pulling | Restart Node and hard-refresh the browser. |

### 7. Optional training and tests
Existing weights can be used without retraining. For retraining, prepare SDNET2018 and use notebooks 01–04 in order. Dataset preparation requires the original dataset; the historical downloader reference is not a required startup step.

```powershell
npm test
```
Tests do not establish engineering validity or guarantee successful GPU inference.

---

## ⚙️ Environment Variables Reference

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | Port for the Express server. |
| `GENAI_SERVICE_URL` | `http://127.0.0.1:5000` | URL of the local Python FastAPI microservice. |
| `USE_LOCAL_SD` | `0` | Legacy port-5000 generator setting; not required by FLUX. |
| `CAD_EDIT_SIZE` | `1280` | Longest-side target for the port-5001 editor; set in its terminal. |
| `CAD_EDIT_STEPS` | `4` | FLUX inference steps; set in the editor terminal. |
| `GROQ_API_KEY` | `""` | Default Groq API key used as primary or fallback. |
| `GROQ_API_KEYS` | `""` | Comma- or newline-separated key pool for round-robin agent distribution. |
| `GROQ_API_KEY_AGENT_1..6` | `""` | Dedicated API key assigned specifically to Agent 1–6. |
| `GROQ_VISION_MODEL` | `qwen/qwen3.8-27b` | Active vision model on Groq for blueprint deconstruction. |
| `GROQ_REASONING_MODEL` | `openai/gpt-oss-120b` | High-capacity reasoning model for load cases, mechanics, and reports. |
| `GROQ_REASONING_FAST_MODEL` | `openai/gpt-oss-20b` | High-speed fallback reasoning model. |
| `MOCK_AI` | `0` | Set to `1` to run pipeline offline using deterministic benchmark fixtures. |
| `ALLOW_REMOTE_KEY_SAVE` | `0` | Set to `1` to allow remote requests to `/api/save-keys` (defaults to loopback only). |
| `UPLOAD_TTL_HOURS` | `0` | File retention in hours for uploaded files (`0` = disabled; never touches demo assets). |

---

## 🖥️ User Interface Features

- **Live Multi-Agent Pipeline Board:** Real-time status badges, execution logs, and elapsed timers (with all API key pills and secret references hidden from the UI).
- **Visual Failure Inspector:**
  - *Annotated Failure Overlay:* Constant-pixel circular pins and dashed bounding boxes aligned to the original schematic.
  - *Original Drawing:* Clean uploaded schematic.
  - *AI Damage Simulation:* Shares the annotated overlay renderer, coordinates, numbered pins and severity colours; not a physical damage simulation.
  - *Optimized Design:* Standalone reference-conditioned PNG generated by local FLUX, with Regenerate, Lightbox and PNG download.
  - *Before / After Slider:* Interactive split slider comparing the original drawing against the optimized design.
- **5 Deep-Dive Analysis Tabs:** Structural Deconstruction, Real-World Scenarios, Integrity & Gaps, Design Optimization, and Master Engineering Report.
- **Run History Drawer, Try Demo & Download JSON.**
- **Print / Save as PDF:** Dedicated light-mode A4 portrait styling, dark readable text, light table headers, expanded failure lists, repeating table headers, section page breaks and hidden interactive controls. Screen dashboard remains dark. For browser PDF export, select A4, disable browser headers/footers and enable background graphics.

---

## ⚖️ Engineering Disclaimer

> **AI Estimate & Decision-Support Notice:**
> BeforeYouBuild AI is an early-stage screening, risk assessment, and decision-support tool powered by artificial intelligence. All calculated Factor of Safety (FoS) numbers, stress concentrations, load values, and proposed structural modifications are algorithmic approximations. They **do not** replace licensed professional structural engineering reviews, certified finite element analysis (FEA), computational fluid dynamics (CFD), physical testing, or compliance with stamped local building and bridge codes. Physical manufacturing, construction, or alteration of safety-critical structures must always undergo formal stamped review by a licensed Professional Engineer (PE / SE).
