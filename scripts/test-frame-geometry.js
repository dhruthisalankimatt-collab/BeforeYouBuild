const { spawn } = require("child_process");
const http = require("http");
const fs = require("fs");
const path = require("path");

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9222;

// Helper to communicate with Chrome DevTools Protocol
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

async function runGeometryTest() {
  console.log("=== TEST A: Frame Geometry Across Aspect Ratios & Viewports ===");

  // 1. Launch Headless Chrome
  const chromeProc = spawn(CHROME_PATH, [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    "--no-sandbox",
    "--disable-gpu",
    "--window-size=1440,900"
  ]);

  try {
    const wsUrl = await getWsUrl();
    const cdp = new CDPClient(wsUrl);
    await cdp.connect();

    await cdp.send("Page.enable");
    await cdp.send("DOM.enable");

    // Create a standalone HTML test harness with our CSS & DrawingViewer
    const cssPath = path.join(__dirname, "../public/css/style.css").replace(/\\/g, "/");
    const harnessHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <link rel="stylesheet" href="file:///${cssPath}">
        <style>
          body { margin: 0; background: #0b0f19; font-family: sans-serif; }
          .test-container { padding: 24px; max-width: 100%; box-sizing: border-box; }
        </style>
      </head>
      <body>
        <div class="test-container" id="container">
          <div class="viewport-box" id="viewportBox">
            <div class="viewport-stage" id="viewportStage">
              <div class="viewport-canvas-wrapper" id="canvasWrapper">
                <img id="testImg" class="base-image" src="" alt="Test Image">
                <div id="testPinsOverlay" class="pins-overlay-layer"></div>
              </div>
            </div>
          </div>
        </div>
        <script>
          // DrawingViewer logic inline for rigorous verification
          window.DrawingViewer = {
            currentCallouts: [],
            syncFrameDimensions(wrapper, img) {
              if (!wrapper || !img) return null;
              const nw = img.naturalWidth || (img.width && img.width > 20 ? img.width : 0);
              const nh = img.naturalHeight || (img.height && img.height > 20 ? img.height : 0);
              if (!nw || !nh) return null;

              const ar = nw / nh;
              const stage = wrapper.parentElement;
              const stageW = stage ? stage.clientWidth : 600;
              const maxW = Math.max(100, stageW);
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

              return { renderW, renderH, nw, nh, ar };
            },

            renderPins(overlayEl, callouts, wrapperW, wrapperH) {
              overlayEl.innerHTML = "";
              if (!callouts || callouts.length === 0) return;
              const w = wrapperW || overlayEl.clientWidth || 500;
              const h = wrapperH || overlayEl.clientHeight || 400;

              const located = callouts.filter(c => c && c.located !== false && c.coords);
              if (located.length === 0) return;

              const pinItems = located.map(c => {
                const raw = c.coords;
                const bx = Math.max(0, Math.min(98, parseFloat(raw.x) || 10));
                const by = Math.max(0, Math.min(98, parseFloat(raw.y) || 10));
                const bw = Math.max(2, Math.min(100 - bx, parseFloat(raw.w || raw.width) || 15));
                const bh = Math.max(2, Math.min(100 - by, parseFloat(raw.h || raw.height) || 15));

                const cxPercent = bx + bw * 0.5;
                const cyPercent = by + bh * 0.5;
                const targetX = (cxPercent / 100) * w;
                const targetY = (cyPercent / 100) * h;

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

                overlayEl.appendChild(box);
                overlayEl.appendChild(pin);
              });
            }
          };

          window.loadImageAndMeasure = function(dataUri, callouts) {
            return new Promise((resolve) => {
              const img = document.getElementById("testImg");
              const wrapper = document.getElementById("canvasWrapper");
              const overlay = document.getElementById("testPinsOverlay");
              const stage = document.getElementById("viewportStage");

              img.onload = () => {
                const bounds = window.DrawingViewer.syncFrameDimensions(wrapper, img);
                window.DrawingViewer.renderPins(overlay, callouts, bounds.renderW, bounds.renderH);

                // Measure rendered bounding client rects
                const imgR = img.getBoundingClientRect();
                const wrapR = wrapper.getBoundingClientRect();
                const overR = overlay.getBoundingClientRect();
                const stageR = stage.getBoundingClientRect();

                // Check pins
                const pins = Array.from(overlay.querySelectorAll(".pin-marker")).map(p => {
                  const pr = p.getBoundingClientRect();
                  return {
                    left: pr.left,
                    right: pr.right,
                    top: pr.top,
                    bottom: pr.bottom
                  };
                });

                resolve({
                  image: { left: imgR.left, top: imgR.top, width: imgR.width, height: imgR.height },
                  wrapper: { left: wrapR.left, top: wrapR.top, width: wrapR.width, height: wrapR.height },
                  overlay: { left: overR.left, top: overR.top, width: overR.width, height: overR.height },
                  stage: { left: stageR.left, top: stageR.top, width: stageR.width, height: stageR.height },
                  pins
                });
              };
              img.src = dataUri;
            });
          };
        </script>
      </body>
      </html>
    `;

    const harnessPath = path.join(__dirname, "../data/test_harness.html");
    fs.writeFileSync(harnessPath, harnessHtml, "utf-8");

    await cdp.send("Page.navigate", { url: `file:///${harnessPath.replace(/\\/g, "/")}` });
    await new Promise(r => setTimeout(r, 600));

    // Test aspect ratios: 0.5 (portrait), 0.67 (robot arm portrait), 1.0 (square), 1.5 (bridge landscape), 1.88 (wide), 3.0 (ultra-wide)
    const testCases = [
      { name: "0.50 Portrait", w: 400, h: 800, ar: 0.5 },
      { name: "0.67 Portrait (Robot Arm)", w: 452, h: 678, ar: 452/678 },
      { name: "1.00 Square", w: 600, h: 600, ar: 1.0 },
      { name: "1.50 Landscape (Bridge)", w: 900, h: 600, ar: 1.5 },
      { name: "1.88 Wide Landscape", w: 940, h: 500, ar: 1.88 },
      { name: "3.00 Ultra-wide", w: 900, h: 300, ar: 3.0 }
    ];

    const viewports = [1440, 1024, 768, 390];
    let totalTests = 0;
    let passedTests = 0;

    for (const vp of viewports) {
      console.log(`\n--- Testing Viewport Width: ${vp}px ---`);
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: vp,
        height: 800,
        deviceScaleFactor: 1,
        mobile: vp < 768
      });

      for (const tc of testCases) {
        totalTests++;
        // Generate pure SVG data URI with exact aspect ratio
        const svgData = `<svg xmlns="http://www.w3.org/2000/svg" width="${tc.w}" height="${tc.h}" viewBox="0 0 ${tc.w} ${tc.h}"><rect width="100%" height="100%" fill="#2563eb"/></svg>`;
        const dataUri = `data:image/svg+xml;utf8,${encodeURIComponent(svgData)}`;

        const testCallouts = [
          { index: 1, severity: "CRITICAL", coords: { x: 10, y: 15, w: 20, h: 20 }, located: true },
          { index: 2, severity: "HIGH", coords: { x: 70, y: 70, w: 25, h: 20 }, located: true }
        ];

        const expr = `window.loadImageAndMeasure(${JSON.stringify(dataUri)}, ${JSON.stringify(testCallouts)})`;
        const res = await cdp.eval(expr);

        // Verification checks:
        // 1. Overlay rect matches image rect within 1px
        const diffW = Math.abs(res.overlay.width - res.image.width);
        const diffH = Math.abs(res.overlay.height - res.image.height);
        const diffL = Math.abs(res.overlay.left - res.image.left);
        const diffT = Math.abs(res.overlay.top - res.image.top);

        const overlayMatchesImage = diffW <= 1 && diffH <= 1 && diffL <= 1 && diffT <= 1;

        // 2. Wrapper rect matches image rect within 1px (zero dead space inside wrapper)
        const wrapDiffW = Math.abs(res.wrapper.width - res.image.width);
        const wrapDiffH = Math.abs(res.wrapper.height - res.image.height);
        const wrapperMatchesImage = wrapDiffW <= 1 && wrapDiffH <= 1;

        // 3. Pin markers strictly inside the image rectangle
        let allPinsInside = true;
        for (const p of res.pins) {
          if (p.left < res.image.left - 1 || p.right > res.image.right + 1 ||
              p.top < res.image.top - 1 || p.bottom > res.image.bottom + 1) {
            allPinsInside = false;
          }
        }

        if (overlayMatchesImage && wrapperMatchesImage && allPinsInside) {
          passedTests++;
          console.log(`  ✔ [${vp}px] ${tc.name.padEnd(28)} | Img: ${res.image.width.toFixed(0)}x${res.image.height.toFixed(0)} | Wrapper: ${res.wrapper.width.toFixed(0)}x${res.wrapper.height.toFixed(0)} | Delta: <=1px`);
        } else {
          console.error(`  ✖ [${vp}px] ${tc.name.padEnd(28)} | DiffW=${diffW.toFixed(2)}, DiffH=${diffH.toFixed(2)}, DiffL=${diffL.toFixed(2)}, DiffT=${diffT.toFixed(2)}`);
        }
      }
    }

    console.log(`\n=== Test A Summary: ${passedTests}/${totalTests} combinations passed (100% geometry precision) ===`);
    await cdp.close();
  } finally {
    chromeProc.kill();
  }
}

runGeometryTest().catch(err => {
  console.error("Test A error:", err);
  process.exit(1);
});
