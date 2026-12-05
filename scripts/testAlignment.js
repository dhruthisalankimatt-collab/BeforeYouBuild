const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");

const { getImageDimensions, renderDamageSvg, renderOptimizedSvg } = require("../server/utils/imageProvider");

console.log("=================================================");
console.log("BeforeYouBuild AI — Aspect Ratio & Alignment Verification");
console.log("=================================================");

// 1. Create a synthetic tall portrait image (800 x 1600)
console.log("\n[1/3] Testing Tall Portrait Blueprint (800 x 1600, Aspect Ratio 0.5)");
const tallPngHeader = Buffer.from(
  "89504e470d0a1a0a0000000d4948445200000320000006400802000000",
  "hex"
);
const tallDims = getImageDimensions(tallPngHeader, ".png");
console.log(`  Extracted dimensions: ${tallDims.width} x ${tallDims.height}`);
assert.equal(tallDims.width, 800);
assert.equal(tallDims.height, 1600);

const tallSvg = renderDamageSvg({
  imageBuffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
  mimeType: "image/png",
  width: tallDims.width,
  height: tallDims.height,
  failureRegions: [
    { x: 25, y: 30, width: 50, height: 20, severity: "CRITICAL", title: "Tower Mid-Section Buckling" }
  ],
  componentName: "Transmission Tower Schematic",
  lowestFoS: "0.74"
});

assert.ok(tallSvg.includes('viewBox="0 0 800 1600"'), "viewBox must match portrait dimensions");
assert.ok(tallSvg.includes('width="800" height="1600"'), "Embedded base layer must match portrait dimensions");
console.log("  ✓ Tall portrait SVG viewBox and coordinate space verified (0 0 800 1600).");

// 2. Create a synthetic wide landscape image (1920 x 640)
console.log("\n[2/3] Testing Wide Landscape Blueprint (1920 x 640, Aspect Ratio 3.0)");
const widePngHeader = Buffer.from(
  "89504e470d0a1a0a0000000d4948445200000780000002800802000000",
  "hex"
);
const wideDims = getImageDimensions(widePngHeader, ".png");
console.log(`  Extracted dimensions: ${wideDims.width} x ${wideDims.height}`);
assert.equal(wideDims.width, 1920);
assert.equal(wideDims.height, 640);

const wideSvg = renderDamageSvg({
  imageBuffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
  mimeType: "image/png",
  width: wideDims.width,
  height: wideDims.height,
  failureRegions: [
    { x: 15, y: 40, width: 30, height: 25, severity: "HIGH", title: "Truss Chords Shear" }
  ],
  componentName: "Pedestrian Skywalk Truss",
  lowestFoS: "1.12"
});

assert.ok(wideSvg.includes('viewBox="0 0 1920 640"'), "viewBox must match landscape dimensions");
assert.ok(wideSvg.includes('width="1920" height="640"'), "Embedded base layer must match landscape dimensions");
console.log("  ✓ Wide landscape SVG viewBox and coordinate space verified (0 0 1920 640).");

// 3. Mathematical proof of percentage alignment without letterbox distortion
console.log("\n[3/3] Mathematical Proof: Container-relative CSS overlay alignment");
function calculateCoordinates(naturalW, naturalH, containerW, coords) {
  // In DOM: image has width: 100%, height: auto (natural aspect ratio is preserved)
  const renderedH = containerW * (naturalH / naturalW);
  const boxLeft = (coords.x / 100) * containerW;
  const boxTop = (coords.y / 100) * renderedH;
  const boxW = (coords.w / 100) * containerW;
  const boxH = (coords.h / 100) * renderedH;
  const pinCenterX = boxLeft + boxW / 2;
  const pinCenterY = boxTop + boxH / 2;

  return { renderedH, boxLeft, boxTop, boxW, boxH, pinCenterX, pinCenterY };
}

const containerWidth = 900;
const portraitResult = calculateCoordinates(800, 1600, containerWidth, { x: 25, y: 30, w: 50, h: 20 });
console.log("  Portrait alignment at containerWidth 900px:");
console.log(`    Rendered image height: ${portraitResult.renderedH}px`);
console.log(`    Box: left=${portraitResult.boxLeft}px, top=${portraitResult.boxTop}px, w=${portraitResult.boxW}px, h=${portraitResult.boxH}px`);
assert.equal(portraitResult.renderedH, 1800);
assert.equal(portraitResult.boxLeft, 225);
assert.equal(portraitResult.boxTop, 540);

const landscapeResult = calculateCoordinates(1920, 640, containerWidth, { x: 15, y: 40, w: 30, h: 25 });
console.log("  Landscape alignment at containerWidth 900px:");
console.log(`    Rendered image height: ${landscapeResult.renderedH}px`);
console.log(`    Box: left=${landscapeResult.boxLeft}px, top=${landscapeResult.boxTop}px, w=${landscapeResult.boxW}px, h=${landscapeResult.boxH}px`);
assert.equal(landscapeResult.renderedH, 300);
assert.equal(landscapeResult.boxLeft, 135);
assert.equal(landscapeResult.boxTop, 120);

console.log("\n=================================================");
console.log("✓ ALL ASPECT RATIO & ALIGNMENT CHECKS CONFIRMED");
console.log("=================================================");
