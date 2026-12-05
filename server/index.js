const express = require("express");
const cors = require("cors");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
require("dotenv").config();

const { runMultiAgentPipeline, resumeMultiAgentPipeline } = require("./orchestrator");
const {
  maskKey,
  MODELS,
  getKeyPoolCount,
  checkModelAvailability,
  getCachedModelStatus
} = require("./utils/groqClient");
const { listRuns, getRun, saveRun, updateRun, generateRunId } = require("./utils/runStore");
const { regenerateImage } = require("./utils/imageProvider");
const {
  checkGenAiHealth,
  preprocessBlueprint,
  classifyBlueprintComponents,
  detectStructuralAnomalies,
  inpaintStructuralGap,
  analyzeStructuralDamage,
  getDiffusionDamagePrompt
} = require("./utils/genaiBridge");
const { Groq } = require("groq-sdk");

const app = express();
const PORT = process.env.PORT || 3000;

// Security: CORS restricted to same-origin / loopback in local dev
const allowedOrigins = [
  `http://localhost:${PORT}`,
  `http://127.0.0.1:${PORT}`,
  `http://[::1]:${PORT}`
];

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (e.g. mobile apps, curl, same-origin browser navigations)
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    // Same host origin check
    try {
      const u = new URL(origin);
      if (u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "::1") {
        return callback(null, true);
      }
    } catch (_) {}
    return callback(new Error("CORS policy violation: remote cross-origin requests are blocked."));
  }
}));

app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true, limit: "5mb" }));

// Upload and Generated directories
const uploadDir = path.join(__dirname, "../public/uploads");
const generatedDir = path.join(__dirname, "../public/generated");
const demoDir = path.join(__dirname, "../public/demo");

[uploadDir, generatedDir, demoDir].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Security headers for uploaded and generated content
const secureStaticOptions = {
  setHeaders: (res, filePath) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    // Restrictive CSP: uploaded SVGs cannot execute inline scripts or external resources
    if (filePath.endsWith(".svg")) {
      res.setHeader("Content-Type", "image/svg+xml");
      res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    }
  }
};

app.use("/uploads", express.static(uploadDir, secureStaticOptions));
app.use("/generated", express.static(generatedDir, secureStaticOptions));
app.use("/demo", express.static(demoDir, secureStaticOptions));

// Serve remaining static assets
app.use(express.static(path.join(__dirname, "../public")));

// File Signature Validation
function validateImageSignature(filePath, originalname) {
  try {
    const buffer = fs.readFileSync(filePath);
    if (!buffer || buffer.length < 4) return false;

    const ext = path.extname(originalname).toLowerCase();

    // PNG
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) {
      return ext === ".png";
    }
    // JPEG
    if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) {
      return ext === ".jpg" || ext === ".jpeg";
    }
    // GIF
    if (buffer.slice(0, 3).toString("ascii") === "GIF") {
      return ext === ".gif";
    }
    // WEBP (RIFF....WEBP)
    if (buffer.length >= 12 && buffer.slice(0, 4).toString("ascii") === "RIFF" && buffer.slice(8, 12).toString("ascii") === "WEBP") {
      return ext === ".webp";
    }
    // SVG (text starting with <xml or <svg)
    if (ext === ".svg") {
      const start = buffer.slice(0, 100).toString("utf-8").trim().toLowerCase();
      return start.includes("<svg") || start.includes("<?xml");
    }
    return false;
  } catch (_) {
    return false;
  }
}

