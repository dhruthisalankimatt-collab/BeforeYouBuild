const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const fs = require("fs");

const {
  generateSimulationImages,
  regenerateImage,
  renderDamageSvg,
  renderOptimizedSvg,
  getImageDimensions,
  GENERATED_DIR
} = require("../server/utils/imageProvider");

test("ImageProvider: Extracts raster dimensions accurately", () => {
  // 1x1 PNG buffer
  const png1x1 = Buffer.from(
    "89504e470d0a1a0a0000000d49484452000003200000025808020000009c910b80",
    "hex"
  );
  const dims = getImageDimensions(png1x1, ".png");
  assert.equal(dims.width, 800);
  assert.equal(dims.height, 600);

  // Fallback for short/invalid buffer
  const fallback = getImageDimensions(Buffer.from([1, 2, 3]), ".png");
  assert.equal(fallback.width, 1200);
  assert.equal(fallback.height, 800);
});

test("ImageProvider: generateSimulationImages produces both SVGs on disk with correct filenames", async () => {
  const sampleImagePath = path.join(__dirname, "../public/demo/river-crossing-bridge.png");
  assert.ok(fs.existsSync(sampleImagePath), "Demo sample image must exist");

  const runId = `test_run_${Date.now()}`;
  const failureRegions = [
    { x: 30, y: 50, width: 20, height: 15, severity: "CRITICAL", title: "Pier Scour Zone" },
    { x: 60, y: 40, width: 15, height: 10, severity: "HIGH", title: "Bearing Tear" }
  ];
  const remediationActions = [
    { id: "OPT-1", target_component_or_gap: "Pier P1", recommended_specification: "Class IV Rip-Rap Armor" }
  ];

  const result = await generateSimulationImages({
    runId,
    imagePath: sampleImagePath,
    failureRegions,
    remediationActions,
    componentName: "River Crossing Bridge",
    lowestFoS: "0.88",
    projectedFoS: "1.85"
  });

  assert.equal(result.damageProvider, "svg");
  assert.equal(result.optimizedProvider, "svg");
  assert.equal(result.damageUrl, `/generated/${runId}_damage.svg`);
  assert.equal(result.optimizedUrl, `/generated/${runId}_optimized.svg`);

  // Verify files exist on disk
  const damageFile = path.join(GENERATED_DIR, `${runId}_damage.svg`);
  const optFile = path.join(GENERATED_DIR, `${runId}_optimized.svg`);

  assert.ok(fs.existsSync(damageFile), "Damage SVG file must exist on disk");
  assert.ok(fs.existsSync(optFile), "Optimized SVG file must exist on disk");

  const damageContent = fs.readFileSync(damageFile, "utf-8");
  const optContent = fs.readFileSync(optFile, "utf-8");

  assert.ok(damageContent.includes("Illustrative simulation, not an engineering analysis"));
  assert.ok(optContent.includes("Schematic of proposed changes, not to scale"));
  assert.ok(optContent.includes("Class IV Rip-Rap Armor"));

  // Cleanup test files
  try {
    fs.unlinkSync(damageFile);
    fs.unlinkSync(optFile);
  } catch (_) {}
});

test("ImageProvider: regenerateImage updates single image view on demand", async () => {
  const sampleImagePath = path.join(__dirname, "../public/demo/river-crossing-bridge.png");
  const runId = `test_regen_${Date.now()}`;

  const regenRes = await regenerateImage({
    runId,
    kind: "optimized",
    imagePath: sampleImagePath,
    failureRegions: [],
    remediationActions: [{ target_component_or_gap: "Deck", recommended_specification: "Add CFRP overlay" }],
    componentName: "Test Bridge",
    projectedFoS: "2.20"
  });

  assert.equal(regenRes.provider, "svg");
  assert.equal(regenRes.url, `/generated/${runId}_optimized.svg`);

  const filePath = path.join(GENERATED_DIR, `${runId}_optimized.svg`);
  assert.ok(fs.existsSync(filePath));
  const content = fs.readFileSync(filePath, "utf-8");
  assert.ok(content.includes("Add CFRP overlay"));

  // Cleanup
  try {
    fs.unlinkSync(filePath);
  } catch (_) {}
});
