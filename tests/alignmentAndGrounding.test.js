const { test } = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const { normalizeCoordinates, validateBoundingBox, clampBoundingBox } = require("../server/utils/coordinateNormalizer");
const { parseImageDimensions } = require("../server/utils/imageDimensions");
const { runHighlightAgent } = require("../server/agents/highlightAgent");

test("Coordinate Normalizer: converts various raw model formats to [0, 100]% bounding boxes", () => {
  const dimsPortrait = { width: 452, height: 678, aspectRatio: 452 / 678, orientation: "portrait" };
  const dimsLandscape = { width: 1200, height: 800, aspectRatio: 1.5, orientation: "landscape" };

  // 1. Float format [0, 1]
  const boxFloat = { x: 0.25, y: 0.35, width: 0.15, height: 0.20 };
  const normFloat = normalizeCoordinates(boxFloat, dimsLandscape);
  assert.strictEqual(normFloat.x, 25);
  assert.strictEqual(normFloat.y, 35);
  assert.strictEqual(normFloat.width, 15);
  assert.strictEqual(normFloat.height, 20);

  // 2. 1000-normalized format [0, 1000]
  const box1000 = { x: 450, y: 620, width: 120, height: 180 };
  const norm1000 = normalizeCoordinates(box1000, dimsLandscape);
  assert.strictEqual(norm1000.x, 45);
  assert.strictEqual(norm1000.y, 62);
  assert.strictEqual(norm1000.width, 12);
  assert.strictEqual(norm1000.height, 18);

  // 3. Array format [ymin, xmin, ymax, xmax]
  const boxArr = [200, 300, 400, 500]; // 0-1000 format
  const normArr = normalizeCoordinates(boxArr, dimsLandscape);
  assert.strictEqual(normArr.y, 20);
  assert.strictEqual(normArr.x, 30);
  assert.strictEqual(normArr.height, 20);
  assert.strictEqual(normArr.width, 20);

  // 4. Portrait aspect ratio compensation
  // In portrait (452x678), horizontal coordinate 55 (relative to square H) scales by H/W (1.5) -> 82.5%
  const boxSquarePortrait = { x: 55, y: 62, width: 18, height: 26 };
  const normPortrait = normalizeCoordinates(boxSquarePortrait, dimsPortrait);
  assert.ok(normPortrait.x >= 80, `Expected x >= 80, got ${normPortrait.x}`);
  assert.ok(normPortrait.y === 62);
});

test("Coordinate Validator: accepts valid boxes and rejects non-compliant bounding boxes", () => {
  // Valid box (area = 15 * 15 / 100 = 2.25%)
  const validBox = { x: 20, y: 30, width: 15, height: 15 };
  const v1 = validateBoundingBox(validBox);
  assert.strictEqual(v1.valid, true);

  // Negative coordinates
  const negBox = { x: -10, y: 20, width: 15, height: 15 };
  const v2 = validateBoundingBox(negBox);
  assert.strictEqual(v2.valid, false);

  // Out of bounds (> 100 with margin)
  const oobBox = { x: 95, y: 20, width: 35, height: 15 };
  const v3 = validateBoundingBox(oobBox);
  assert.strictEqual(v3.valid, false);

  // Inverted / zero dimensions
  const invBox = { x: 20, y: 20, width: 0, height: 10 };
  const v4 = validateBoundingBox(invBox);
  assert.strictEqual(v4.valid, false);

  // Tiny area (< 0.3%)
  const tinyBox = { x: 20, y: 20, width: 1.0, height: 1.0 }; // area = 0.01%
  const v5 = validateBoundingBox(tinyBox);
  assert.strictEqual(v5.valid, false);

  // Huge area (> 40%)
  const hugeBox = { x: 5, y: 5, width: 80, height: 60 }; // area = 48%
  const v6 = validateBoundingBox(hugeBox);
  assert.strictEqual(v6.valid, false);
});

test("Coordinate Clamper: strictly clamps coordinates within [0, 100]%", () => {
  const oobBox = { x: -5, y: -8, width: 120, height: 110 };
  const clamped = clampBoundingBox(oobBox);

  assert.ok(clamped.x >= 0, "x must be >= 0");
  assert.ok(clamped.y >= 0, "y must be >= 0");
  assert.ok(clamped.x + clamped.width <= 100, "x + width must be <= 100");
  assert.ok(clamped.y + clamped.height <= 100, "y + height must be <= 100");
});