// Multer Storage & Validation
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const basename = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, "_");
    cb(null, `${Date.now()}_${basename}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 35 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = /\.(png|jpg|jpeg|webp|gif|svg)$/i;
    if (allowed.test(path.extname(file.originalname))) {
      cb(null, true);
    } else {
      cb(new Error("Unsupported file format. Please upload PNG, JPG, JPEG, WEBP, or SVG."));
    }
  }
});

// Loopback Guard Helper: Protect sensitive key-saving endpoints
function requireLoopback(req, res, next) {
  if (process.env.ALLOW_REMOTE_KEY_SAVE === "1") {
    return next();
  }
  const ip = req.ip || req.connection.remoteAddress || "";
  const isLoopback =
    ip === "127.0.0.1" ||
    ip === "::1" ||
    ip === "::ffff:127.0.0.1" ||
    req.hostname === "localhost" ||
    req.hostname === "127.0.0.1";

  if (!isLoopback) {
    return res.status(403).json({
      error: "Forbidden: API key modification is restricted to local requests from localhost."
    });
  }
  next();
}

// Helper to extract custom keys from request body
function parseRequestKeys(body) {
  let customKeys = {};
  if (body.customKeys) {
    try {
      customKeys = typeof body.customKeys === "string" ? JSON.parse(body.customKeys) : body.customKeys;
    } catch (e) {
      console.warn("Failed to parse customKeys JSON:", e.message);
    }
  }
  for (let i = 1; i <= 6; i++) {
    if (body[`agent_${i}_key`]) {
      customKeys[`agent_${i}`] = body[`agent_${i}_key`].trim();
    }
  }
  if (body.groqApiKey) {
    customKeys.default = body.groqApiKey.trim();
  }
  if (body.keyPool) {
    customKeys.pool = body.keyPool.split(/[\r\n,]+/).map(k => k.trim()).filter(Boolean);
  }
  return customKeys;
}

// Optional upload TTL cleanup (default 0 = disabled)
function cleanExpiredUploads() {
  const ttlHours = parseFloat(process.env.UPLOAD_TTL_HOURS) || 0;
  if (ttlHours <= 0) return;
  const maxAgeMs = ttlHours * 60 * 60 * 1000;
  const now = Date.now();

  try {
    const files = fs.readdirSync(uploadDir);
    files.forEach(f => {
      const fullPath = path.join(uploadDir, f);
      try {
        const stat = fs.statSync(fullPath);
        if (now - stat.mtimeMs > maxAgeMs) {
          fs.unlinkSync(fullPath);
        }
      } catch (_) {}
    });
  } catch (_) {}
}

// ----------------------------------------------------------------
// API ROUTES
// ----------------------------------------------------------------

// Health & Config Check
app.get("/api/status", async (req, res) => {
  const hasDefaultKey = !!(process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim());
  const agentKeys = {};
  for (let i = 1; i <= 6; i++) {
    const k = process.env[`GROQ_API_KEY_AGENT_${i}`];
    agentKeys[`agent_${i}`] = k ? maskKey(k) : null;
  }
  const poolCount = getKeyPoolCount();
  const hasPool = poolCount > 0;
  const modelStatus = getCachedModelStatus();

  res.json({
    status: "online",
    groqConfigured: hasDefaultKey || hasPool || Object.values(agentKeys).some(Boolean),
    defaultKeyMasked: hasDefaultKey ? maskKey(process.env.GROQ_API_KEY) : null,
    agentKeys,
    hasPool,
    poolCount,
    configuredModels: {
      vision: MODELS.VISION_PRIMARY,
      reasoning: MODELS.REASONING_PRIMARY,
      reasoningFast: MODELS.REASONING_FAST
    },
    modelStatus,
    mockAi: process.env.MOCK_AI === "1",
    port: PORT,
    timestamp: new Date().toISOString()
  });
});

// Test configured keys with a lightweight Groq call
app.post("/api/test-keys", requireLoopback, async (req, res) => {
  const results = [];
  const testKey = async (rawKey, source) => {
    if (!rawKey) return;
    const key = rawKey.trim();
    if (!key) return;
    const masked = maskKey(key);
    try {
      const client = new Groq({ apiKey: key, timeout: 5000 });
      await client.models.list();
      results.push({ key: masked, source, ok: true, status: "Active" });
    } catch (err) {
      results.push({ key: masked, source, ok: false, error: err.message });
    }
  };

  if (process.env.GROQ_API_KEY) {
    await testKey(process.env.GROQ_API_KEY, "Default GROQ_API_KEY");
  }

  for (let i = 1; i <= 6; i++) {
    const k = process.env[`GROQ_API_KEY_AGENT_${i}`];
    if (k) await testKey(k, `Agent #${i} Key`);
  }

  const pool = (process.env.GROQ_API_KEYS || "").split(/[\r\n,]+/).map(k => k.trim()).filter(Boolean);
  for (let i = 0; i < pool.length; i++) {
    await testKey(pool[i], `Pool Key #${i + 1}`);
  }

  res.json({
    totalTested: results.length,
    activeCount: results.filter(r => r.ok).length,
    results
  });
});

