# BeforeYouBuild AI — Multi-Agent Engineering Simulation & Structural Fault Prediction Platform

**BeforeYouBuild AI** is a dual-engine structural failure prediction, defect detection, and design optimization platform combining a **Python Deep Learning & Computer Vision Microservice (`genai_engine/`)** with a **Node.js / Express 5 Multi-Agent LLM Pipeline** and **vanilla HTML5 / CSS3 / JavaScript** frontend.

Users upload an engineering drawing, blueprint, CAD rendering, or structural inspection photo (PNG, JPG, WEBP). Trained deep learning models first analyze the image for surface defects and structural anomalies, then six autonomous AI agents sequentially deconstruct every physical part and fastener, formulate real-world environmental load schedules, audit structural integrity and design gaps, generate localized failure overlays, synthesize a local high-resolution Optimized Design CAD blueprint, and conduct an independent verification audit.

---

## 🏗️ Dual-Engine Architecture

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
 Deconstruction Environmental  Gaps & Stress   Highlighting   & Local CAD    & Master Report
 (Groq Vision)  Loads (Groq)   (Groq)          (Vector SVG)   Blueprint      (Groq)
```

---

## 🧠 Trained Deep Learning & Computer Vision Engine (`genai_engine/`)

### Dataset: SDNET2018 (6-Class Balanced)
Prepared via `genai_engine/data/download_datasets.py` from `data/Decks`, `data/Walls`, and `data/Pavements` (2,000 images per class = 12,000 resized `128×128` images across `train` / `val` / `test` splits):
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
5. **Local Optimized Design Blueprint Generator (`POST /api/generate-optimized-design`):**
   - `genai_engine/module5_diffusion/sd_pipeline.py` generates a full-width, high-resolution (`1800×1100`) standalone CAD blueprint PNG locally for the **Optimized Design** tab (with optional `USE_LOCAL_SD=1` Stable Diffusion support, and SVG fallback when offline).

---

## 🤖 The 6 Specialized Agents (`server/agents/`)

1. **Agent 1: Vision & Structural Deconstruction Specialist (`visionAgent.js`)**
   - **Model:** `qwen/qwen3.8-27b` (`GROQ_VISION_MODEL`).
   - Catalogs every structural element, connection/fastener, dimension, and material grade, cross-referenced against Step 0's CNN and OpenCV findings.
2. **Agent 2: Real-World Scenario & Environmental Load Specialist (`scenarioAgent.js`)**
   - **Model:** `openai/gpt-oss-120b` (`GROQ_REASONING_MODEL`).
   - Formulates dead loads, live loads (AASHTO / Eurocode), wind pressure, seismic base shear, thermal gradients, scour, and overload impact cases.
3. **Agent 3: Structural Integrity, Sustainability & Gap Detection Specialist (`structuralAgent.js`)**
   - Traces load paths, computes Factors of Safety ($\text{FoS}$), flags design gaps, and outputs normalized `(0–100%)` failure region coordinates informed by CNN & VAE anomaly scores.
4. **Agent 4: Visual Failure Highlighting & Damage Generator (`highlightAgent.js`)**
   - Grounds failure zones onto the original drawing, de-overlaps pins, preserves unlocated underground/internal findings honestly, and renders the **Damage Simulation** SVG (`server/utils/imageProvider.js`).
5. **Agent 5: Design Optimization & Remediation Specialist (`optimizationAgent.js`)**
   - Formulates concrete dimensional resizes, stiffener ribs, fastener upgrades, and material alternatives, triggering local **Optimized Design** CAD blueprint generation.
6. **Agent 6: Independent Verification & Master Report Specialist (`reportAgent.js`)**
   - Audits dimensional/unit consistency and equilibrium, issuing an executive verdict (`PASS`, `CONDITIONAL`, or `CRITICAL FAILURE`) and master report.

---

## 🚀 Quick Start

### 1. Prerequisites
- **Node.js** (v18.0.0 or higher; v20+ recommended)
- **Python** (3.10+ / 3.12 recommended) for the local GenAI microservice
- A Groq API key from [console.groq.com/keys](https://console.groq.com/keys)

### 2. Configure Environment Variables
Create or edit `.env` (see `.env.example`):
```env
PORT=3000
GROQ_API_KEY=gsk_your_groq_api_key_here
```

### 3. Install Dependencies
```powershell
# Node.js dependencies
npm install

# Python GenAI microservice dependencies
pip install -r genai_engine/requirements.txt
```

### 4. Prepare Dataset & Train Models (Optional if `genai_engine/weights/*.pth` already exist)
```powershell
# Prepare balanced 6-class SDNET2018 dataset from data/
python genai_engine/data/download_datasets.py
```
Then run notebooks `notebooks/01_data_preparation.ipynb` → `02_train_cnn_classifier.ipynb` → `03_train_vae_anomaly.ipynb` → `04_train_denoising_ae.ipynb` to generate `.pth` weights in `genai_engine/weights/` and plots in `genai_engine/evidence/`.

### 5. Start Both Servers
Open two terminals in the project root:
```powershell
# Terminal 1: Start local Python GenAI & Optimized Blueprint engine (port 5000)
python genai_engine/app.py

# Terminal 2: Start Node.js web server (port 3000)
npm start
```
Open **[http://localhost:3000](http://localhost:3000)** in your browser.

### 6. Run Unit & Integration Tests
```powershell
node tests/unit.test.js
node tests/imageProvider.test.js
node tests/alignmentAndGrounding.test.js
node tests/genaiBridge.test.js
```

---

## ⚙️ Environment Variables Reference

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | Port for the Express server. |
| `GENAI_SERVICE_URL` | `http://127.0.0.1:5000` | URL of the local Python FastAPI microservice. |
| `USE_LOCAL_SD` | `0` | Set to `1` to use local Stable Diffusion (`diffusers`) for Optimized Design when available. |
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
  - *AI Damage Simulation:* Server-side rendered SVG showing predicted stress heat-glow, crack propagation, deflection vectors, and disclaimer captions.
  - *Optimized Design:* Full-width (`1800×1100`) high-resolution CAD blueprint PNG generated by the local Python engine.
  - *Before / After Slider:* Interactive split slider comparing the original drawing against the optimized design.
- **5 Deep-Dive Analysis Tabs:** Structural Deconstruction, Real-World Scenarios, Integrity & Gaps, Design Optimization, and Master Engineering Report.
- **Run History Drawer, Try Demo, Print/PDF Export & Download JSON.**

---

## ⚖️ Engineering Disclaimer

> **AI Estimate & Decision-Support Notice:**
> BeforeYouBuild AI is an early-stage screening, risk assessment, and decision-support tool powered by artificial intelligence. All calculated Factor of Safety (FoS) numbers, stress concentrations, load values, and proposed structural modifications are algorithmic approximations. They **do not** replace licensed professional structural engineering reviews, certified finite element analysis (FEA), computational fluid dynamics (CFD), physical testing, or compliance with stamped local building and bridge codes. Physical manufacturing, construction, or alteration of safety-critical structures must always undergo formal stamped review by a licensed Professional Engineer (PE / SE).