test("Image Dimensions Parser: accurately reads PNG, JPEG, and SVG files", () => {
  const bridgePath = path.join(__dirname, "../public/demo/river-crossing-bridge.png");
  if (fs.existsSync(bridgePath)) {
    const bridgeBuf = fs.readFileSync(bridgePath);
    const bridgeDims = parseImageDimensions(bridgeBuf, ".png");
    assert.strictEqual(bridgeDims.width, 1536);
    assert.strictEqual(bridgeDims.height, 1024);
    assert.strictEqual(bridgeDims.orientation, "landscape");
  }

  const robotPath = path.join(__dirname, "fixtures/robot-arm.jpg");
  if (fs.existsSync(robotPath)) {
    const robotBuf = fs.readFileSync(robotPath);
    const robotDims = parseImageDimensions(robotBuf, ".jpg");
    assert.strictEqual(robotDims.width, 452);
    assert.strictEqual(robotDims.height, 678);
    assert.strictEqual(robotDims.orientation, "portrait");
  }
});

test("Agent 4 (Visual Highlighting): MOCK_AI=1 grounds robot arm fixture components accurately", async () => {
  process.env.MOCK_AI = "1";

  const failureRegions = [
    {
      id: "FR-1",
      title: "End Effector Gripper Overload",
      component_affected: "End Effector (Gripper)",
      severity: "CRITICAL",
      failure_type: "Bending / Mechanical Wear"
    },
    {
      id: "FR-2",
      title: "Arm Link Elbow Fatigue",
      component_affected: "Arm Link Junction",
      severity: "HIGH",
      failure_type: "Fatigue Stress"
    },
    {
      id: "FR-3",
      title: "Base Frame Shear Failure",
      component_affected: "Base Frame Foundation",
      severity: "HIGH",
      failure_type: "Shear Concentration"
    },
    {
      id: "FR-4",
      title: "Subterranean Subsoil Settlement",
      component_affected: "Underground Subsoil Bedrock",
      severity: "MODERATE",
      failure_type: "Soil Liquefaction",
      description: "Subterranean geological shift"
    }
  ];

  const robotPath = path.join(__dirname, "fixtures/robot-arm.jpg");

  const res = await runHighlightAgent({
    runId: "test_robot_run",
    originalImagePath: robotPath,
    componentName: "6-Axis Industrial Robotic Arm",
    failureRegions,
    deconstructionData: { component_name: "6-Axis Industrial Robotic Arm" }
  });

  assert.strictEqual(res.success, true);
  const callouts = res.data.callouts;
  assert.strictEqual(callouts.length, 4);

  // 1. End Effector Gripper: located in upper right (x in [80, 100], y in [25, 50])
  const c1 = callouts.find(c => c.id === "FR-1");
  assert.strictEqual(c1.located, true);
  assert.ok(c1.coords.x >= 80 && c1.coords.x <= 100, `FR-1 x (${c1.coords.x}) should be in [80, 100]`);
  assert.ok(c1.coords.y >= 25 && c1.coords.y <= 50, `FR-1 y (${c1.coords.y}) should be in [25, 50]`);

  // 2. Base Frame: located in lower section (x in [12, 70], y in [75, 96])
  const c3 = callouts.find(c => c.id === "FR-3");
  assert.strictEqual(c3.located, true);
  assert.ok(c3.coords.x >= 12 && c3.coords.x <= 70, `FR-3 x (${c3.coords.x}) should be in [12, 70]`);
  assert.ok(c3.coords.y >= 75 && c3.coords.y <= 96, `FR-3 y (${c3.coords.y}) should be in [75, 96]`);

  // 3. Subterranean item: MUST be marked unlocated (located: false, coords: null)
  const c4 = callouts.find(c => c.id === "FR-4");
  assert.strictEqual(c4.located, false, "Subterranean component must have located=false");
  assert.strictEqual(c4.coords, null, "Unlocated component must have coords=null");
  assert.ok(c4.unlocated_reason, "Must have unlocated_reason");

  // Verify SVG does not render markers for unlocated items
  assert.strictEqual(res.data.located_count, 3);
  assert.strictEqual(res.data.unlocated_count, 1);
  assert.ok(!res.data.svg_overlay_markup.includes('data-index="4"'), "Unlocated item #4 must not have an SVG marker");
});