// Save or Update API Keys
app.post("/api/save-keys", requireLoopback, (req, res) => {
  const { defaultKey, keyPool, agentKeys } = req.body;

  const envPath = path.join(__dirname, "../.env");
  let envLines = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf-8").split("\n") : [];
  const envMap = {};

  envLines.forEach(line => {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith("#")) {
      const idx = trimmed.indexOf("=");
      if (idx !== -1) {
        envMap[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
      }
    }
  });

  if (defaultKey !== undefined) {
    envMap["GROQ_API_KEY"] = defaultKey.trim();
    process.env.GROQ_API_KEY = defaultKey.trim();
  }

  if (keyPool !== undefined) {
    const poolClean = keyPool.split(/[\r\n,]+/).map(k => k.trim()).filter(Boolean).join(",");
    envMap["GROQ_API_KEYS"] = poolClean;
    process.env.GROQ_API_KEYS = poolClean;
  }

  if (agentKeys && typeof agentKeys === "object") {
    for (let i = 1; i <= 6; i++) {
      const k = agentKeys[`agent_${i}`];
      if (k !== undefined) {
        envMap[`GROQ_API_KEY_AGENT_${i}`] = k.trim();
        process.env[`GROQ_API_KEY_AGENT_${i}`] = k.trim();
      }
    }
  }

  let newContent = "# BeforeYouBuild AI - Environment Variables\n";
  newContent += `PORT=${process.env.PORT || 3000}\n`;
  for (const [key, val] of Object.entries(envMap)) {
    if (key !== "PORT") {
      newContent += `${key}=${val}\n`;
    }
  }

  fs.writeFileSync(envPath, newContent);
  console.log("API Keys updated successfully in .env (masked confirmation).");
  res.json({ success: true, message: "API Keys saved and applied successfully." });
});

// Backward compatible single key save
app.post("/api/save-key", requireLoopback, (req, res) => {
  const { groqApiKey } = req.body;
  if (!groqApiKey || !groqApiKey.trim()) {
    return res.status(400).json({ error: "API key cannot be empty." });
  }

  process.env.GROQ_API_KEY = groqApiKey.trim();
  const envPath = path.join(__dirname, "../.env");
  let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf-8") : "";

  if (envContent.includes("GROQ_API_KEY=")) {
    envContent = envContent.replace(/GROQ_API_KEY=.*/g, `GROQ_API_KEY=${groqApiKey.trim()}`);
  } else {
    envContent += `\nGROQ_API_KEY=${groqApiKey.trim()}\n`;
  }

  fs.writeFileSync(envPath, envContent.trim() + "\n");
  res.json({ success: true, message: "Groq API Key saved successfully." });
});

// Run History List
app.get("/api/runs", (req, res) => {
  const runs = listRuns();
  res.json({ runs });
});

// Single Run Detail
app.get("/api/runs/:id", (req, res) => {
  const run = getRun(req.params.id);
  if (!run) {
    return res.status(404).json({ error: `Run "${req.params.id}" not found.` });
  }
  res.json({ run });
});

