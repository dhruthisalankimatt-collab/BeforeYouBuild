const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const fs = require("fs");

const { cleanAndParseJSON, maskKey, MODELS, getKeyPoolCount } = require("../server/utils/groqClient");
const { getKeyCandidatesForAgent, validateSchemaKeys, executeAiCall, getRetryAfterMs } = require("../server/utils/aiCall");
const { saveRun, getRun, listRuns, updateRun, generateRunId } = require("../server/utils/runStore");
const { renderDamageSvg, renderOptimizedSvg, getImageDimensions } = require("../server/utils/imageProvider");

test("1. cleanAndParseJSON parses pure JSON, markdown fenced blocks, and recovers from trailing commas", () => {
  // Pure JSON
  const pure = cleanAndParseJSON('{"system_type": "Bridge", "elements": [1, 2, 3]}');
  assert.equal(pure.system_type, "Bridge");
  assert.equal(pure.elements.length, 3);

  // Markdown code fencing
  const fenced = cleanAndParseJSON('```json\n{"status": "PASS", "score": 95}\n```');
  assert.equal(fenced.status, "PASS");
  assert.equal(fenced.score, 95);

  // Text with conversational preamble and trailing commas
  const conversational = cleanAndParseJSON(
    'Here is your structural report:\n```json\n{\n  "verdict": "CONDITIONAL",\n  "gaps": ["GAP-1", "GAP-2",],\n}\n```\nHope this helps!'
  );
  assert.equal(conversational.verdict, "CONDITIONAL");
  assert.equal(conversational.gaps.length, 2);

  // Bad text returns parseError
  const bad = cleanAndParseJSON("Not a json at all");
  assert.ok(bad.parseError);
});

test("2. Key masking protects secret keys strictly (first 4 chars + '...')", () => {
  const masked1 = maskKey("gsk_1234567890abcdefghijklmnop");
  assert.ok(masked1.startsWith("gsk_..."));
  assert.ok(!masked1.includes("1234567890"));

  const maskedShort = maskKey("gsk_abc");
  assert.equal(maskedShort, "gsk_...");

  assert.equal(maskKey(null), "None");
});

test("3. getKeyCandidatesForAgent respects strict priority ordering without duplicates", () => {
  process.env.GROQ_API_KEY = "gsk_env_default_key_00000000";
  process.env.GROQ_API_KEYS = "gsk_pool_1,gsk_pool_2,gsk_pool_3";
  process.env.GROQ_API_KEY_AGENT_2 = "gsk_dedicated_agent_2";

  const customKeys = {
    agent_2: "gsk_custom_agent_2",
    pool: ["gsk_custom_pool_a", "gsk_custom_pool_b"],
    default: "gsk_custom_default"
  };

  const candidates = getKeyCandidatesForAgent(2, customKeys);
  assert.ok(candidates.length > 0);

  // First priority should be custom key for agent 2
  assert.equal(candidates[0].key, "gsk_custom_agent_2");
  assert.equal(candidates[0].source, "Custom Key for Agent 2");

  // Second candidate should be dedicated env key
  assert.equal(candidates[1].key, "gsk_dedicated_agent_2");

  // Custom pool keys (starting at (2-1)%2 = index 1 -> pool_b, then pool_a)
  assert.equal(candidates[2].key, "gsk_custom_pool_b");
  assert.equal(candidates[3].key, "gsk_custom_pool_a");

  // Verify no duplicate keys
  const keysOnly = candidates.map(c => c.key);
  const uniqueKeys = new Set(keysOnly);
  assert.equal(keysOnly.length, uniqueKeys.size);
});

test("4. validateSchemaKeys correctly identifies present and missing top-level keys", () => {
  const validData = {
    structural_elements: [{ id: 1 }],
    fasteners_and_connections: [{ id: 2 }]
  };
  const resValid = validateSchemaKeys(validData, ["structural_elements", "fasteners_and_connections"]);
  assert.equal(resValid.valid, true);
  assert.equal(resValid.missing.length, 0);

  const missingData = {
    structural_elements: [{ id: 1 }]
  };
  const resMissing = validateSchemaKeys(missingData, ["structural_elements", "fasteners_and_connections"]);
  assert.equal(resMissing.valid, false);
  assert.deepEqual(resMissing.missing, ["fasteners_and_connections"]);
});

