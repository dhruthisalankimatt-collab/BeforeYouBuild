const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

console.log("=================================================");
console.log("BeforeYouBuild AI — Automated System Verification");
console.log("=================================================");

// 1. Syntax Check All JS Files
console.log("\n[1/3] Checking JS syntax (node --check)...");
const jsDirs = [
  path.join(__dirname, "../server"),
  path.join(__dirname, "../public/js")
];

let syntaxErrors = 0;
function checkDir(dir) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      checkDir(fullPath);
    } else if (entry.name.endsWith(".js")) {
      const res = spawnSync(process.execPath, ["--check", fullPath], { encoding: "utf-8" });
      if (res.status !== 0) {
        console.error(`✕ Syntax error in ${entry.name}:`, res.stderr);
        syntaxErrors++;
      } else {
        console.log(`  ✓ ${entry.name}`);
      }
    }
  }
}

jsDirs.forEach(checkDir);
if (syntaxErrors > 0) {
  console.error(`Syntax check failed with ${syntaxErrors} errors.`);
  process.exit(1);
}

// 2. Run All Unit & E2E Tests
console.log("\n[2/3] Running Unit & End-to-End Test Suite (node:test)...");
const testRes = spawnSync(process.execPath, [
  "--test",
  path.join(__dirname, "../tests/unit.test.js"),
  path.join(__dirname, "../tests/imageProvider.test.js"),
  path.join(__dirname, "../tests/alignmentAndGrounding.test.js"),
  path.join(__dirname, "../tests/e2eMock.test.js")
], {
  stdio: "inherit",
  env: { ...process.env, MOCK_AI: "1" }
});

if (testRes.status !== 0) {
  console.error("Test suite failed.");
  process.exit(1);
}

// 3. Verify Static & Fixture Integrity
console.log("\n[3/3] Checking assets & fixture integrity...");
const requiredFiles = [
  path.join(__dirname, "../public/demo/river-crossing-bridge.png"),
  path.join(__dirname, "../server/fixtures/demoFixture.json"),
  path.join(__dirname, "../server/fixtures/mockPipelineResult.json"),
  path.join(__dirname, "../.env.example"),
  path.join(__dirname, "../.gitignore")
];

let missingFiles = 0;
for (const f of requiredFiles) {
  if (fs.existsSync(f)) {
    console.log(`  ✓ ${path.basename(f)}`);
  } else {
    console.error(`  ✕ Missing required file: ${f}`);
    missingFiles++;
  }
}

if (missingFiles > 0) {
  console.error(`Integrity check failed: ${missingFiles} files missing.`);
  process.exit(1);
}

console.log("\n=================================================");
console.log("✓ VERIFICATION COMPLETE: ALL CHECKS & TESTS PASSED");
console.log("=================================================");
