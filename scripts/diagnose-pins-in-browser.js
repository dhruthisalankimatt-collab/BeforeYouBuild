const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9224;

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

async function diagnose() {
  // Start server
  const server = require("../server/index");
  const srv = server.listen(3999);

  const tempProfile = path.join(__dirname, ".chrome_test_profile");
  if (!fs.existsSync(tempProfile)) fs.mkdirSync(tempProfile, { recursive: true });

  const chromeProc = spawn(CHROME_PATH, [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${tempProfile}`,
    "--no-first-run",
    "--no-default-browser-check",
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
    await cdp.send("Runtime.enable");

    // Capture console errors
    const consoleLogs = [];
    cdp.ws.addEventListener("message", (msg) => {
      const d = JSON.parse(msg.data);
      if (d.method === "Runtime.consoleAPICalled") {
        consoleLogs.push({ type: d.params.type, text: d.params.args.map(a => a.value).join(" ") });
      }
    });

    console.log("Navigating to http://127.0.0.1:3999...");
    await cdp.send("Page.navigate", { url: "http://127.0.0.1:3999" });
    await new Promise(r => setTimeout(r, 1000));

    // Click "Try Demo" to load the River Crossing Bridge benchmark run
    console.log("Clicking 'Try Demo'...");
    await cdp.eval(`document.getElementById("btnTryDemo").click()`);
    
    // Wait until resultsSection is displayed and image loaded
    for (let i = 0; i < 30; i++) {
      const isReady = await cdp.eval(`
        (() => {
          const res = document.getElementById("resultsSection");
          const img = document.getElementById("inspectorOriginalImg");
          return res && res.style.display !== "none" && img && img.complete && img.naturalWidth > 0;
        })()
      `);
      if (isReady) break;
      await new Promise(r => setTimeout(r, 200));
    }

    // Inspect DOM state of the inspector
    const domState = await cdp.eval(`
      (() => {
        const wrapper = document.getElementById("canvasWrapper");
        const img = document.getElementById("inspectorOriginalImg");
        const overlay = document.getElementById("inspectorPinsOverlay");
        const stage = document.getElementById("viewportStage");
        const resultsSection = document.getElementById("resultsSection");

        const boxes = Array.from(overlay.querySelectorAll(".pin-box")).map(b => ({
          id: b.id,
          className: b.className,
          left: b.style.left,
          top: b.style.top,
          width: b.style.width,
          height: b.style.height,
          computedDisplay: window.getComputedStyle(b).display,
          computedVisibility: window.getComputedStyle(b).visibility,
          rect: b.getBoundingClientRect()
        }));

        const pins = Array.from(overlay.querySelectorAll(".pin-marker")).map(p => ({
          id: p.id,
          text: p.textContent,
          className: p.className,
          left: p.style.left,
          top: p.style.top,
          computedDisplay: window.getComputedStyle(p).display,
          computedVisibility: window.getComputedStyle(p).visibility,
          rect: p.getBoundingClientRect()
        }));

        return {
          resultsSectionDisplay: window.getComputedStyle(resultsSection).display,
          stageRect: stage ? stage.getBoundingClientRect() : null,
          wrapperStyle: {
            width: wrapper.style.width,
            height: wrapper.style.height,
            aspectRatio: wrapper.style.aspectRatio,
            rect: wrapper.getBoundingClientRect()
          },
          imgState: {
            src: img.src,
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
            complete: img.complete,
            rect: img.getBoundingClientRect(),
            display: window.getComputedStyle(img).display
          },
          overlayState: {
            display: window.getComputedStyle(overlay).display,
            childCount: overlay.children.length,
            rect: overlay.getBoundingClientRect()
          },
          boxesCount: boxes.length,
          pinsCount: pins.length,
          boxes,
          pins
        };
      })()
    `);

    console.log("\n--- DOM Inspection Result ---");
    console.log(JSON.stringify(domState, null, 2));

    console.log("\n--- Console Logs ---");
    consoleLogs.forEach(l => console.log(`[${l.type}] ${l.text}`));

    await cdp.close();
  } finally {
    chromeProc.kill();
    srv.close();
  }
}

diagnose().catch(err => {
  console.error("Diagnosis error:", err);
  process.exit(1);
});
