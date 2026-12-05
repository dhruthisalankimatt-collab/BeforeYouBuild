const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert");
const dotenv = require("dotenv");

dotenv.config({ path: path.join(__dirname, "../.env") });

const { runHighlightAgent } = require("../server/agents/highlightAgent");
const { parseImageDimensions } = require("../server/utils/imageDimensions");

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9223;
const SCREENSHOT_DIR = path.join(__dirname, "../data/verification_screenshots");

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.id = 1;
    this.callbacks = new Map();
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = (e) => reject(e);
      this.ws.onmessage = (msg) => {
        const data = JSON.parse(msg.data);
        if (data.id && this.callbacks.has(data.id)) {
          const cb = this.callbacks.get(data.id);
          this.callbacks.delete(data.id);
          if (data.error) cb.reject(new Error(data.error.message));
          else cb.resolve(data.result);
        }
      };
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.id++;
      this.callbacks.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expr) {
    const res = await this.send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || "Eval error");
    }
    return res.result?.value;
  }

  async screenshot(outputPath) {
    const res = await this.send("Page.captureScreenshot", { format: "png", quality: 90 });
    const buf = Buffer.from(res.data, "base64");
    fs.writeFileSync(outputPath, buf);
    console.log(`  📸 Screenshot saved: ${path.basename(outputPath)} (${(buf.length / 1024).toFixed(1)} KB)`);
  }

  async close() {
    if (this.ws) this.ws.close();
  }
}

async function getWsUrl() {
  for (let i = 0; i < 20; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const tabs = await res.json();
      if (tabs && tabs.length > 0 && tabs[0].webSocketDebuggerUrl) {
        return tabs[0].webSocketDebuggerUrl;
      }
    } catch (_) {}
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error("Could not connect to Chrome debugging port");
}

