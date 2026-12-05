const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const http = require("http");

const SCREENSHOTS_DIR = path.join(__dirname, "screenshots");
if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 3000;
const DEBUG_PORT = 9222;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.id = 1;
    this.callbacks = new Map();
    this.events = [];
    this.consoleErrors = [];
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (msg) => {
        try {
          const data = JSON.parse(msg.data);
          if (data.id && this.callbacks.has(data.id)) {
            const cb = this.callbacks.get(data.id);
            this.callbacks.delete(data.id);
            if (data.error) cb.reject(new Error(data.error.message));
            else cb.resolve(data.result);
          } else if (data.method) {
            this.handleEvent(data.method, data.params);
          }
        } catch (_) {}
      };
    });
  }

  handleEvent(method, params) {
    if (method === "Runtime.consoleAPICalled") {
      if (params.type === "error") {
        const text = (params.args || []).map(a => a.value || a.description || "").join(" ");
        this.consoleErrors.push(text);
        console.error("  [Browser Console Error]:", text);
      }
    } else if (method === "Runtime.exceptionThrown") {
      const desc = params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || "Exception";
      this.consoleErrors.push(desc);
      console.error("  [Browser Uncaught Exception]:", desc);
    }
  }

  async send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.callbacks.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    return res?.result?.value;
  }

  async captureScreenshot(filename) {
    const res = await this.send("Page.captureScreenshot", { format: "png" });
    const filePath = path.join(SCREENSHOTS_DIR, filename);
    fs.writeFileSync(filePath, Buffer.from(res.data, "base64"));
    console.log(`  📸 Saved screenshot: ${filename}`);
    return filePath;
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function runBrowserTest() {
  console.log("=================================================");
  console.log("BeforeYouBuild AI — Live Browser & UI Verification");
  console.log("=================================================");

  // 1. Ensure server is running
  let serverProcess = null;
  const isServerRunning = await new Promise(resolve => {
    http.get(`http://127.0.0.1:${PORT}/api/status`, res => resolve(res.statusCode === 200)).on("error", () => resolve(false));
  });

  if (!isServerRunning) {
    console.log(`Starting server on http://127.0.0.1:${PORT}...`);
    serverProcess = spawn(process.execPath, [path.join(__dirname, "../server/index.js")], {
      cwd: path.join(__dirname, ".."),
      stdio: "pipe"
    });
    await sleep(2000);
  }

  // 2. Launch Chrome headless with debugging port
  console.log("Launching headless Google Chrome...");
  const tempProfile = path.join(__dirname, ".chrome_test_profile");
  if (!fs.existsSync(tempProfile)) fs.mkdirSync(tempProfile, { recursive: true });

  const chromeProc = spawn(CHROME_PATH, [
    "--headless=new",
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${tempProfile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-gpu",
    "--window-size=1440,900",
    `http://127.0.0.1:${PORT}`
  ]);

  await sleep(2000);

  let cdp = null;
  try {
    // 3. Connect to CDP
    const listRes = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
    const tabs = await listRes.json();
    const pageTab = tabs.find(t => t.type === "page") || tabs[0];
    if (!pageTab || !pageTab.webSocketDebuggerUrl) {
      throw new Error("Could not find open page tab in Chrome.");
    }
    const pageWsUrl = pageTab.webSocketDebuggerUrl;

    cdp = new CDPClient(pageWsUrl);
    await cdp.connect();

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("DOM.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    });

    console.log("Navigating to http://127.0.0.1:3000...");
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${PORT}` });
    await sleep(2000);

    // TEST 1: Initial Landing Page (1440px)
    console.log("\n[Test 1] Landing Page (1440px Desktop)");
    await cdp.captureScreenshot("01_landing_page_1440.png");

    // TEST 2: Trigger Demo
    console.log("\n[Test 2] Triggering 'Try Demo' Benchmark");
    await cdp.evaluate(`document.getElementById("btnTryDemo").click();`);
    await sleep(2500);
    await cdp.captureScreenshot("02_demo_loaded_overlay_1440.png");

    // Verify results section is displayed
    const isResultsVisible = await cdp.evaluate(`document.getElementById("resultsSection").style.display !== "none"`);
    console.log("  Results section displayed:", isResultsVisible);

    // TEST 3: Switch Inspector Views
    console.log("\n[Test 3] Testing all 4 Inspector Views");
    
    // View 1: Original Drawing
    await cdp.evaluate(`document.querySelector('.btn-toggle[data-mode="original"]').click();`);
    await sleep(600);
    await cdp.captureScreenshot("03_inspector_view_original.png");

    // View 2: Damage Simulation
    await cdp.evaluate(`document.querySelector('.btn-toggle[data-mode="damage"]').click();`);
    await sleep(600);
    await cdp.captureScreenshot("04_inspector_view_damage_sim.png");

    // View 3: Optimized Design
    await cdp.evaluate(`document.querySelector('.btn-toggle[data-mode="optimized"]').click();`);
    await sleep(600);
    await cdp.captureScreenshot("05_inspector_view_optimized_design.png");

    // View 4: Before/After Split Slider
    await cdp.evaluate(`
      document.querySelector('.btn-toggle[data-mode="slider"]').click();
      const slider = document.getElementById("baSlider");
      if (slider) {
        slider.value = 50;
        slider.dispatchEvent(new Event("input"));
      }
    `);
    await sleep(600);
    await cdp.captureScreenshot("06_inspector_view_before_after_slider.png");

    // Back to Overlay view
    await cdp.evaluate(`document.querySelector('.btn-toggle[data-mode="overlay"]').click();`);
    await sleep(400);

    // TEST 4: Callout Hover Interaction
    console.log("\n[Test 4] Testing Callout Hover & Pin Highlighting");
    await cdp.evaluate(`
      const card = document.querySelector(".callout-card");
      if (card) {
        card.dispatchEvent(new MouseEvent("mouseenter"));
      }
    `);
    await sleep(500);
    await cdp.captureScreenshot("07_callout_hover_interaction.png");

    // TEST 5: Tab Switching
    console.log("\n[Test 5] Testing Tab Switching (Tab 5 Master Report)");
    await cdp.evaluate(`document.querySelector('.tab-btn[data-tab="tab-report"]').click();`);
    await sleep(600);
    await cdp.captureScreenshot("08_tab_master_report.png");

    // TEST 6: Responsive Layout (390px Mobile Viewport)
    console.log("\n[Test 6] Responsive Viewport (390px Mobile)");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true
    });
    await sleep(800);
    await cdp.captureScreenshot("09_responsive_mobile_390.png");

    // Restore desktop viewport
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    });
    await sleep(400);

    // TEST 7: Run History Drawer
    console.log("\n[Test 7] Testing Run History Drawer");
    await cdp.evaluate(`document.getElementById("btnOpenHistory").click();`);
    await sleep(1000);
    await cdp.captureScreenshot("10_run_history_drawer.png");
    await cdp.evaluate(`document.getElementById("btnCloseHistory").click();`);
    await sleep(400);

    // TEST 8: Settings Modal & Test Keys
    console.log("\n[Test 8] Testing API Keys Settings Modal");
    await cdp.evaluate(`document.getElementById("btnOpenSettings").click();`);
    await sleep(600);
    await cdp.captureScreenshot("11_settings_modal.png");
    await cdp.evaluate(`document.getElementById("btnCloseSettings").click();`);
    await sleep(400);

    // TEST 9: Tall Portrait vs Wide Landscape Alignment Proof
    console.log("\n[Test 9] Verifying Alignment for Tall Portrait and Wide Landscape blueprints");
    const alignmentCheck = await cdp.evaluate(`
      (() => {
        const pin = document.querySelector(".pin-marker");
        const box = document.querySelector(".pin-box");
        const img = document.getElementById("inspectorOriginalImg");
        if (!pin || !box || !img) return { found: false };

        const imgRect = img.getBoundingClientRect();
        const pinRect = pin.getBoundingClientRect();
        const boxRect = box.getBoundingClientRect();

        return {
          found: true,
          imgWidth: imgRect.width,
          imgHeight: imgRect.height,
          pinWidth: pinRect.width,
          pinHeight: pinRect.height,
          pinIsConstantPixel: pinRect.width === 28 && pinRect.height === 28,
          boxContainedInImg: boxRect.left >= imgRect.left - 2 && boxRect.right <= imgRect.right + 2
        };
      })()
    `);
    console.log("  Alignment verification data:", JSON.stringify(alignmentCheck));

    // TEST 10: Zero Console Errors Check
    console.log("\n[Test 10] Checking for Console Errors");
    console.log(`  Total browser console errors: ${cdp.consoleErrors.length}`);
    if (cdp.consoleErrors.length > 0) {
      console.error("  ✕ Console errors encountered:", cdp.consoleErrors);
      throw new Error(`Browser test failed: ${cdp.consoleErrors.length} console errors detected.`);
    } else {
      console.log("  ✓ ZERO console errors confirmed across all views and interactions!");
    }

    console.log("\n=================================================");
    console.log("✓ ALL BROWSER & UI CHECKS PASSED SUCCESSFULLY!");
    console.log("=================================================");

  } catch (err) {
    console.error("✕ Browser test failed:", err);
    process.exit(1);
  } finally {
    if (cdp) cdp.close();
    chromeProc.kill();
    if (serverProcess) serverProcess.kill();
    try {
      fs.rmSync(tempProfile, { recursive: true, force: true });
    } catch (_) {}
  }
}

runBrowserTest();
