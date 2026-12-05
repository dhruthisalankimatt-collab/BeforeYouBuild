const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const RUNS_DIR = path.join(__dirname, "../../data/runs");

function ensureRunsDir() {
  if (!fs.existsSync(RUNS_DIR)) {
    fs.mkdirSync(RUNS_DIR, { recursive: true });
  }
}

function generateRunId() {
  const timestamp = Date.now();
  const rand = crypto.randomBytes(3).toString("hex");
  return `run_${timestamp}_${rand}`;
}

function saveRun(runId, runData) {
  ensureRunsDir();
  const filePath = path.join(RUNS_DIR, `${runId}.json`);
  const dataWithId = {
    runId,
    id: runId,
    updatedAt: new Date().toISOString(),
    ...runData
  };
  fs.writeFileSync(filePath, JSON.stringify(dataWithId, null, 2), "utf-8");
  return dataWithId;
}

function getRun(runId) {
  ensureRunsDir();
  // Sanitize runId to prevent directory traversal
  const cleanId = String(runId).replace(/[^a-zA-Z0-9_-]/g, "");
  const filePath = path.join(RUNS_DIR, `${cleanId}.json`);
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(raw);
  } catch (err) {
    console.error(`Failed to read run ${runId}:`, err.message);
    return null;
  }
}

function updateRun(runId, updates) {
  const existing = getRun(runId) || { runId, id: runId };
  const merged = {
    ...existing,
    ...updates,
    updatedAt: new Date().toISOString()
  };
  return saveRun(runId, merged);
}

function listRuns() {
  ensureRunsDir();
  try {
    const files = fs.readdirSync(RUNS_DIR).filter(f => f.endsWith(".json"));
    const list = [];

    for (const f of files) {
      const filePath = path.join(RUNS_DIR, f);
      try {
        const content = JSON.parse(fs.readFileSync(filePath, "utf-8"));
        list.push({
          id: content.runId || content.id || path.basename(f, ".json"),
          componentName: content.componentName || "Engineering Component",
          systemType: content.systemType || "Civil / Mechanical",
          startedAt: content.startedAt || null,
          completedAt: content.completedAt || null,
          status: content.status || (content.success ? "complete" : "failed"),
          verdict: content.agents?.report?.executive_verdict?.status || "N/A",
          foS: content.agents?.structural?.structural_health_summary?.lowest_factor_of_safety || "N/A",
          failuresCount: content.agents?.highlight?.callouts?.length || 0,
          imagePath: content.imagePath || null
        });
      } catch (_) {}
    }

    // Sort by startedAt descending
    list.sort((a, b) => new Date(b.startedAt || 0) - new Date(a.startedAt || 0));
    return list;
  } catch (err) {
    console.error("Failed to list runs:", err.message);
    return [];
  }
}

module.exports = {
  generateRunId,
  saveRun,
  getRun,
  updateRun,
  listRuns,
  RUNS_DIR
};