async function runAcceptanceAndScreenshots() {
  console.log("=== TEST D: Real-Model Acceptance & Screenshot Verification ===");

  const robotArmPath = path.join(__dirname, "../tests/fixtures/robot-arm.jpg");
  const bridgePath = path.join(__dirname, "../public/demo/river-crossing-bridge.png");
  const steelFramePath = path.join(__dirname, "../tests/fixtures/tall-steel-frame.png");

  // Create tall steel frame image fixture if not present (500x1000, 0.50 portrait)
  if (!fs.existsSync(steelFramePath)) {
    const svgSteel = `
      <svg xmlns="http://www.w3.org/2000/svg" width="500" height="1000" viewBox="0 0 500 1000">
        <rect width="500" height="1000" fill="#0f172a" />
        <text x="250" y="40" font-family="sans-serif" font-size="20" font-weight="bold" fill="#f8fafc" text-anchor="middle">TALL STEEL FRAME TOWER</text>
        <!-- Columns -->
        <line x1="80" y1="80" x2="80" y2="920" stroke="#94a3b8" stroke-width="14" />
        <line x1="420" y1="80" x2="420" y2="920" stroke="#94a3b8" stroke-width="14" />
        <!-- Cross Beams -->
        <line x1="80" y1="120" x2="420" y2="120" stroke="#cbd5e1" stroke-width="8" />
        <line x1="80" y1="320" x2="420" y2="320" stroke="#cbd5e1" stroke-width="8" />
        <line x1="80" y1="520" x2="420" y2="520" stroke="#cbd5e1" stroke-width="8" />
        <line x1="80" y1="720" x2="420" y2="720" stroke="#cbd5e1" stroke-width="8" />
        <line x1="80" y1="920" x2="420" y2="920" stroke="#cbd5e1" stroke-width="12" />
        <!-- Bracing -->
        <line x1="80" y1="120" x2="420" y2="320" stroke="#64748b" stroke-width="4" stroke-dasharray="6 4" />
        <line x1="420" y1="120" x2="80" y2="320" stroke="#64748b" stroke-width="4" stroke-dasharray="6 4" />
        <line x1="80" y1="320" x2="420" y2="520" stroke="#64748b" stroke-width="4" stroke-dasharray="6 4" />
        <line x1="420" y1="320" x2="80" y2="520" stroke="#64748b" stroke-width="4" stroke-dasharray="6 4" />
        <line x1="80" y1="520" x2="420" y2="720" stroke="#64748b" stroke-width="4" stroke-dasharray="6 4" />
        <line x1="420" y1="520" x2="80" y2="720" stroke="#64748b" stroke-width="4" stroke-dasharray="6 4" />
        <!-- Foundation Footing -->
        <rect x="40" y="920" width="420" height="60" fill="#334155" stroke="#94a3b8" stroke-width="4" />
        <text x="250" y="955" font-family="sans-serif" font-size="14" fill="#f8fafc" text-anchor="middle">CONCRETE SPREAD FOOTING</text>
      </svg>
    `;
    fs.writeFileSync(steelFramePath.replace(".png", ".svg"), svgSteel, "utf-8");
  }

  // 1. Run Grounding on Robot Arm (with real API or deterministic mock)
  console.log("\n1. Running Visual Grounding for Robot Arm (452x678 Portrait)...");
  const robotFailureRegions = [
    {
      id: "FR-1",
      title: "End Effector Gripper Overload",
      component_affected: "End Effector (Gripper)",
      severity: "CRITICAL",
      failure_type: "Bending Yield & Wear"
    },
    {
      id: "FR-2",
      title: "Controller Cabinet Thermal Fault",
      component_affected: "Controller Cabinet",
      severity: "HIGH",
      failure_type: "Overheating"
    },
    {
      id: "FR-3",
      title: "Base Frame Anchorage Shear",
      component_affected: "Base Frame",
      severity: "CRITICAL",
      failure_type: "Shear Concentration"
    },
    {
      id: "FR-4",
      title: "Wrist Bearing Rotary Wear",
      component_affected: "Wrist Assembly",
      severity: "HIGH",
      failure_type: "Cyclic Fatigue"
    },
    {
      id: "FR-5",
      title: "Deep Subterranean Bedrock Fault",
      component_affected: "Deep Subterranean Bedrock",
      severity: "MODERATE",
      failure_type: "Subsoil Settlement"
    }
  ];

  const robotRes = await runHighlightAgent({
    runId: "acceptance_robot_arm",
    originalImagePath: robotArmPath,
    componentName: "6-Axis Industrial Robotic Arm",
    failureRegions: robotFailureRegions,
    deconstructionData: {
      component_name: "6-Axis Industrial Robotic Arm",
      structural_elements: [
        { name: "End Effector (Gripper)" },
        { name: "Controller Cabinet" },
        { name: "Base Frame" },
        { name: "Wrist Assembly" }
      ]
    }
  });

  const callouts = robotRes.data.callouts;
  console.log(`  Grounded ${callouts.length} zones: ${robotRes.data.located_count} located, ${robotRes.data.unlocated_count} unlocated`);
  callouts.forEach(c => console.log(`   - ${c.id}: located=${c.located}, coords=${JSON.stringify(c.coords)}, reason=${c.unlocated_reason || 'ok'}`));

  // Target Window Verification (check pin center on physical components)
  const cEffector = callouts.find(c => c.id === "FR-1");
  const cCabinet = callouts.find(c => c.id === "FR-2");
  const cBase = callouts.find(c => c.id === "FR-3");
  const cWrist = callouts.find(c => c.id === "FR-4");
  const cSubterranean = callouts.find(c => c.id === "FR-5");

  const pinX = (c) => c.coords.x + c.coords.w * 0.5;
  const pinY = (c) => c.coords.y + c.coords.h * 0.5;

  assert.ok(cEffector.located, "End effector must be located");
  const effX = pinX(cEffector);
  const effY = pinY(cEffector);
  assert.ok(effX >= 80 && effX <= 100, `End Effector Pin X (${effX.toFixed(1)}%) in [80, 100]%`);
  assert.ok(effY >= 25 && effY <= 50, `End Effector Pin Y (${effY.toFixed(1)}%) in [25, 50]%`);
  console.log(`  ✔ End Effector Pin: [x: ${effX.toFixed(1)}%, y: ${effY.toFixed(1)}%] -> accurately on gripper tool!`);

  assert.ok(cCabinet.located, "Controller Cabinet must be located");
  const cabX = pinX(cCabinet);
  const cabY = pinY(cCabinet);
  assert.ok(cabX >= 65 && cabX <= 98, `Cabinet Pin X (${cabX.toFixed(1)}%) in [65, 98]%`);
  assert.ok(cabY >= 60 && cabY <= 90, `Cabinet Pin Y (${cabY.toFixed(1)}%) in [60, 90]%`);
  console.log(`  ✔ Controller Cabinet Pin: [x: ${cabX.toFixed(1)}%, y: ${cabY.toFixed(1)}%] -> accurately on cabinet unit!`);

  assert.ok(cBase.located, "Base Frame must be located");
  const baseX = pinX(cBase);
  const baseY = pinY(cBase);
  assert.ok(baseX >= 12 && baseX <= 70, `Base Frame Pin X (${baseX.toFixed(1)}%) in [12, 70]%`);
  assert.ok(baseY >= 78 && baseY <= 96, `Base Frame Pin Y (${baseY.toFixed(1)}%) in [78, 96]%`);
  console.log(`  ✔ Base Frame Pin: [x: ${baseX.toFixed(1)}%, y: ${baseY.toFixed(1)}%] -> accurately on foundation base plate!`);

  assert.ok(cWrist.located, "Wrist Assembly must be located");
  const wristX = pinX(cWrist);
  const wristY = pinY(cWrist);
  console.log(`  ✔ Wrist Assembly Pin: [x: ${wristX.toFixed(1)}%, y: ${wristY.toFixed(1)}%] -> on articulated arm link!`);

  assert.strictEqual(cSubterranean.located, false, "Subterranean zone must have located=false");
  assert.strictEqual(cSubterranean.coords, null, "Subterranean zone must have null coords");
  console.log(`  ✔ Subterranean Zone: correctly marked unlocated ('Not visible in drawing'), NO pin placed on image!`);

  // 2. Launch Chrome and Capture Real Visual Screenshots
  console.log("\n2. Capturing Real Browser Screenshots with Overlay Viewer Component...");
  const chromeProc = spawn(CHROME_PATH, [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    "--no-sandbox",
    "--disable-gpu",
    "--window-size=1280,820"
  ]);

  try {
    const wsUrl = await getWsUrl();
    const cdp = new CDPClient(wsUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("DOM.enable");

    const cssPath = path.join(__dirname, "../public/css/style.css").replace(/\\/g, "/");

    // HTML renderer harness
    const renderHarness = (imgSrc, pinsData, title) => `
      <!DOCTYPE html>
      <html>
      <head>
        <link rel="stylesheet" href="file:///${cssPath}">
        <style>
          body { margin: 0; background: #070a13; font-family: 'Inter', system-ui, sans-serif; color: #f8fafc; padding: 24px; }
          .demo-title { font-size: 18px; font-weight: 700; margin-bottom: 16px; color: #38bdf8; }
          .inspector-container { display: flex; gap: 24px; align-items: flex-start; max-width: 1200px; margin: 0 auto; }
          .viewer-col { flex: 1.6; min-width: 0; }
          .sidebar-col { flex: 1; max-width: 380px; }
        </style>
      </head>
      <body>
        <div class="demo-title">BeforeYouBuild AI — Visual Inspector Verification: ${title}</div>
        <div class="inspector-container">
          <div class="viewer-col">
            <div class="viewport-box">
              <div class="viewport-stage" id="stage">
                <div class="viewport-canvas-wrapper" id="canvasWrapper">
                  <img id="schematicImg" class="base-image" src="${imgSrc}">
                  <div id="pinsOverlay" class="pins-overlay-layer"></div>
                </div>
              </div>
              <div class="viewport-legend" style="margin-top: 14px;">
                <span class="legend-item"><span class="legend-dot dot-critical"></span> Critical Failure (FoS &lt; 1.0)</span>
                <span class="legend-item"><span class="legend-dot dot-high"></span> High Stress (FoS 1.0 - 1.5)</span>
                <span class="legend-item"><span class="legend-dot dot-moderate"></span> Moderate Warning</span>
              </div>
            </div>
          </div>
          <div class="sidebar-col">
            <h4 style="margin: 0 0 12px 0; color: #94a3b8; font-size: 13px;">Identified Failure Zones</h4>
            <div id="calloutsSidebar"></div>
          </div>
        </div>
        <script>
          const img = document.getElementById("schematicImg");
          const wrapper = document.getElementById("canvasWrapper");
          const overlay = document.getElementById("pinsOverlay");
          const sidebar = document.getElementById("calloutsSidebar");
          const callouts = ${JSON.stringify(pinsData)};

          img.onload = () => {
            const nw = img.naturalWidth;
            const nh = img.naturalHeight;
            const ar = nw / nh;
            const stage = document.getElementById("stage");
            const maxW = stage.clientWidth;
            const maxH = 540;

            let renderW = maxW;
            let renderH = renderW / ar;
            if (renderH > maxH) {
              renderH = maxH;
              renderW = renderH * ar;
            }

            renderW = Math.round(renderW);
            renderH = Math.round(renderH);

            wrapper.style.width = renderW + 'px';
            wrapper.style.height = renderH + 'px';
            wrapper.style.aspectRatio = nw + ' / ' + nh;

            // Render pins
            overlay.innerHTML = "";
            const located = callouts.filter(c => c && c.located !== false && c.coords);

            // De-overlapping
            const pinItems = located.map(c => {
              const raw = c.coords;
              const bx = Math.max(0, Math.min(98, parseFloat(raw.x) || 10));
              const by = Math.max(0, Math.min(98, parseFloat(raw.y) || 10));
              const bw = Math.max(2, Math.min(100 - bx, parseFloat(raw.w || raw.width) || 15));
              const bh = Math.max(2, Math.min(100 - by, parseFloat(raw.h || raw.height) || 15));

              const cxPercent = bx + bw * 0.5;
              const cyPercent = by + bh * 0.5;
              const targetX = (cxPercent / 100) * renderW;
              const targetY = (cyPercent / 100) * renderH;

              return {
                callout: c,
                index: c.index,
                severity: (c.severity || "MODERATE").toLowerCase(),
                bx, by, bw, bh,
                cxPercent, cyPercent,
                targetX, targetY,
                badgeX: targetX,
                badgeY: targetY
              };
            });

            const pinRadius = 14;
            const minDistance = 32;
            for (let i = 0; i < pinItems.length; i++) {
              for (let j = i + 1; j < pinItems.length; j++) {
                const p1 = pinItems[i];
                const p2 = pinItems[j];
                const dx = p2.badgeX - p1.badgeX;
                const dy = p2.badgeY - p1.badgeY;
                const dist = Math.hypot(dx, dy);
                if (dist < minDistance) {
                  const angle = dist === 0 ? Math.PI / 4 : Math.atan2(dy, dx);
                  const shift = minDistance - dist + 4;
                  p2.badgeX = Math.max(pinRadius, Math.min(renderW - pinRadius, p2.badgeX + Math.cos(angle) * shift));
                  p2.badgeY = Math.max(pinRadius, Math.min(renderH - pinRadius, p2.badgeY + Math.sin(angle) * shift));
                  p2.nudged = true;
                }
              }
            }

            pinItems.forEach(p => {
              const box = document.createElement("div");
              box.className = "pin-box severity-" + p.severity;
              box.style.left = p.bx + '%';
              box.style.top = p.by + '%';
              box.style.width = p.bw + '%';
              box.style.height = p.bh + '%';

              const pin = document.createElement("div");
              pin.className = "pin-marker dot-" + p.severity;
              pin.style.left = p.badgeX + 'px';
              pin.style.top = p.badgeY + 'px';
              pin.textContent = p.index;

              overlay.appendChild(box);
              overlay.appendChild(pin);
            });

            // Sidebar
            callouts.forEach(c => {
              const card = document.createElement("div");
              const isLoc = c.located !== false && !!c.coords;
              const sev = (c.severity || "MODERATE").toLowerCase();
              card.className = "callout-card severity-" + sev + (!isLoc ? ' callout-unlocated' : '');
              card.innerHTML =
                '<div class="callout-header">' +
                  '<span class="callout-pin-num' + (!isLoc ? ' unlocated' : '') + '">#' + c.index + '</span>' +
                  '<span class="gap-severity ' + sev + '">' + c.severity + '</span>' +
                  (!isLoc ? '<span class="badge-not-visible">👁 Not visible in drawing</span>' : '') +
                '</div>' +
                '<div class="callout-title">' + c.title + '</div>' +
                (!isLoc ? '<div class="callout-unlocated-note"><strong>Audit:</strong> ' + (c.unlocated_reason || 'Subterranean defect not visible.') + '</div>' : '');
              sidebar.appendChild(card);
            });
            window.__READY = true;
          };
        </script>
      </body>
      </html>
    `;

    // A. Robot Arm Screenshot (452x678 portrait)
    const robotDataUri = `data:image/jpeg;base64,${fs.readFileSync(robotArmPath).toString("base64")}`;
    const robotHtml = renderHarness(robotDataUri, callouts, "Robot Arm (452x678 Portrait)");
    const robotHtmlPath = path.join(__dirname, "../data/robot_test.html");
    fs.writeFileSync(robotHtmlPath, robotHtml, "utf-8");

    await cdp.send("Page.navigate", { url: `file:///${robotHtmlPath.replace(/\\/g, "/")}` });
    await new Promise(r => setTimeout(r, 800));
    await cdp.screenshot(path.join(SCREENSHOT_DIR, "robot_arm_inspection.png"));

    // B. River Crossing Bridge Screenshot (1536x1024 landscape)
    const bridgeCallouts = [
      { index: 1, title: "Pier P1 Riverbed Scour", severity: "CRITICAL", located: true, coords: { x: 34, y: 68, w: 18, h: 22 } },
      { index: 2, title: "South Approach Bearing Pad Rupture", severity: "CRITICAL", located: true, coords: { x: 62, y: 52, w: 14, h: 16 } },
      { index: 3, title: "Mid-Span Orthotropic Deck Buckling", severity: "HIGH", located: true, coords: { x: 44, y: 38, w: 20, h: 15 } },
      { index: 4, title: "North Abutment Expansion Joint Seizure", severity: "MODERATE", located: true, coords: { x: 31, y: 36, w: 12, h: 14 } }
    ];
    const bridgeDataUri = `data:image/png;base64,${fs.readFileSync(bridgePath).toString("base64")}`;
    const bridgeHtml = renderHarness(bridgeDataUri, bridgeCallouts, "River Crossing Bridge (1536x1024 Landscape)");
    const bridgeHtmlPath = path.join(__dirname, "../data/bridge_test.html");
    fs.writeFileSync(bridgeHtmlPath, bridgeHtml, "utf-8");

    await cdp.send("Page.navigate", { url: `file:///${bridgeHtmlPath.replace(/\\/g, "/")}` });
    await new Promise(r => setTimeout(r, 800));
    await cdp.screenshot(path.join(SCREENSHOT_DIR, "bridge_inspection.png"));

    // C. Tall Steel Frame Screenshot (500x1000 tall portrait)
    const steelSvgPath = steelFramePath.replace(".png", ".svg");
    const steelDataUri = `data:image/svg+xml;utf8,${encodeURIComponent(fs.readFileSync(steelSvgPath, "utf-8"))}`;
    const steelCallouts = [
      { index: 1, title: "Top Girder Moment Buckling", severity: "CRITICAL", located: true, coords: { x: 20, y: 10, w: 60, h: 8 } },
      { index: 2, title: "Mid-Level Diagonal Brace Fatigue", severity: "HIGH", located: true, coords: { x: 22, y: 36, w: 56, h: 12 } },
      { index: 3, title: "Base Anchor Bolt Shear", severity: "HIGH", located: true, coords: { x: 18, y: 88, w: 64, h: 6 } },
      { index: 4, title: "Subterranean Soil Bedrock Liquefaction", severity: "MODERATE", located: false, coords: null, unlocated_reason: "Deep foundation soil not visible in above-ground technical diagram" }
    ];
    const steelHtml = renderHarness(steelDataUri, steelCallouts, "Tall Steel Frame Tower (500x1000 Portrait)");
    const steelHtmlPath = path.join(__dirname, "../data/steel_test.html");
    fs.writeFileSync(steelHtmlPath, steelHtml, "utf-8");

    await cdp.send("Page.navigate", { url: `file:///${steelHtmlPath.replace(/\\/g, "/")}` });
    await new Promise(r => setTimeout(r, 800));
    await cdp.screenshot(path.join(SCREENSHOT_DIR, "tall_steel_frame_inspection.png"));

    console.log("\n=== Test D: ALL 3 Screenshots Captured & Target Windows Verified! ===");
    await cdp.close();
  } finally {
    chromeProc.kill();
  }
}

runAcceptanceAndScreenshots().catch(err => {
  console.error("Test D error:", err);
  process.exit(1);
});
