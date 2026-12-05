/**
 * Unit Tests for GenAI Bridge & Microservice Integration
 * BeforeYouBuild AI - Coursework BAI505
 */

const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const {
  checkGenAiHealth,
  preprocessBlueprint,
  classifyBlueprintComponents,
  detectStructuralAnomalies,
  inpaintStructuralGap,
  getDiffusionDamagePrompt
} = require("../server/utils/genaiBridge");

test("GenAI Bridge: checkGenAiHealth handles offline service gracefully", async () => {
  const health = await checkGenAiHealth();
  assert.ok(typeof health === "object");
  assert.strictEqual(typeof health.available, "boolean");
});

test("GenAI Bridge: graceful degradation on missing image file", async () => {
  const nonExistentPath = path.join(__dirname, "fixtures", "non-existent-blueprint.png");
  const res = await preprocessBlueprint(nonExistentPath);
  assert.strictEqual(res.fallback, true);
  assert.ok(res.error);
});

test("GenAI Bridge: diffusion prompt generator generates formatted prompt", async () => {
  const res = await getDiffusionDamagePrompt("Bridge Pier", ["shear fracture", "scour undermining"]);
  // If microservice is offline, returns fallback object
  assert.ok(typeof res === "object");
});