// Resume Incomplete Run
app.post("/api/runs/:id/resume", async (req, res) => {
  try {
    const runId = req.params.id;
    const customKeys = parseRequestKeys(req.body);
    const results = await resumeMultiAgentPipeline({
      runId,
      customKeys,
      onProgress: (p) => console.log(`[Resume ${p.step}] ${p.agentName}: ${p.status}`)
    });
    res.json({ success: true, runId, results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Regenerate Image Endpoint
app.post("/api/runs/:id/image", async (req, res) => {
  try {
    const runId = req.params.id;
    const { kind } = req.body;
    const run = getRun(runId);
    if (!run) {
      return res.status(404).json({ error: "Run not found." });
    }

    const failureRegions = run.agents?.structural?.failure_regions_coordinates || [];
    const remediationActions = run.agents?.optimization?.remediation_actions || [];

    const result = await regenerateImage({
      runId,
      kind: kind === "optimized" ? "optimized" : "damage",
      imagePath: run.imagePath,
      failureRegions,
      remediationActions,
      componentName: run.componentName,
      lowestFoS: run.agents?.structural?.structural_health_summary?.lowest_factor_of_safety,
      projectedFoS: run.agents?.optimization?.predicted_performance_after_optimization?.projected_overall_fos,
      deconstructionData: run.agents?.vision,
      structuralData: run.agents?.structural,
      optimizationData: run.agents?.optimization
    });

    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Pre-recorded Demo Endpoint
app.get("/api/demo", (req, res) => {
  const demoPath = path.join(__dirname, "fixtures/demoFixture.json");
  if (fs.existsSync(demoPath)) {
    const data = JSON.parse(fs.readFileSync(demoPath, "utf-8"));
    res.json(data);
  } else {
    res.status(404).json({ error: "Demo fixture not found." });
  }
});

// Run Multi-Agent Analysis (Standard JSON Endpoint)
app.post("/api/analyze", upload.single("image"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No design diagram or image uploaded." });
    }

    // Validate signature
    if (!validateImageSignature(req.file.path, req.file.originalname)) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({
        error: "File content does not match image extension. Please upload a valid PNG, JPG, or WEBP image."
      });
    }

    const imagePath = req.file.path;
    const componentName = (req.body.componentName || "").slice(0, 150);
    const systemType = (req.body.systemType || "Civil Structure / Bridge / Truss").slice(0, 100);
    const applicationNotes = (req.body.applicationNotes || "").slice(0, 2000);
    const customKeys = parseRequestKeys(req.body);

    const results = await runMultiAgentPipeline({
      imagePath,
      componentName,
      systemType,
      applicationNotes,
      customKeys,
      onProgress: (progress) => {
        console.log(`[Agent ${progress.step}] ${progress.agentName}: ${progress.status}`);
      }
    });

    res.json({
      success: true,
      runId: results.runId,
      filename: req.file.filename,
      imageUrl: `/uploads/${req.file.filename}`,
      results
    });
  } catch (err) {
    console.error("API Analysis Error:", err);
    res.status(500).json({
      success: false,
      error: err.message
    });
  }
});

// Server-Sent Events (SSE) Streaming Analysis
app.post("/api/analyze-stream", upload.single("image"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No design diagram or image uploaded." });
  }

  // Validate signature
  if (!validateImageSignature(req.file.path, req.file.originalname)) {
    fs.unlinkSync(req.file.path);
    return res.status(400).json({
      error: "File content does not match image extension. Please upload a valid PNG, JPG, or WEBP image."
    });
  }

  const imagePath = req.file.path;
  const componentName = (req.body.componentName || "").slice(0, 150);
  const systemType = (req.body.systemType || "Civil Structure / Bridge / Truss").slice(0, 100);
  const applicationNotes = (req.body.applicationNotes || "").slice(0, 2000);
  const customKeys = parseRequestKeys(req.body);
  const runId = generateRunId();

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const sendEvent = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent("start", {
    message: "Multi-Agent Simulation Pipeline Initialized",
    runId,
    filename: req.file.filename,
    imageUrl: `/uploads/${req.file.filename}`
  });

  try {
    const results = await runMultiAgentPipeline({
      runId,
      imagePath,
      componentName,
      systemType,
      applicationNotes,
      customKeys,
      onProgress: (progress) => {
        if (progress.status === "partial") {
          sendEvent("partial", {
            runId,
            step: progress.step,
            agent: progress.details?.agent,
            data: progress.details?.data
          });
        } else if (progress.status === "image") {
          sendEvent("image", {
            runId,
            ...progress.details
          });
        } else if (progress.status === "agent-failed") {
          sendEvent("agent-failed", {
            runId,
            step: progress.step,
            agentName: progress.agentName,
            error: progress.details?.error
          });
        } else {
          sendEvent("progress", progress);
        }
      }
    });

    sendEvent("complete", {
      success: true,
      runId,
      filename: req.file.filename,
      imageUrl: `/uploads/${req.file.filename}`,
      results
    });
    res.end();
  } catch (err) {
    console.error("Stream Pipeline Error:", err);
    sendEvent("error", { error: err.message, runId });
    res.end();
  }
});

// ----------------------------------------------------------------
// GENAI MICROSERVICE (BAI505) API PROXY ROUTES
// ----------------------------------------------------------------

app.get("/api/genai/status", async (req, res) => {
  const health = await checkGenAiHealth();
  res.json(health);
});

app.post("/api/genai/analyze-damage", async (req, res) => {
  const { runId, imagePath, tileSize, stride } = req.body;
  let targetPath = imagePath;
  if (runId) {
    const run = getRun(runId);
    if (run) targetPath = run.imagePath;
  }
  if (!targetPath) return res.status(400).json({ error: "Missing runId or imagePath" });
  const result = await analyzeStructuralDamage(targetPath, tileSize, stride);
  res.json(result);
});

app.post("/api/genai/preprocess", async (req, res) => {
  const { runId, imagePath } = req.body;
  let targetPath = imagePath;
  if (runId) {
    const run = getRun(runId);
    if (run) targetPath = run.imagePath;
  }
  if (!targetPath) return res.status(400).json({ error: "Missing runId or imagePath" });
  const result = await preprocessBlueprint(targetPath);
  res.json(result);
});

app.post("/api/genai/classify", async (req, res) => {
  const { runId, imagePath, tileSize, stride } = req.body;
  let targetPath = imagePath;
  if (runId) {
    const run = getRun(runId);
    if (run) targetPath = run.imagePath;
  }
  if (!targetPath) return res.status(400).json({ error: "Missing runId or imagePath" });
  const result = await classifyBlueprintComponents(targetPath, tileSize, stride);
  res.json(result);
});

app.post("/api/genai/anomaly", async (req, res) => {
  const { runId, imagePath } = req.body;
  let targetPath = imagePath;
  if (runId) {
    const run = getRun(runId);
    if (run) targetPath = run.imagePath;
  }
  if (!targetPath) return res.status(400).json({ error: "Missing runId or imagePath" });
  const result = await detectStructuralAnomalies(targetPath);
  res.json(result);
});

app.post("/api/genai/inpaint", async (req, res) => {
  const { runId, imagePath, maskBbox } = req.body;
  let targetPath = imagePath;
  if (runId) {
    const run = getRun(runId);
    if (run) targetPath = run.imagePath;
  }
  if (!targetPath) return res.status(400).json({ error: "Missing runId or imagePath" });
  const result = await inpaintStructuralGap(targetPath, maskBbox);
  res.json(result);
});

app.post("/api/genai/diffusion/prompt", async (req, res) => {
  const { componentName, failureModes } = req.body;
  const result = await getDiffusionDamagePrompt(componentName, failureModes);
  res.json(result);
});

// Error handling middleware for Multer and other errors
app.use((err, req, res, next) => {
  console.error("Express Error:", err.message);
  if (err.name === "MulterError") {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({ error: "File exceeds 35 MB size limit." });
    }
  }
  res.status(500).json({ error: err.message || "An unexpected server error occurred." });
});

// Startup sequence
if (require.main === module) {
  app.listen(PORT, async () => {
    console.log(`====================================================`);
    console.log(`BeforeYouBuild AI Platform running at:`);
    console.log(`http://localhost:${PORT}`);
    console.log(`====================================================`);

    cleanExpiredUploads();

    // Query and cache model status on startup
    try {
      await checkModelAvailability();
    } catch (_) {}
  });
}

module.exports = app;