test("5. executeAiCall fails over across keys on simulated 429/401 and succeeds on backup key", async () => {
  const customKeys = {
    agent_1: "gsk_key_failing_429",
    pool: ["gsk_key_success_backup"]
  };

  let attempts = [];

  const mockClientFactory = (apiKey) => ({
    chat: {
      completions: {
        create: async (params) => {
          attempts.push(apiKey);
          if (apiKey === "gsk_key_failing_429") {
            const err = new Error("Rate limit reached (429)");
            err.status = 429;
            err.headers = { "retry-after": "0.1" };
            throw err;
          }
          return {
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    structural_elements: [{ id: "elem-1" }],
                    fasteners_and_connections: [{ id: "fast-1" }]
                  })
                }
              }
            ]
          };
        }
      }
    }
  });

  const progressEvents = [];
  const result = await executeAiCall({
    agentIndex: 1,
    agentName: "Vision Agent",
    messages: [{ role: "user", content: "Test prompt" }],
    requiredKeys: ["structural_elements", "fasteners_and_connections"],
    customKeys,
    clientFactory: mockClientFactory,
    onProgress: (p) => progressEvents.push(p)
  });

  assert.equal(result.success, true);
  assert.equal(result.data.structural_elements.length, 1);
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0], "gsk_key_failing_429");
  assert.equal(attempts[1], "gsk_key_success_backup");

  // Verify retry event was emitted
  const retries = progressEvents.filter(p => p.status === "retrying");
  assert.ok(retries.length > 0);
  assert.ok(retries[0].details.message.includes("Rate limited"));
});

test("6. Model configuration returns valid defaults and honors environment overrides", () => {
  delete process.env.GROQ_VISION_MODEL;
  delete process.env.GROQ_REASONING_MODEL;
  delete process.env.GROQ_REASONING_FAST_MODEL;

  assert.equal(MODELS.VISION_PRIMARY, "qwen/qwen3.8-27b");
  assert.equal(MODELS.REASONING_PRIMARY, "openai/gpt-oss-120b");
  assert.equal(MODELS.REASONING_FAST, "openai/gpt-oss-20b");

  process.env.GROQ_VISION_MODEL = "test/vision-override";
  assert.equal(MODELS.VISION_PRIMARY, "test/vision-override");
  delete process.env.GROQ_VISION_MODEL;
});

test("7. Severity filtering correctly separates CRITICAL, HIGH, MODERATE vs LOW", () => {
  const callouts = [
    { index: 1, severity: "CRITICAL", title: "Pier Scour" },
    { index: 2, severity: "HIGH", title: "Bending Yield" },
    { index: 3, severity: "MODERATE", title: "Shear Web" },
    { index: 4, severity: "LOW", title: "Abutment Drain" }
  ];

  const severe = callouts.filter(c => c.severity !== "LOW");
  const low = callouts.filter(c => c.severity === "LOW");

  assert.equal(severe.length, 3);
  assert.equal(low.length, 1);
  assert.equal(low[0].title, "Abutment Drain");
});

test("8. Run store save, load, list, update and ID generation work reliably", () => {
  const runId = generateRunId();
  assert.ok(runId.startsWith("run_"));

  const initialData = {
    componentName: "Test Truss",
    systemType: "Civil Structure",
    status: "running",
    startedAt: new Date().toISOString()
  };

  saveRun(runId, initialData);

  const loaded = getRun(runId);
  assert.ok(loaded);
  assert.equal(loaded.componentName, "Test Truss");
  assert.equal(loaded.status, "running");

  updateRun(runId, { status: "complete", foS: 1.85 });
  const updated = getRun(runId);
  assert.equal(updated.status, "complete");
  assert.equal(updated.foS, 1.85);

  const runs = listRuns();
  assert.ok(runs.some(r => r.id === runId));
});

test("9. SVG renderers produce valid SVG with required disclaimers and embedded base layer", () => {
  const fakeBuffer = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const failureRegions = [
    { x: 30, y: 40, width: 20, height: 15, severity: "CRITICAL", title: "Shear Crack" }
  ];
  const remediationActions = [
    { target_component_or_gap: "Web", recommended_specification: "12mm Stiffener" }
  ];

  // Damage SVG
  const damageSvg = renderDamageSvg({
    imageBuffer: fakeBuffer,
    mimeType: "image/png",
    width: 800,
    height: 600,
    failureRegions,
    componentName: "Test Truss",
    lowestFoS: "0.95"
  });

  assert.ok(damageSvg.includes("<svg"));
  assert.ok(damageSvg.includes("</svg>"));
  assert.ok(damageSvg.includes("data:image/png;base64,"));
  assert.ok(damageSvg.includes("Illustrative simulation, not an engineering analysis"));
  assert.ok(damageSvg.includes("AI DAMAGE SIMULATION"));

  // Optimized SVG
  const optSvg = renderOptimizedSvg({
    imageBuffer: fakeBuffer,
    mimeType: "image/png",
    width: 800,
    height: 600,
    failureRegions,
    remediationActions,
    componentName: "Test Truss",
    projectedFoS: "2.10"
  });

  assert.ok(optSvg.includes("<svg"));
  assert.ok(optSvg.includes("</svg>"));
  assert.ok(optSvg.includes("Schematic of proposed changes, not to scale"));
  assert.ok(optSvg.includes("PROPOSED OPTIMIZED DESIGN"));
  assert.ok(optSvg.includes("REMEDIATION SCHEDULE"));
});
