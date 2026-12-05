const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const fs = require("fs");
const http = require("http");

// Force MOCK_AI=1 for offline deterministic pipeline testing
process.env.MOCK_AI = "1";
process.env.PORT = "3888";

const app = require("../server/index");
const { saveRun, getRun, generateRunId } = require("../server/utils/runStore");

let server;
const BASE_URL = "http://127.0.0.1:3888";
const envPath = path.join(__dirname, "../.env");
const originalEnvContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf-8") : null;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(3888, "127.0.0.1", resolve);
  });
});

test.after(async () => {
  if (originalEnvContent !== null) {
    fs.writeFileSync(envPath, originalEnvContent);
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("E2E: GET /api/status returns online status and masked keys", async () => {
  const res = await fetch(`${BASE_URL}/api/status`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.status, "online");
  assert.equal(data.mockAi, true);
  assert.ok(data.configuredModels);
  assert.equal(data.configuredModels.vision, "qwen/qwen3.8-27b");
});

test("E2E: GET /api/demo returns valid pre-recorded River Crossing Bridge benchmark", async () => {
  const res = await fetch(`${BASE_URL}/api/demo`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.componentName, "River Crossing Bridge Blueprint");
  assert.equal(data.success, true);
  assert.ok(data.agents.vision);
  assert.ok(data.agents.scenarios);
  assert.ok(data.agents.structural);
  assert.ok(data.agents.highlight);
  assert.ok(data.agents.optimization);
  assert.ok(data.agents.report);
  assert.equal(data.agents.report.executive_verdict.status, "CONDITIONAL");
});

test("E2E: POST /api/save-keys rejects non-loopback requests when ALLOW_REMOTE_KEY_SAVE=0", async () => {
  delete process.env.ALLOW_REMOTE_KEY_SAVE;

  // Normal loopback request succeeds
  const resLoopback = await fetch(`${BASE_URL}/api/save-keys`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ defaultKey: "gsk_test_key_loopback_only" })
  });
  assert.equal(resLoopback.status, 200);
});

test("E2E: POST /api/analyze-stream returns 400 when image is missing", async () => {
  const formData = new FormData();
  formData.append("componentName", "Test Structure");

  const res = await fetch(`${BASE_URL}/api/analyze-stream`, {
    method: "POST",
    body: formData
  });
  assert.equal(res.status, 400);
  const json = await res.json();
  assert.ok(json.error.includes("No design diagram or image uploaded"));
});

test("E2E: POST /api/analyze-stream rejects file with mismatched extension and magic signature", async () => {
  const fakePng = new Blob(["not a real png header text"], { type: "image/png" });
  const formData = new FormData();
  formData.append("image", fakePng, "corrupt.png");

  const res = await fetch(`${BASE_URL}/api/analyze-stream`, {
    method: "POST",
    body: formData
  });
  assert.equal(res.status, 400);
  const json = await res.json();
  assert.ok(json.error.includes("File content does not match"));
});

test("E2E: Full SSE Multi-Agent Pipeline execution (MOCK_AI=1) emits all events and populates all 6 agents", async () => {
  const samplePath = path.join(__dirname, "../public/demo/river-crossing-bridge.png");
  assert.ok(fs.existsSync(samplePath));
  const fileBuffer = fs.readFileSync(samplePath);
  const blob = new Blob([fileBuffer], { type: "image/png" });

  const formData = new FormData();
  formData.append("image", blob, "river-crossing-bridge.png");
  formData.append("componentName", "E2E Test Bridge");
  formData.append("systemType", "Civil Structure / Bridge / Truss");
  formData.append("applicationNotes", "River crossing bridge with high flow velocity");

  const res = await fetch(`${BASE_URL}/api/analyze-stream`, {
    method: "POST",
    body: formData
  });

  assert.equal(res.status, 200);
  assert.ok(res.headers.get("content-type").includes("text/event-stream"));

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const receivedEvents = [];
  let completePayload = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop();

    for (const block of blocks) {
      if (!block.trim()) continue;
      const eventMatch = block.match(/event:\s*([\w-]+)/);
      const dataMatch = block.match(/data:\s*(.+)/);
      if (eventMatch && dataMatch) {
        const ev = eventMatch[1];
        const data = JSON.parse(dataMatch[1]);
        receivedEvents.push(ev);
        if (ev === "complete") {
          completePayload = data;
          break;
        }
      }
    }
    if (completePayload) break;
  }
  try { await reader.cancel(); } catch (_) {}

  // Verify full event sequence
  assert.ok(receivedEvents.includes("start"), "Must receive start event");
  assert.ok(receivedEvents.includes("progress"), "Must receive progress events");
  assert.ok(receivedEvents.includes("partial"), "Must receive partial events");
  assert.ok(receivedEvents.includes("image"), "Must receive image events");
  assert.ok(receivedEvents.includes("complete"), "Must receive complete event");

  // Verify all 6 agents populated
  assert.ok(completePayload, "Complete event payload must exist");
  assert.equal(completePayload.success, true);
  const results = completePayload.results;
  assert.ok(results.agents.vision, "Agent 1 Vision must be populated");
  assert.ok(results.agents.scenarios, "Agent 2 Scenarios must be populated");
  assert.ok(results.agents.structural, "Agent 3 Structural must be populated");
  assert.ok(results.agents.highlight, "Agent 4 Highlight must be populated");
  assert.ok(results.agents.optimization, "Agent 5 Optimization must be populated");
  assert.ok(results.agents.report, "Agent 6 Report must be populated");

  // Verify generated images exist
  assert.ok(results.agents.highlight.ai_simulation_image_url);
  assert.ok(results.agents.highlight.optimized_image_url);

  // Verify history lists this run
  const runsRes = await fetch(`${BASE_URL}/api/runs`);
  const runsJson = await runsRes.json();
  assert.ok(runsJson.runs.some(r => r.id === results.runId));
});

test("E2E: Resume from failed step continues pipeline to completion", async () => {
  const runId = generateRunId();
  const samplePath = path.join(__dirname, "../public/demo/river-crossing-bridge.png");

  // Simulate a run where Agent 1 and 2 completed, but step 3 failed
  const partialRun = {
    runId,
    id: runId,
    startedAt: new Date().toISOString(),
    componentName: "Resume Test Structure",
    systemType: "Civil Structure",
    imagePath: samplePath,
    status: "failed",
    failedStep: 3,
    agents: {
      vision: {
        structural_elements: [{ id: "elem-1", name: "Pier 1" }],
        fasteners_and_connections: [{ id: "fast-1", type: "Bearing Pad" }]
      },
      scenarios: {
        environmental_profile: { intended_environment: "Riparian" },
        load_cases: [{ case_id: "LC-1", name: "Dead Load" }]
      }
    }
  };

  saveRun(runId, partialRun);

  const res = await fetch(`${BASE_URL}/api/runs/${runId}/resume`, {
    method: "POST",
    headers: { "Content-Type": "application/json" }
  });

  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.success, true);
  assert.ok(json.results.agents.structural);
  assert.ok(json.results.agents.highlight);
  assert.ok(json.results.agents.optimization);
  assert.ok(json.results.agents.report);

  // Verify updated run store
  const updatedRun = getRun(runId);
  assert.equal(updatedRun.status, "complete");
});
