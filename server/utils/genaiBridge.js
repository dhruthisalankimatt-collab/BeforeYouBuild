/**
 * BeforeYouBuild AI - GenAI Python Microservice Bridge
 * Connects the Node.js Express orchestrator to the FastAPI deep learning service.
 * Supports automatic health checking, timeouts, and graceful degradation.
 */

const fs = require("fs");
const path = require("path");

const GENAI_SERVICE_URL = process.env.GENAI_SERVICE_URL || "http://127.0.0.1:5000";
const REQUEST_TIMEOUT_MS = 15000;

/**
 * Checks if the GenAI Python service is active.
 */
async function checkGenAiHealth() {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(`${GENAI_SERVICE_URL}/api/health`, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return { available: false, error: `HTTP ${res.status}` };
    const data = await res.json();
    return { available: true, ...data };
  } catch (err) {
    return { available: false, error: err.message };
  }
}

/**
 * Converts a file on disk into a base64 data URI.
 */
function fileToBase64DataUri(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mimeMap = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp"
  };
  const mime = mimeMap[ext] || "image/png";
  const buffer = fs.readFileSync(filePath);
  return `data:${mime};base64,${buffer.toString("base64")}`;
}

/**
 * Generic POST wrapper with timeout and error handling.
 */
async function callGenAiEndpoint(endpoint, payload) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const res = await fetch(`${GENAI_SERVICE_URL}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (!res.ok) {
      throw new Error(`GenAI endpoint ${endpoint} returned HTTP ${res.status}`);
    }
    return await res.json();
  } catch (err) {
    console.warn(`[GenAI Bridge] Call to ${endpoint} failed: ${err.message}`);
    return { error: err.message, fallback: true };
  }
}

/**
 * Runs full Module 1 OpenCV preprocessing.
 */
async function preprocessBlueprint(imagePath) {
  if (!fs.existsSync(imagePath)) return { error: "Image file not found", fallback: true };
  const b64 = fileToBase64DataUri(imagePath);
  return callGenAiEndpoint("/api/cv/preprocess", { image_base64: b64 });
}

/**
 * Runs Module 2 sliding-window CNN component classification.
 */
async function classifyBlueprintComponents(imagePath, tileSize = 256, stride = 192) {
  if (!fs.existsSync(imagePath)) return { error: "Image file not found", fallback: true };
  const b64 = fileToBase64DataUri(imagePath);
  return callGenAiEndpoint("/api/dl/classify", { image_base64: b64, tile_size: tileSize, stride });
}

/**
 * Runs Module 3 VAE anomaly detection.
 */
async function detectStructuralAnomalies(imagePath) {
  if (!fs.existsSync(imagePath)) return { error: "Image file not found", fallback: true };
  const b64 = fileToBase64DataUri(imagePath);
  return callGenAiEndpoint("/api/vae/anomaly", { image_base64: b64 });
}

/**
 * Runs Module 3 Denoising Autoencoder to clean blueprint noise.
 */
async function denoiseBlueprint(imagePath) {
  if (!fs.existsSync(imagePath)) return { error: "Image file not found", fallback: true };
  const b64 = fileToBase64DataUri(imagePath);
  return callGenAiEndpoint("/api/dae/denoise", { image_base64: b64 });
}

/**
 * Runs Module 4 cGAN inpainting for identified structural design gaps.
 */
async function inpaintStructuralGap(imagePath, maskBboxPct) {
  if (!fs.existsSync(imagePath)) return { error: "Image file not found", fallback: true };
  const b64 = fileToBase64DataUri(imagePath);
  return callGenAiEndpoint("/api/gan/inpaint", { image_base64: b64, mask_bbox_pct: maskBboxPct });
}

/**
 * Runs unified damage prediction across all trained models (DAE + OpenCV + 6-Class CNN + VAE).
 */
async function analyzeStructuralDamage(imagePath, tileSize = 256, stride = 192) {
  if (!fs.existsSync(imagePath)) return { error: "Image file not found", fallback: true };
  const b64 = fileToBase64DataUri(imagePath);
  return callGenAiEndpoint("/api/analyze-damage", { image_base64: b64, tile_size: tileSize, stride });
}

/**
 * Generates Optimized Design PNG locally via Python /api/generate-optimized-design.
 */
async function generateOptimizedDesignLocal({ imagePath, componentName, failureRegions = [], remediationActions = [], projectedFoS = "Optimized" }) {
  if (!fs.existsSync(imagePath)) return { error: "Image file not found", fallback: true };
  const b64 = fileToBase64DataUri(imagePath);
  return callGenAiEndpoint("/api/generate-optimized-design", {
    image_base64: b64,
    component_name: componentName,
    failure_regions: failureRegions,
    remediation_actions: remediationActions,
    projected_fos: projectedFoS
  });
}

/**
 * Runs Module 5 Diffusion damage prompt generation.
 */
async function getDiffusionDamagePrompt(componentName, failureModes) {
  return callGenAiEndpoint("/api/diffusion/prompt", { component_name: componentName, failure_modes: failureModes });
}

module.exports = {
  checkGenAiHealth,
  preprocessBlueprint,
  classifyBlueprintComponents,
  detectStructuralAnomalies,
  denoiseBlueprint,
  inpaintStructuralGap,
  analyzeStructuralDamage,
  generateOptimizedDesignLocal,
  getDiffusionDamagePrompt
};
