// BeforeYouBuild AI - Frontend Client Controller
document.addEventListener("DOMContentLoaded", () => {
  // DOM Elements
  const dropzone = document.getElementById("dropzone");
  const fileInput = document.getElementById("fileInput");
  const dropContent = document.getElementById("dropContent");
  const previewBox = document.getElementById("previewBox");
  const previewImg = document.getElementById("previewImg");
  const btnRemoveFile = document.getElementById("btnRemoveFile");
  const fileMeta = document.getElementById("fileMeta");

  const componentNameInput = document.getElementById("componentName");
  const systemTypeSelect = document.getElementById("systemType");
  const applicationNotesInput = document.getElementById("applicationNotes");
  const btnAnalyze = document.getElementById("btnAnalyze");
  const formError = document.getElementById("formError");

  const pipelineCard = document.getElementById("pipelineCard");
  const resultsSection = document.getElementById("resultsSection");
  const pipelineProgressFill = document.getElementById("pipelineProgressFill");
  const pipelineTimer = document.getElementById("pipelineTimer");
  const demoNoticeBanner = document.getElementById("demoNoticeBanner");

  // Inspector Elements
  const canvasWrapper = document.getElementById("canvasWrapper");
  const inspectorOriginalImg = document.getElementById("inspectorOriginalImg");
  const inspectorPinsOverlay = document.getElementById("inspectorPinsOverlay");
  const inspectorSvgOverlay = document.getElementById("inspectorSvgOverlay");
  const inspectorDamageImg = document.getElementById("inspectorDamageImg");
  const inspectorOptimizedImg = document.getElementById("inspectorOptimizedImg");
  const beforeAfterContainer = document.getElementById("beforeAfterContainer");
  const baBeforeImg = document.getElementById("baBeforeImg");
  const baAfterImg = document.getElementById("baAfterImg");
  const baAfterLayer = document.getElementById("baAfterLayer");
  const baSlider = document.getElementById("baSlider");
  const baDivider = document.getElementById("baDivider");
  const inspectorSkeleton = document.getElementById("inspectorSkeleton");
  const inspectorProviderBadge = document.getElementById("inspectorProviderBadge");
  const btnRegenerateImage = document.getElementById("btnRegenerateImage");
  const btnDownloadImage = document.getElementById("btnDownloadImage");
  const btnZoomImage = document.getElementById("btnZoomImage");
  const calloutsList = document.getElementById("calloutsList");
  const lowSeveritySection = document.getElementById("lowSeveritySection");
  const lowCalloutsList = document.getElementById("lowCalloutsList");
  const lowSeverityCount = document.getElementById("lowSeverityCount");

  // History & Demo & Settings Controls
  const btnTryDemo = document.getElementById("btnTryDemo");
  const btnOpenHistory = document.getElementById("btnOpenHistory");
  const btnCloseHistory = document.getElementById("btnCloseHistory");
  const historyDrawerBackdrop = document.getElementById("historyDrawerBackdrop");
  const historyList = document.getElementById("historyList");
  const btnDownloadJson = document.getElementById("btnDownloadJson");

  // Lightbox
  const lightboxModal = document.getElementById("lightboxModal");
  const btnCloseLightbox = document.getElementById("btnCloseLightbox");
  const lightboxImg = document.getElementById("lightboxImg");

  // Settings Modal Elements
  const keyStatusBadge = document.getElementById("keyStatusBadge");
  const btnOpenSettings = document.getElementById("btnOpenSettings");
  const btnCloseSettings = document.getElementById("btnCloseSettings");
  const settingsModal = document.getElementById("settingsModal");
  const inputGroqKey = document.getElementById("inputGroqKey");
  const inputKeyPool = document.getElementById("inputKeyPool");
  const btnSaveSettings = document.getElementById("btnSaveSettings");
  const btnTestKeys = document.getElementById("btnTestKeys");
  const keyTestResults = document.getElementById("keyTestResults");
  const modelVisionTag = document.getElementById("modelVisionTag");
  const modelReasoningTag = document.getElementById("modelReasoningTag");

  // Toast Container
  const toastContainer = document.getElementById("toastContainer");

  // State Variables
  let selectedFile = null;
  let currentRunId = null;
  let activeInspectorMode = "overlay";
  let currentResults = null;
  let timerInterval = null;
  let timerSeconds = 0;

  // ----------------------------------------------------------------
  // 1. Toast Notification Utility (Replaces alert)
  // ----------------------------------------------------------------
  function showToast(message, type = "info", durationMs = 4500) {
    if (!toastContainer) return;
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    const icon = type === "success" ? "✓" : type === "error" ? "⚠" : "ℹ";
    toast.innerHTML = `<span><strong>${icon}</strong> ${escapeHTML(message)}</span><span style="cursor:pointer;opacity:0.7">&times;</span>`;
    toast.querySelector("span:last-child").addEventListener("click", () => toast.remove());
    toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(10px)";
      toast.style.transition = "all 0.3s ease";
      setTimeout(() => toast.remove(), 300);
    }, durationMs);
  }

  // ----------------------------------------------------------------
  // 2. Status & Key Management
  // ----------------------------------------------------------------
  async function checkApiStatus() {
    try {
      const res = await fetch("/api/status");
      const data = await res.json();

      if (data.configuredModels) {
        if (modelVisionTag) modelVisionTag.textContent = data.configuredModels.vision || "qwen/qwen3.8-27b";
        if (modelReasoningTag) modelReasoningTag.textContent = data.configuredModels.reasoning || "openai/gpt-oss-120b";
      }

      if (data.groqConfigured) {
        let keyCount = 0;
        if (data.defaultKeyMasked) keyCount++;
        if (data.agentKeys) {
          keyCount += Object.values(data.agentKeys).filter(Boolean).length;
        }
        if (data.poolCount) {
          keyCount += data.poolCount;
        }

        keyStatusBadge.style.display = "none";
      } else {
        keyStatusBadge.style.display = "none";
      }

      // Hide agent key pills if any remain
      for (let i = 1; i <= 6; i++) {
        const pill = document.getElementById(`agentKeyPill${i}`);
        if (pill) pill.style.display = "none";
      }
    } catch (err) {
      console.warn("Status check failed:", err);
    }
  }
  checkApiStatus();

  // Settings Modal Controls
  btnOpenSettings.addEventListener("click", () => {
    keyTestResults.style.display = "none";
    settingsModal.style.display = "flex";
  });
  btnCloseSettings.addEventListener("click", () => {
    settingsModal.style.display = "none";
  });
  settingsModal.addEventListener("click", (e) => {
    if (e.target === settingsModal) settingsModal.style.display = "none";
  });

  // Modal Tabs Switching
  const modalTabBtns = document.querySelectorAll(".modal-tab-btn");
  const modalTabPanes = document.querySelectorAll(".modal-tab-pane");
  modalTabBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      modalTabBtns.forEach(b => b.classList.remove("active"));
      modalTabPanes.forEach(p => p.classList.remove("active"));
      btn.classList.add("active");
      const target = document.getElementById(btn.dataset.modaltab);
      if (target) target.classList.add("active");
    });
  });

  // Save Settings
  btnSaveSettings.addEventListener("click", async () => {
    const defaultKey = inputGroqKey.value.trim();
    const keyPool = inputKeyPool.value.trim();
    const agentKeys = {};
    for (let i = 1; i <= 6; i++) {
      const el = document.getElementById(`keyAgent${i}`);
      if (el && el.value.trim()) {
        agentKeys[`agent_${i}`] = el.value.trim();
      }
    }

    btnSaveSettings.disabled = true;
    btnSaveSettings.textContent = "Saving...";

    try {
      const res = await fetch("/api/save-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defaultKey, keyPool, agentKeys })
      });
      const data = await res.json();
      if (data.success) {
        showToast("API keys saved and distributed successfully!", "success");
        settingsModal.style.display = "none";
        checkApiStatus();
      } else {
        showToast(data.error || "Failed to save API keys.", "error");
      }
    } catch (err) {
      showToast("Error saving keys: " + err.message, "error");
    } finally {
      btnSaveSettings.disabled = false;
      btnSaveSettings.textContent = "Save API Keys";
    }
  });

  // Test Keys Live
  btnTestKeys.addEventListener("click", async () => {
    btnTestKeys.disabled = true;
    btnTestKeys.textContent = "Testing...";
    keyTestResults.style.display = "block";
    keyTestResults.innerHTML = "<em>Probing configured API keys with Groq...</em>";

    try {
      const res = await fetch("/api/test-keys", { method: "POST" });
      const data = await res.json();
      if (data.results && data.results.length > 0) {
        keyTestResults.innerHTML = `<strong>${data.activeCount} of ${data.totalTested} keys verified active:</strong><br>` +
          data.results.map(r => `
            <div class="key-test-row">
              <span><strong>${escapeHTML(r.source)}:</strong> <code>${escapeHTML(r.key)}</code></span>
              <span class="${r.ok ? 'key-ok' : 'key-fail'}">${r.ok ? '✓ Active' : '✕ ' + escapeHTML(r.error || 'Failed')}</span>
            </div>
          `).join("");
      } else {
        keyTestResults.innerHTML = "<span class='text-muted'>No keys found to test. Enter a key above and save.</span>";
      }
    } catch (err) {
      keyTestResults.innerHTML = `<span class='key-fail'>Key test error: ${escapeHTML(err.message)}</span>`;
    } finally {
      btnTestKeys.disabled = false;
      btnTestKeys.textContent = "Test Configured Keys";
    }
  });

  // ----------------------------------------------------------------
  // 3. File Upload & Drag-and-Drop
  // ----------------------------------------------------------------
  dropzone.addEventListener("click", (e) => {
    if (e.target !== btnRemoveFile) fileInput.click();
  });

  ["dragover", "dragenter"].forEach(evt => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
  });

  ["dragleave", "drop"].forEach(evt => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
    });
  });

  dropzone.addEventListener("drop", (e) => {
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelected(e.dataTransfer.files[0]);
    }
  });

  fileInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files[0]) {
      handleFileSelected(e.target.files[0]);
    }
  });

  btnRemoveFile.addEventListener("click", (e) => {
    e.stopPropagation();
    selectedFile = null;
    fileInput.value = "";
    previewBox.style.display = "none";
    dropContent.style.display = "block";
  });

  function handleFileSelected(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (ext === "svg") {
      showError("SVG drawings must be in PNG, JPG, or WEBP format for AI vision analysis. Please export your drawing as a PNG or JPG.");
      return;
    }
    if (!file.type.startsWith("image/") && !["png", "jpg", "jpeg", "webp"].includes(ext)) {
      showError("Please upload an image file (PNG, JPG, JPEG, or WEBP).");
      return;
    }

    selectedFile = file;
    formError.style.display = "none";

    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      previewImg.src = dataUrl;
      dropContent.style.display = "none";
      previewBox.style.display = "flex";
      fileMeta.textContent = `${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)`;

      // Pre-seed inspector layers immediately with uploaded image data URI
      inspectorOriginalImg.src = dataUrl;
      baBeforeImg.src = dataUrl;

      if (!componentNameInput.value) {
        const cleanName = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
        componentNameInput.value = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
      }
    };
    reader.readAsDataURL(file);
  }

  function showError(msg) {
    formError.textContent = msg;
    formError.style.display = "block";
    formError.scrollIntoView({ behavior: "smooth" });
    showToast(msg, "error");
  }

  // ----------------------------------------------------------------
  // 4. Execution Pipeline & Streaming
  // ----------------------------------------------------------------
  function startPipelineTimer() {
    timerSeconds = 0;
    pipelineTimer.textContent = "Elapsed: 00:00";
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      timerSeconds++;
      const m = String(Math.floor(timerSeconds / 60)).padStart(2, "0");
      const s = String(timerSeconds % 60).padStart(2, "0");
      pipelineTimer.textContent = `Elapsed: ${m}:${s}`;
    }, 1000);
  }

  function stopPipelineTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function resetAgentSteps() {
    startPipelineTimer();
    pipelineProgressFill.style.width = "0%";
    for (let i = 1; i <= 6; i++) {
      const step = document.getElementById(`agentCard${i}`);
      const log = document.getElementById(`agentLog${i}`);
      const badge = step.querySelector(".agent-status-badge");
      const btnRetry = document.getElementById(`btnRetryStep${i}`);
      step.className = "agent-step";
      badge.className = "agent-status-badge badge-waiting";
      badge.textContent = "Waiting";
      log.textContent = "Queued in orchestration pipeline...";
      if (btnRetry) btnRetry.style.display = "none";
    }
  }

  btnAnalyze.addEventListener("click", async () => {
    if (!selectedFile) {
      showError("Please upload an engineering diagram or blueprint image first.");
      return;
    }

    formError.style.display = "none";
    demoNoticeBanner.style.display = "none";
    btnAnalyze.disabled = true;
    btnAnalyze.innerHTML = `<span class="pulse-dot"></span> Pipeline Running...`;

    pipelineCard.style.display = "block";
    resultsSection.style.display = "none";
    resetAgentSteps();
    pipelineCard.scrollIntoView({ behavior: "smooth" });

    const formData = new FormData();
    formData.append("image", selectedFile);
    formData.append("componentName", componentNameInput.value.trim());
    formData.append("systemType", systemTypeSelect.value);
    formData.append("applicationNotes", applicationNotesInput.value.trim());

    try {
      const response = await fetch("/api/analyze-stream", {
        method: "POST",
        body: formData
      });

      if (!response.ok) {
        const errJson = await response.json();
        throw new Error(errJson.error || "Analysis pipeline failed to start.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop();

        for (const block of lines) {
          if (!block.trim()) continue;
          const eventMatch = block.match(/event:\s*([\w-]+)/);
          const dataMatch = block.match(/data:\s*(.+)/);
          if (eventMatch && dataMatch) {
            const event = eventMatch[1];
            try {
              const data = JSON.parse(dataMatch[1]);
              handlePipelineEvent(event, data);
            } catch (parseErr) {
              console.warn("SSE JSON parse error:", parseErr);
            }
          }
        }
      }
    } catch (err) {
      console.error("Pipeline failure:", err);
      stopPipelineTimer();
      showError(err.message);
      if (err.message.includes("API Key") || err.message.includes("key")) {
        settingsModal.style.display = "flex";
      }
    } finally {
      btnAnalyze.disabled = false;
      btnAnalyze.innerHTML = `<span class="btn-icon">⚡</span> Launch Multi-Agent Engineering Analysis`;
    }
  });

  // Helper to reliably normalize any local file path, Windows path, or URL to a valid web route
  function resolveWebImageUrl(imagePath, defaultFallback = "") {
    if (!imagePath || typeof imagePath !== "string") return defaultFallback;
    const trimmed = imagePath.trim();
    if (!trimmed) return defaultFallback;

    // In-memory data URI or absolute web URL
    if (trimmed.startsWith("data:") || trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      return trimmed;
    }

    // Convert Windows backslashes
    const normalized = trimmed.split('\\').join('/');

    // Match static mounted directories
    const uploadsIdx = normalized.indexOf("/uploads/");
    if (uploadsIdx !== -1) return normalized.slice(uploadsIdx);

    const demoIdx = normalized.indexOf("/demo/");
    if (demoIdx !== -1) return normalized.slice(demoIdx);

    const genIdx = normalized.indexOf("/generated/");
    if (genIdx !== -1) return normalized.slice(genIdx);

    if (normalized.startsWith("public/uploads/")) return "/" + normalized.replace(/^public\//, "");
    if (normalized.startsWith("public/demo/")) return "/" + normalized.replace(/^public\//, "");
    if (normalized.startsWith("public/generated/")) return "/" + normalized.replace(/^public\//, "");

    const filename = normalized.split("/").pop();
    if (filename && /\.(png|jpe?g|webp|gif|svg)$/i.test(filename)) {
      return `/uploads/${filename}`;
    }

    return defaultFallback;
  }

  function handlePipelineEvent(event, data) {
    if (event === "start") {
      currentRunId = data.runId;
      console.log("Pipeline initialized. Run ID:", currentRunId);
      const startUrl = resolveWebImageUrl(data.imageUrl) || (data.filename ? `/uploads/${data.filename}` : "") || inspectorOriginalImg.src || previewImg.src;
      if (startUrl) {
        inspectorOriginalImg.src = startUrl;
        baBeforeImg.src = startUrl;
      }
    } else if (event === "progress") {
      const stepIndex = data.step;
      const stepEl = document.getElementById(`agentCard${stepIndex}`);
      const logEl = document.getElementById(`agentLog${stepIndex}`);
      const keyPill = document.getElementById(`agentKeyPill${stepIndex}`);
      if (!stepEl) return;

      const badge = stepEl.querySelector(".agent-status-badge");

      if (keyPill) {
        keyPill.style.display = "none";
      }

      if (data.status === "running") {
        stepEl.className = "agent-step running";
        badge.className = "agent-status-badge badge-running";
        badge.textContent = "Thinking";
        logEl.textContent = data.details?.message || "Analyzing structural parameters...";
        pipelineProgressFill.style.width = `${((stepIndex - 0.5) / 6) * 100}%`;
      } else if (data.status === "retrying") {
        badge.className = "agent-status-badge badge-running";
        badge.textContent = "Retrying";
        logEl.textContent = `⚡ ${data.details?.message || 'Optimizing reasoning parameters...'}`;
      } else if (data.status === "completed") {
        stepEl.className = "agent-step completed";
        badge.className = "agent-status-badge badge-done";
        badge.textContent = "Complete";
        logEl.textContent = data.details?.summary || "Task executed successfully.";
        pipelineProgressFill.style.width = `${(stepIndex / 6) * 100}%`;
      }
    } else if (event === "partial") {
      // Progressive rendering as each agent completes
      if (!currentResults) {
        currentResults = { agents: {}, runId: data.runId || currentRunId };
      }
      currentResults.agents[data.agent] = data.data;
      renderPartialResults(data.agent, data.data);
    } else if (event === "image") {
      // Update simulation images as soon as ready
      if (data.kind === "damage" && data.url) {
        const dUrl = resolveWebImageUrl(data.url);
        inspectorDamageImg.src = dUrl;
        inspectorProviderBadge.textContent = `Provider: ${data.provider?.toUpperCase() || 'SVG'}`;
      } else if (data.kind === "optimized" && data.status === "failed") {
        inspectorOptimizedImg.removeAttribute("src");
        baAfterImg.removeAttribute("src");
        inspectorProviderBadge.textContent = "Optimized generation failed";
        showToast(data.error || "Optimized image generation failed.", "error");
      } else if (data.kind === "optimized" && data.url) {
        const oUrl = resolveWebImageUrl(data.url);
        inspectorOptimizedImg.src = oUrl;
        baAfterImg.src = oUrl;
        inspectorProviderBadge.textContent = `Optimized provider: ${(data.provider || "unknown").toUpperCase()}`;
      }
    } else if (event === "agent-failed") {
      stopPipelineTimer();
      const stepIndex = data.step;
      const stepEl = document.getElementById(`agentCard${stepIndex}`);
      const logEl = document.getElementById(`agentLog${stepIndex}`);
      const btnRetry = document.getElementById(`btnRetryStep${stepIndex}`);
      if (stepEl) {
        stepEl.className = "agent-step failed";
        const badge = stepEl.querySelector(".agent-status-badge");
        badge.className = "agent-status-badge badge-waiting";
        badge.style.backgroundColor = "#7f1d1d";
        badge.style.color = "#f87171";
        badge.textContent = "Failed";
        logEl.textContent = `Error: ${data.error}`;
        if (btnRetry) {
          btnRetry.style.display = "inline-block";
          btnRetry.onclick = () => resumeRunFromStep(data.runId || currentRunId);
        }
      }
      showToast(`Agent ${stepIndex} (${data.agentName}) failed: ${data.error}`, "error", 6000);
    } else if (event === "complete") {
      stopPipelineTimer();
      pipelineProgressFill.style.width = "100%";
      currentResults = data.results;
      currentRunId = data.results?.runId || currentRunId;
      if (data.imageUrl && currentResults) {
        currentResults.imageUrl = data.imageUrl;
      }
      renderResults(data.results);
      showToast("Engineering analysis completed successfully!", "success");
    } else if (event === "error") {
      stopPipelineTimer();
      showError("Agent Pipeline Error: " + data.error);
    }
  }

  // Resume Incomplete Run
  async function resumeRunFromStep(runId) {
    if (!runId) return;
    showToast(`Resuming analysis for run ${runId}...`, "info");
    try {
      const res = await fetch(`/api/runs/${runId}/resume`, { method: "POST" });
      const data = await res.json();
      if (data.success) {
        renderResults(data.results);
        showToast("Analysis resumed and finished successfully!", "success");
      } else {
        showToast(data.error || "Failed to resume run.", "error");
      }
    } catch (err) {
      showToast("Resume error: " + err.message, "error");
    }
  }

  // ----------------------------------------------------------------
  // 5. Visual Failure Inspector Views & Pins
  // ----------------------------------------------------------------
  // Central Reusable Viewer Component
  const DrawingViewer = {
    currentCallouts: [],
    activeMode: "overlay",
    resizeObserver: null,
    refreshBounds: null,

    // Syncs wrapper dimensions to the EXACT rendered image rectangle (0 letterbox dead space)
    syncFrameDimensions(wrapper, img) {
      if (!wrapper || !img) return null;
      const nw = img.naturalWidth || (img.width && img.width > 20 ? img.width : 0);
      const nh = img.naturalHeight || (img.height && img.height > 20 ? img.height : 0);
      if (!nw || !nh) return null;

      const ar = nw / nh;
      const stage = wrapper.parentElement;
      const stageW = stage ? (stage.clientWidth || 600) : 600;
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

      wrapper.style.width = `${renderW}px`;
      wrapper.style.height = `${renderH}px`;
      wrapper.style.aspectRatio = `${nw} / ${nh}`;

      return { renderW, renderH, nw, nh, ar };
    },

    // Renders boxes, target dots, leader lines, and de-overlapped pin badges
    renderPins(overlayEl, callouts, wrapperW, wrapperH, interactive = true) {
      if (!overlayEl) return;
      overlayEl.innerHTML = "";
      if (!callouts || callouts.length === 0) return;

      const w = wrapperW || overlayEl.clientWidth || (overlayEl.parentElement ? overlayEl.parentElement.clientWidth : 0) || 500;
      const h = wrapperH || overlayEl.clientHeight || (overlayEl.parentElement ? overlayEl.parentElement.clientHeight : 0) || 400;

      // Filter only located callouts with valid coordinates
      const located = callouts.filter(c => c && c.located !== false && c.coords);
      if (located.length === 0) return;

      // Prepare clamped targets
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
          title: c.title || `Zone #${c.index}`,
          severity: (c.severity || "MODERATE").toLowerCase(),
          bx,
          by,
          bw,
          bh,
          cxPercent,
          cyPercent,
          targetX,
          targetY,
          badgeX: targetX,
          badgeY: targetY,
          nudged: false
        };
      });

      // Pin de-overlapping: Constant 28px diameter pin badges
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
            p2.badgeX = Math.max(pinRadius, Math.min(w - pinRadius, p2.badgeX + Math.cos(angle) * shift));
            p2.badgeY = Math.max(pinRadius, Math.min(h - pinRadius, p2.badgeY + Math.sin(angle) * shift));
            p2.nudged = true;
          }
        }
      }

      // Leader line SVG container
      const svgLeader = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svgLeader.setAttribute("class", "pins-leader-svg");
      svgLeader.setAttribute("viewBox", `0 0 ${w} ${h}`);
      svgLeader.style.position = "absolute";
      svgLeader.style.top = "0";
      svgLeader.style.left = "0";
      svgLeader.style.width = "100%";
      svgLeader.style.height = "100%";
      svgLeader.style.pointerEvents = "none";
      overlayEl.appendChild(svgLeader);

      pinItems.forEach(p => {
        const c = p.callout;
        const sev = p.severity;

        // 1. Bounding box
        const box = document.createElement("div");
        box.className = `pin-box severity-${sev}`;
        box.id = `pinBox${p.index}`;
        box.style.left = `${p.bx}%`;
        box.style.top = `${p.by}%`;
        box.style.width = `${p.bw}%`;
        box.style.height = `${p.bh}%`;
        box.title = `#${p.index}: ${p.title}`;

        // 2. Leader line if nudged
        if (p.nudged) {
          const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
          line.setAttribute("x1", p.targetX.toFixed(1));
          line.setAttribute("y1", p.targetY.toFixed(1));
          line.setAttribute("x2", p.badgeX.toFixed(1));
          line.setAttribute("y2", p.badgeY.toFixed(1));
          line.setAttribute("stroke", "#ffffff");
          line.setAttribute("stroke-width", "1.6");
          line.setAttribute("stroke-dasharray", "3 2");
          line.setAttribute("opacity", "0.85");
          svgLeader.appendChild(line);

          const dot = document.createElement("div");
          dot.className = "pin-target-dot";
          dot.style.left = `${p.cxPercent}%`;
          dot.style.top = `${p.cyPercent}%`;
          overlayEl.appendChild(dot);
        }

        // 3. Constant-pixel Pin Badge (28px diameter)
        const pin = document.createElement("div");
        pin.className = `pin-marker dot-${sev}`;
        pin.id = `pinMarker${p.index}`;
        if (p.nudged) {
          pin.style.left = `${p.badgeX}px`;
          pin.style.top = `${p.badgeY}px`;
        } else {
          pin.style.left = `${p.cxPercent}%`;
          pin.style.top = `${p.cyPercent}%`;
        }
        pin.textContent = p.index;
        pin.title = `#${p.index}: ${p.title}`;

        if (interactive) {
          const highlight = (active) => {
            box.classList.toggle("active", active);
            pin.classList.toggle("active", active);
            const card = document.getElementById(`calloutCard${p.index}`);
            if (card) {
              card.classList.toggle("active", active);
              if (active) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }
          };

          box.addEventListener("mouseenter", () => highlight(true));
          box.addEventListener("mouseleave", () => highlight(false));
          pin.addEventListener("mouseenter", () => highlight(true));
          pin.addEventListener("mouseleave", () => highlight(false));
        }

        overlayEl.appendChild(box);
        overlayEl.appendChild(pin);
      });
    }
  };
  window.DrawingViewer = DrawingViewer;

  function setupInspectorControls() {
    const toggleBtns = document.querySelectorAll(".btn-toggle");
    toggleBtns.forEach(btn => {
      btn.addEventListener("click", () => {
        toggleBtns.forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        setInspectorMode(btn.dataset.mode);
      });
    });

    // Before/After Split Slider
    if (baSlider && baAfterLayer && baDivider) {
      baSlider.addEventListener("input", (e) => {
        const val = e.target.value;
        baAfterLayer.style.width = `${val}%`;
        baDivider.style.left = `${val}%`;
      });
    }

    // Lightbox Controls
    if (btnZoomImage) {
      btnZoomImage.addEventListener("click", () => {
        let activeSrc = inspectorOriginalImg.src;
        const isOverlay = activeInspectorMode === "overlay";

        if (activeInspectorMode === "damage" && inspectorDamageImg.src) {
          activeSrc = inspectorDamageImg.src;
        } else if (activeInspectorMode === "optimized" && inspectorOptimizedImg.src) {
          activeSrc = inspectorOptimizedImg.src;
        }

        lightboxImg.src = activeSrc;
        lightboxModal.style.display = "flex";

        const syncLightbox = () => {
          const bounds = DrawingViewer.syncFrameDimensions(lightboxWrapper, lightboxImg);
          const lightboxOverlay = document.getElementById("lightboxPinsOverlay");
          if (lightboxOverlay) {
            if (isOverlay && DrawingViewer.currentCallouts.length > 0) {
              lightboxOverlay.style.display = "block";
              DrawingViewer.renderPins(lightboxOverlay, DrawingViewer.currentCallouts, bounds?.renderW, bounds?.renderH, false);
            } else {
              lightboxOverlay.innerHTML = "";
              lightboxOverlay.style.display = "none";
            }
          }
        };

        if (lightboxImg.complete && lightboxImg.naturalWidth) {
          syncLightbox();
        } else {
          lightboxImg.onload = syncLightbox;
        }
      });
    }

    if (btnCloseLightbox) {
      btnCloseLightbox.addEventListener("click", () => {
        lightboxModal.style.display = "none";
      });
    }
    lightboxModal.addEventListener("click", (e) => {
      if (e.target === lightboxModal) lightboxModal.style.display = "none";
    });

    // Regenerate Image Button
    if (btnRegenerateImage) {
      btnRegenerateImage.addEventListener("click", async () => {
        if (!currentRunId) {
          showToast("No active run to regenerate image for.", "error");
          return;
        }
        const kind = activeInspectorMode === "optimized" ? "optimized" : "damage";
        inspectorSkeleton.style.display = "flex";
        try {
          const res = await fetch(`/api/runs/${currentRunId}/image`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind })
          });
          const data = await res.json();
          if (data.success && data.url) {
            const cacheBustedUrl = `${data.url}?t=${Date.now()}`;
            if (kind === "damage") {
              inspectorDamageImg.src = cacheBustedUrl;
            } else {
              inspectorOptimizedImg.src = cacheBustedUrl;
              baAfterImg.src = cacheBustedUrl;
            }
            inspectorProviderBadge.textContent = `Provider: ${data.provider?.toUpperCase() || 'SVG'}`;
            showToast(`${kind === 'optimized' ? 'Optimized design' : 'Damage simulation'} image refreshed!`, "success");
          } else {
            showToast(data.error || "Failed to regenerate image.", "error");
          }
        } catch (err) {
          showToast("Regenerate failed: " + err.message, "error");
        } finally {
          inspectorSkeleton.style.display = "none";
        }
      });
    }

    // Download Image Button
    if (btnDownloadImage) {
      btnDownloadImage.addEventListener("click", () => {
        if (activeInspectorMode === "damage" && inspectorDamageImg.src) {
          triggerDownload(inspectorDamageImg.src, `${currentRunId || 'sim'}_damage.svg`);
          return;
        }
        if (activeInspectorMode === "optimized" && inspectorOptimizedImg.src) {
          triggerDownload(inspectorOptimizedImg.src, `${currentRunId || 'sim'}_optimized.${new URL(inspectorOptimizedImg.src).pathname.toLowerCase().endsWith('.png') ? 'png' : 'svg'}`);
          return;
        }
        if (activeInspectorMode === "original" && inspectorOriginalImg.src) {
          triggerDownload(inspectorOriginalImg.src, "original_drawing.png");
          return;
        }

        // Annotated Overlay mode: Composite markers onto drawing at full natural resolution
        try {
          const img = inspectorOriginalImg;
          if (!img.naturalWidth || !img.naturalHeight) {
            triggerDownload(img.src, "annotated_drawing.png");
            return;
          }

          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext("2d");

          ctx.drawImage(img, 0, 0);

          const located = (DrawingViewer.currentCallouts || []).filter(c => c && c.located !== false && c.coords);
          const minDim = Math.min(canvas.width, canvas.height);
          const pinRadius = Math.max(14, Math.min(26, minDim * 0.025));
          const strokeWidth = Math.max(2, Math.min(5, minDim * 0.0035));
          const fontSize = Math.round(pinRadius * 0.88);

          located.forEach(c => {
            const raw = c.coords;
            const rx = (raw.x / 100) * canvas.width;
            const ry = (raw.y / 100) * canvas.height;
            const rw = (raw.w / 100) * canvas.width;
            const rh = (raw.h / 100) * canvas.height;
            const cx = rx + rw * 0.5;
            const cy = ry + rh * 0.5;

            const isCrit = (c.severity || "").toUpperCase() === "CRITICAL";
            const isHigh = (c.severity || "").toUpperCase() === "HIGH";
            const strokeColor = isCrit ? "#ef4444" : isHigh ? "#f97316" : "#eab308";
            const fillColor = isCrit ? "rgba(239, 68, 68, 0.3)" : isHigh ? "rgba(249, 115, 22, 0.25)" : "rgba(234, 179, 8, 0.2)";

            ctx.fillStyle = fillColor;
            ctx.fillRect(rx, ry, rw, rh);
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = strokeWidth;
            ctx.setLineDash([8, 4]);
            ctx.strokeRect(rx, ry, rw, rh);
            ctx.setLineDash([]);

            ctx.beginPath();
            ctx.arc(cx, cy, pinRadius, 0, Math.PI * 2);
            ctx.fillStyle = strokeColor;
            ctx.fill();
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 2.5;
            ctx.stroke();

            ctx.fillStyle = "#ffffff";
            ctx.font = `bold ${fontSize}px sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(String(c.index), cx, cy);
          });

          canvas.toBlob((blob) => {
            if (!blob) {
              triggerDownload(img.src, "annotated_drawing.png");
              return;
            }
            const url = URL.createObjectURL(blob);
            triggerDownload(url, `${currentRunId || 'run'}_annotated_drawing.png`);
            setTimeout(() => URL.revokeObjectURL(url), 5000);
          }, "image/png");
        } catch (e) {
          console.warn("Canvas export fallback:", e);
          triggerDownload(inspectorOriginalImg.src, "annotated_drawing.png");
        }
      });
    }

    function triggerDownload(url, filename) {
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }

    // Image load & error handlers
    const refreshViewerBounds = () => {
      const bounds = DrawingViewer.syncFrameDimensions(canvasWrapper, inspectorOriginalImg);
      if (bounds && DrawingViewer.currentCallouts.length > 0) {
        DrawingViewer.renderPins(inspectorPinsOverlay, DrawingViewer.currentCallouts, bounds.renderW, bounds.renderH, true);
      }
    };
    DrawingViewer.refreshBounds = refreshViewerBounds;

    inspectorOriginalImg.addEventListener("load", refreshViewerBounds);
    window.addEventListener("resize", refreshViewerBounds);

    // ResizeObserver for dynamic container adjustments
    if (window.ResizeObserver && canvasWrapper.parentElement) {
      const ro = new ResizeObserver(() => {
        refreshViewerBounds();
      });
      ro.observe(canvasWrapper.parentElement);
      DrawingViewer.resizeObserver = ro;
    }

    inspectorOriginalImg.addEventListener("error", () => {
      console.warn("inspectorOriginalImg load error on:", inspectorOriginalImg.src);
      if (previewImg.src && inspectorOriginalImg.src !== previewImg.src) {
        inspectorOriginalImg.src = previewImg.src;
        baBeforeImg.src = previewImg.src;
      }
    });

    inspectorDamageImg.addEventListener("error", () => {
      console.warn("inspectorDamageImg load error on:", inspectorDamageImg.src);
      if (inspectorOriginalImg.src && inspectorDamageImg.src !== inspectorOriginalImg.src) {
        inspectorDamageImg.src = inspectorOriginalImg.src;
      }
    });

    inspectorOptimizedImg.addEventListener("error", () => {
      console.warn("inspectorOptimizedImg load error on:", inspectorOptimizedImg.src);
      if (inspectorOriginalImg.src && inspectorOptimizedImg.src !== inspectorOriginalImg.src) {
        inspectorOptimizedImg.src = inspectorOriginalImg.src;
      }
    });
  }
  setupInspectorControls();

  function setInspectorMode(mode) {
    activeInspectorMode = mode;
    DrawingViewer.activeMode = mode;

    // Synchronize toggle buttons active class
    const toggleBtns = document.querySelectorAll(".btn-toggle");
    toggleBtns.forEach(btn => {
      if (btn.dataset.mode === mode) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });

    // Reset visibility
    inspectorOriginalImg.style.display = "none";
    inspectorPinsOverlay.style.display = "none";
    inspectorSvgOverlay.style.display = "none";
    inspectorDamageImg.style.display = "none";
    inspectorOptimizedImg.style.display = "none";
    beforeAfterContainer.style.display = "none";

    // Guarantee image source is set if empty
    if (!inspectorOriginalImg.src || inspectorOriginalImg.src === window.location.href || inspectorOriginalImg.src.endsWith("/")) {
      if (previewImg.src) {
        inspectorOriginalImg.src = previewImg.src;
        baBeforeImg.src = previewImg.src;
      }
    }

    if (mode === "overlay") {
      inspectorOriginalImg.style.display = "block";
      inspectorPinsOverlay.style.display = "block";
    } else if (mode === "original") {
      inspectorOriginalImg.style.display = "block";
    } else if (mode === "damage") {
      if (!inspectorDamageImg.src || inspectorDamageImg.src.endsWith("/")) {
        inspectorDamageImg.src = inspectorOriginalImg.src;
      }
      inspectorDamageImg.style.display = "block";
    } else if (mode === "optimized") {
      if (!inspectorOptimizedImg.src || inspectorOptimizedImg.src.endsWith("/")) {
        inspectorOptimizedImg.src = inspectorOriginalImg.src;
      }
      inspectorOptimizedImg.style.display = "block";
    } else if (mode === "slider") {
      if (!baBeforeImg.src || baBeforeImg.src.endsWith("/")) {
        baBeforeImg.src = inspectorOriginalImg.src;
      }
      if (!baAfterImg.src || baAfterImg.src.endsWith("/")) {
        baAfterImg.src = inspectorOptimizedImg.src || inspectorDamageImg.src || inspectorOriginalImg.src;
      }
      beforeAfterContainer.style.display = "block";
    }

    // Recompute bounds on view toggle (especially since display changes)
    setTimeout(() => {
      const bounds = DrawingViewer.syncFrameDimensions(canvasWrapper, inspectorOriginalImg);
      if (bounds && mode === "overlay") {
        DrawingViewer.renderPins(inspectorPinsOverlay, DrawingViewer.currentCallouts, bounds.renderW, bounds.renderH, true);
      }
    }, 20);
  }

  // Render constant-pixel pins & percentage boxes through DrawingViewer
  function renderInspectorPins(callouts = []) {
    DrawingViewer.currentCallouts = callouts || [];
    const bounds = DrawingViewer.syncFrameDimensions(canvasWrapper, inspectorOriginalImg);
    DrawingViewer.renderPins(inspectorPinsOverlay, DrawingViewer.currentCallouts, bounds?.renderW, bounds?.renderH, true);

    if (!inspectorOriginalImg.complete && !inspectorOriginalImg._pinLoadAttached) {
      inspectorOriginalImg._pinLoadAttached = true;
      inspectorOriginalImg.addEventListener("load", () => {
        if (DrawingViewer.refreshBounds) {
          DrawingViewer.refreshBounds();
        } else {
          const b = DrawingViewer.syncFrameDimensions(canvasWrapper, inspectorOriginalImg);
          if (b && DrawingViewer.currentCallouts.length > 0) {
            DrawingViewer.renderPins(inspectorPinsOverlay, DrawingViewer.currentCallouts, b.renderW, b.renderH, true);
          }
        }
      });
    }
  }

  // ----------------------------------------------------------------
  // 6. Progressive & Final Result Renderers
  // ----------------------------------------------------------------
  function renderPartialResults(agentName, data) {
    if (!data) return;
    resultsSection.style.display = "block";

    if (agentName === "vision") {
      populateTabDeconstruction(data);
    } else if (agentName === "scenarios") {
      populateTabScenarios(data);
    } else if (agentName === "structural") {
      populateTabIntegrity(data);
      // Lowest FoS badge
      document.getElementById("statFoS").textContent = data.structural_health_summary?.lowest_factor_of_safety || "N/A";
      document.getElementById("statGaps").textContent = data.design_gaps_identified?.length || 0;
    } else if (agentName === "highlight") {
      setInspectorMode("overlay");
      renderCalloutsSidebar(data.callouts || []);
      renderInspectorPins(data.callouts || []);
      document.getElementById("statFailures").textContent = data.callouts?.length || 0;

      const highlightImg = resolveWebImageUrl(data.original_image_url) || inspectorOriginalImg.src || previewImg.src;
      if (highlightImg) {
        inspectorOriginalImg.src = highlightImg;
        baBeforeImg.src = highlightImg;
      }
      if (data.ai_simulation_image_url) {
        inspectorDamageImg.src = resolveWebImageUrl(data.ai_simulation_image_url);
        inspectorProviderBadge.textContent = `Provider: ${(data.damage_provider || 'SVG').toUpperCase()}`;
      }
      if (data.optimized_image_url) {
        inspectorOptimizedImg.src = resolveWebImageUrl(data.optimized_image_url);
        baAfterImg.src = resolveWebImageUrl(data.optimized_image_url);
      }
    } else if (agentName === "optimization") {
      populateTabOptimization(data);
    } else if (agentName === "report") {
      populateTabReport(data);
    }
  }

  function renderResults(res) {
    if (!res) return;
    currentResults = res;
    resultsSection.style.display = "block";
    resultsSection.scrollIntoView({ behavior: "smooth" });

    const agents = res.agents || {};
    const report = agents.report || {};
    const structural = agents.structural || {};
    const vision = agents.vision || {};
    const scenarios = agents.scenarios || {};
    const highlight = agents.highlight || {};
    const optimization = agents.optimization || {};

    // Base Images Setup with robust path normalization
    const displayImgSrc = 
      resolveWebImageUrl(highlight.original_image_url) ||
      resolveWebImageUrl(res.imageUrl) ||
      resolveWebImageUrl(res.imagePath) ||
      inspectorOriginalImg.src ||
      previewImg.src;

    if (displayImgSrc) {
      inspectorOriginalImg.src = displayImgSrc;
      baBeforeImg.src = displayImgSrc;
    }

    const damageUrl = resolveWebImageUrl(highlight.ai_simulation_image_url || highlight.damage_image_url);
    if (damageUrl) {
      inspectorDamageImg.src = damageUrl;
      inspectorProviderBadge.textContent = `Provider: ${(highlight.damage_provider || 'SVG').toUpperCase()}`;
    }

    const optUrl = resolveWebImageUrl(highlight.optimized_image_url);
    if (optUrl) {
      inspectorOptimizedImg.src = optUrl;
      baAfterImg.src = optUrl;
      inspectorProviderBadge.textContent = `Optimized provider: ${(highlight.optimized_provider || "unknown").toUpperCase()}`;
    } else {
      inspectorOptimizedImg.removeAttribute("src");
      baAfterImg.removeAttribute("src");
      if (highlight.optimized_error) {
        inspectorProviderBadge.textContent = "Optimized generation failed";
        showToast(highlight.optimized_error, "error");
      }
    }

    // A. Executive Verdict Banner
    const verdict = report.executive_verdict || {};
    const verdictBanner = document.getElementById("verdictBanner");
    const verdictBadge = document.getElementById("verdictBadge");
    const verdictHeadline = document.getElementById("verdictHeadline");
    const verdictSummary = document.getElementById("verdictSummary");

    const statusStr = (verdict.status || "EVALUATED").toUpperCase();
    verdictBadge.textContent = statusStr;
    verdictHeadline.textContent = verdict.headline || "Engineering Design Assessment";
    verdictSummary.textContent = verdict.summary || structural.integrity_verdict_notes || "Multi-agent evaluation completed.";

    if (statusStr.includes("FAIL") || statusStr.includes("CRITICAL")) {
      verdictBanner.className = "verdict-banner verdict-critical";
    } else if (statusStr.includes("CONDITIONAL") || statusStr.includes("MARGINAL")) {
      verdictBanner.className = "verdict-banner verdict-conditional";
    } else {
      verdictBanner.className = "verdict-banner verdict-pass";
    }

    document.getElementById("statFoS").textContent = structural.structural_health_summary?.lowest_factor_of_safety || "N/A";
    document.getElementById("statGaps").textContent = structural.design_gaps_identified?.length || 0;
    document.getElementById("statFailures").textContent = highlight.callouts?.length || 0;

    // B. Inspector Pins & Callout Sidebar (Filter CRITICAL, HIGH, MODERATE vs LOW)
    setInspectorMode("overlay");
    renderInspectorPins(highlight.callouts || []);
    renderCalloutsSidebar(highlight.callouts || []);

    // C. Populate Deep-Dive Tabs
    populateTabDeconstruction(vision);
    populateTabScenarios(scenarios);
    populateTabIntegrity(structural);
    populateTabOptimization(optimization);
    populateTabReport(report);

    // D. Populate AI Evidence Dashboard (BAI505)
    if (window.GenAILabSuite && typeof window.GenAILabSuite.renderRunEvidence === "function") {
      window.GenAILabSuite.renderRunEvidence(run);
    }
  }

  // Callouts Sidebar with Severity Filtering and Unlocated Honesty
  function renderCalloutsSidebar(callouts = []) {
    calloutsList.innerHTML = "";
    lowCalloutsList.innerHTML = "";

    const severeCallouts = callouts.filter(c => (c.severity || "").toUpperCase() !== "LOW");
    const lowCallouts = callouts.filter(c => (c.severity || "").toUpperCase() === "LOW");

    if (severeCallouts.length === 0) {
      calloutsList.innerHTML = `<p class="text-muted" style="padding: 12px;">No critical or high failure points flagged.</p>`;
    } else {
      severeCallouts.forEach(c => {
        const severityClass = (c.severity || "MODERATE").toLowerCase();
        const isLocated = c.located !== false && !!c.coords;
        const card = document.createElement("div");
        card.className = `callout-card severity-${severityClass}${!isLocated ? ' callout-unlocated' : ''}`;
        card.id = `calloutCard${c.index}`;

        const unlocatedBadge = !isLocated ? `
          <span class="badge-not-visible" title="This component or failure mechanism is not visible in the technical schematic">
            👁 Not visible in drawing
          </span>` : "";

        const unlocatedNote = !isLocated ? `
          <div class="callout-unlocated-note">
            <strong>Grounding Audit:</strong> ${escapeHTML(c.unlocated_reason || 'Component is subterranean, concealed internally, or omitted from this 2D view.')}
          </div>` : "";

        card.innerHTML = `
          <div class="callout-header">
            <span class="callout-pin-num${!isLocated ? ' unlocated' : ''}">#${c.index}</span>
            <span class="gap-severity ${severityClass}">${escapeHTML(c.severity)}</span>
            ${unlocatedBadge}
          </div>
          <div class="callout-title">${escapeHTML(c.title)}</div>
          <div class="callout-type">Mode: ${escapeHTML(c.failure_type || 'Stress Concentration')}</div>
          <div class="callout-desc">${escapeHTML(c.description || '')}</div>
          ${unlocatedNote}
        `;

        if (isLocated) {
          card.addEventListener("mouseenter", () => {
            document.getElementById(`pinBox${c.index}`)?.classList.add("active");
            document.getElementById(`pinMarker${c.index}`)?.classList.add("active");
          });
          card.addEventListener("mouseleave", () => {
            document.getElementById(`pinBox${c.index}`)?.classList.remove("active");
            document.getElementById(`pinMarker${c.index}`)?.classList.remove("active");
          });
          card.addEventListener("click", () => {
            const pin = document.getElementById(`pinMarker${c.index}`);
            if (pin) {
              pin.classList.add("active");
              setTimeout(() => pin.classList.remove("active"), 1500);
            }
          });
        }

        calloutsList.appendChild(card);
      });
    }

    // LOW SEVERITY COLLAPSED SECTION
    if (lowCallouts.length > 0) {
      lowSeveritySection.style.display = "block";
      lowSeverityCount.textContent = lowCallouts.length;
      lowCallouts.forEach(c => {
        const isLocated = c.located !== false && !!c.coords;
        const item = document.createElement("div");
        item.className = "callout-card severity-low";
        const unlocatedBadge = !isLocated ? `
          <span class="badge-not-visible" title="Not visible in drawing">
            👁 Not visible in drawing
          </span>` : "";

        item.innerHTML = `
          <div class="callout-header">
            <span class="callout-pin-num${!isLocated ? ' unlocated' : ''}">#${c.index}</span>
            <span class="gap-severity low">LOW</span>
            ${unlocatedBadge}
          </div>
          <div class="callout-title">${escapeHTML(c.title)}</div>
          <div class="callout-desc">${escapeHTML(c.description || '')}</div>
        `;
        lowCalloutsList.appendChild(item);
      });
    } else {
      lowSeveritySection.style.display = "none";
    }
  }

  // Tab 1: Structural Deconstruction
  function populateTabDeconstruction(vision = {}) {
    const deconstructionMeta = document.getElementById("deconstructionMeta");
    const dims = vision.overall_dimensions || {};
    deconstructionMeta.innerHTML = `
      <span class="card-badge">System: <strong>${escapeHTML(vision.system_type || 'Engineering Structure')}</strong></span>
      <span class="card-badge">Envelope: <strong>${escapeHTML(dims.length || 'N/A')} × ${escapeHTML(dims.width || 'N/A')} × ${escapeHTML(dims.height || 'N/A')}</strong></span>
      <span class="card-badge">Complexity: <strong>${escapeHTML(vision.geometric_complexity_rating || 'Standard')}</strong></span>
    `;

    const tableElementsBody = document.querySelector("#tableElements tbody");
    tableElementsBody.innerHTML = (vision.structural_elements || []).map(el => `
      <tr>
        <td><code>${escapeHTML(el.id || '-')}</code></td>
        <td><strong>${escapeHTML(el.name || '-')}</strong></td>
        <td>${escapeHTML(el.category || '-')}</td>
        <td>${escapeHTML(el.dimensions || '-')}</td>
        <td>${escapeHTML(el.material || '-')}</td>
        <td>${escapeHTML(el.role || '-')}</td>
      </tr>
    `).join("") || `<tr><td colspan="6" class="text-muted">No members cataloged.</td></tr>`;

    const tableFastenersBody = document.querySelector("#tableFasteners tbody");
    tableFastenersBody.innerHTML = (vision.fasteners_and_connections || []).map(f => `
      <tr>
        <td><strong>${escapeHTML(f.type || '-')}</strong></td>
        <td>${escapeHTML(f.location || '-')}</td>
        <td>${escapeHTML(f.quantity_or_length || '-')}</td>
        <td>${escapeHTML(f.specifications || '-')}</td>
        <td><code>${escapeHTML(f.fixity || '-')}</code></td>
      </tr>
    `).join("") || `<tr><td colspan="5" class="text-muted">No fasteners or connections identified.</td></tr>`;

    // Assembly Hierarchy Table
    const tableAssemblyHierarchyBody = document.querySelector("#tableAssemblyHierarchy tbody");
    tableAssemblyHierarchyBody.innerHTML = (vision.assembly_hierarchy || []).map(h => `
      <tr>
        <td><strong>${escapeHTML(h.joint_name || '-')}</strong></td>
        <td>${escapeHTML(Array.isArray(h.members_joined) ? h.members_joined.join(", ") : h.members_joined || '-')}</td>
        <td>${escapeHTML(h.connection_method || '-')}</td>
        <td>${escapeHTML(h.load_transfer_path || '-')}</td>
      </tr>
    `).join("") || `<tr><td colspan="4" class="text-muted">Assembly hierarchy not available.</td></tr>`;

    // Detected Annotations
    const detectedAnnotationsBox = document.getElementById("detectedAnnotationsBox");
    const annotations = vision.detected_annotations || [];
    if (annotations.length > 0) {
      detectedAnnotationsBox.innerHTML = annotations.map(a => `<div class="annotation-item">📝 ${escapeHTML(a)}</div>`).join("");
    } else {
      detectedAnnotationsBox.innerHTML = `<span class="text-muted">No explicit annotations detected on diagram.</span>`;
    }
  }

  // Tab 2: Scenarios & Loads
  function populateTabScenarios(scenarios = {}) {
    const env = scenarios.environmental_profile || {};
    const envCardsGrid = document.getElementById("envCardsGrid");
    envCardsGrid.innerHTML = `
      <div class="env-card">
        <div class="env-card-label">Intended Environment</div>
        <div class="env-card-val">${escapeHTML(env.intended_environment || 'Standard Riparian / Urban')}</div>
      </div>
      <div class="env-card">
        <div class="env-card-label">Operating Temperature</div>
        <div class="env-card-val">${escapeHTML(String(env.temperature_range?.min_celsius ?? '-15'))}°C to ${escapeHTML(String(env.temperature_range?.max_celsius ?? '+45'))}°C</div>
      </div>
      <div class="env-card">
        <div class="env-card-label">Corrosion Exposure</div>
        <div class="env-card-val">${escapeHTML(env.corrosion_category || 'ISO 12944 C4 High')}</div>
      </div>
      <div class="env-card">
        <div class="env-card-label">Weather & Atmospheric</div>
        <div class="env-card-val" style="font-size: 13px; font-weight: normal;">${escapeHTML(env.humidity_and_weather || 'Moisture, cyclic loads, freeze-thaw')}</div>
      </div>
    `;

    const loadCasesGrid = document.getElementById("loadCasesGrid");
    loadCasesGrid.innerHTML = (scenarios.load_cases || []).map(lc => `
      <div class="load-case-card">
        <div class="load-case-title">${escapeHTML(lc.name || lc.case_id)}</div>
        <div class="load-case-type">${escapeHTML(lc.type || 'Load Case')}</div>
        <div class="load-case-vals">${escapeHTML(lc.primary_load_values || '')}</div>
        <div class="load-case-desc">${escapeHTML(lc.description || '')}</div>
      </div>
    `).join("");

    // Governing Criteria
    const governingCriteriaBox = document.getElementById("governingCriteriaBox");
    const criteria = scenarios.governing_design_criteria || [];
    if (criteria.length > 0) {
      governingCriteriaBox.innerHTML = criteria.map(c => `<div class="criteria-item">✓ ${escapeHTML(c)}</div>`).join("");
    } else {
      governingCriteriaBox.innerHTML = `<span class="text-muted">Standard building and civil codes apply.</span>`;
    }
  }

  // Tab 3: Integrity & Gaps
  function populateTabIntegrity(structural = {}) {
    const gapsList = document.getElementById("gapsList");
    const gaps = structural.design_gaps_identified || [];
    gapsList.innerHTML = gaps.map(g => {
      const sev = (g.severity || 'HIGH').toLowerCase();
      return `
        <div class="gap-item">
          <div class="gap-item-header">
            <span class="gap-item-title">${escapeHTML(g.title || 'Design Gap')}</span>
            <span class="gap-severity ${sev}">${escapeHTML(g.severity || 'HIGH')}</span>
          </div>
          <div class="gap-desc">${escapeHTML(g.description || '')}</div>
          <div class="gap-remedy"><strong>Where to Fill:</strong> ${escapeHTML(g.where_to_fill || '')}</div>
          ${g.consequence_if_unfilled ? `<div class="gap-consequence" style="margin-top:6px;font-size:12px;color:#f87171"><strong>Consequence if Unfilled:</strong> ${escapeHTML(g.consequence_if_unfilled)}</div>` : ''}
        </div>
      `;
    }).join("") || `<p class="text-muted">No structural gaps detected.</p>`;

    const tableFailureModesBody = document.querySelector("#tableFailureModes tbody");
    tableFailureModesBody.innerHTML = (structural.failure_modes_analyzed || []).map(fm => {
      const sev = (fm.severity || 'MODERATE').toLowerCase();
      return `
        <tr>
          <td><strong>${escapeHTML(fm.mode_name || '-')}</strong></td>
          <td>${escapeHTML(fm.component_affected || '-')}</td>
          <td><code>${escapeHTML(fm.calculated_stress_or_load || '-')}</code></td>
          <td><strong>${escapeHTML(String(fm.factor_of_safety || '-'))}</strong></td>
          <td><span class="gap-severity ${sev}">${escapeHTML(fm.severity || '-')}</span></td>
          <td>${escapeHTML(fm.failure_mechanics || '-')}</td>
        </tr>
      `;
    }).join("") || `<tr><td colspan="6" class="text-muted">No failure modes calculated.</td></tr>`;

    const sust = structural.sustainability_and_durability || {};
    document.getElementById("sustainabilityBox").innerHTML = `
      <div class="env-cards-grid">
        <div class="env-card">
          <div class="env-card-label">Verdict</div>
          <div class="env-card-val">${escapeHTML(sust.overall_verdict || 'Conditionally Sustainable')}</div>
        </div>
        <div class="env-card">
          <div class="env-card-label">Est. Service Life</div>
          <div class="env-card-val">${escapeHTML(sust.lifespan_estimate || '75 Years')}</div>
        </div>
        <div class="env-card">
          <div class="env-card-label">Durability & Maintenance</div>
          <div class="env-card-val" style="font-size: 13px; font-weight: normal;">${escapeHTML(sust.corrosion_and_weather_risk || 'Regular inspection required')}</div>
        </div>
      </div>
    `;

    // Durability recommendations
    const durabilityRecsList = document.getElementById("durabilityRecsList");
    const recs = sust.durability_recommendations || [];
    if (recs.length > 0) {
      durabilityRecsList.innerHTML = recs.map(r => `<li>🛡️ ${escapeHTML(r)}</li>`).join("");
    } else {
      durabilityRecsList.innerHTML = `<li class="text-muted">Standard periodic inspection recommended.</li>`;
    }
  }

  // Tab 4: Design Optimization
  function populateTabOptimization(optimization = {}) {
    const optBanner = document.getElementById("optPerformanceBanner");
    const perf = optimization.predicted_performance_after_optimization || {};
    optBanner.innerHTML = `
      <div class="opt-stat-card">
        <span class="opt-stat-label">Projected Overall FoS</span>
        <span class="opt-stat-val">${escapeHTML(String(perf.projected_overall_fos || '2.25'))}</span>
      </div>
      <div class="opt-stat-card">
        <span class="opt-stat-label">Deflection Reduction</span>
        <span class="opt-stat-val">${escapeHTML(perf.deflection_reduction_percent || 'Significant')}</span>
      </div>
      <div class="opt-stat-card">
        <span class="opt-stat-label">Fatigue Life Extension</span>
        <span class="opt-stat-val">${escapeHTML(perf.fatigue_life_extension || '> 80 Years')}</span>
      </div>
      <div class="opt-stat-card">
        <span class="opt-stat-label">Code Compliance</span>
        <span class="opt-stat-val" style="font-size: 13.5px; font-weight: 600;">${escapeHTML(perf.compliance_status || 'Compliant with Codes')}</span>
      </div>
    `;

    const remediationCards = document.getElementById("remediationCards");
    remediationCards.innerHTML = (optimization.remediation_actions || []).map(rem => `
      <div class="remediation-card">
        <div class="rem-header">
          <span class="rem-target">${escapeHTML(rem.target_component_or_gap || 'Component Fix')}</span>
          <span class="rem-action-type">${escapeHTML(rem.action_type || 'Reinforcement')}</span>
        </div>
        <div class="rem-spec-box">
          <div><span style="color:var(--text-muted)">Current:</span><br><strong>${escapeHTML(rem.current_specification || '-')}</strong></div>
          <div><span style="color:#60a5fa">Recommended:</span><br><strong>${escapeHTML(rem.recommended_specification || '-')}</strong></div>
        </div>
        <div class="rem-justification">${escapeHTML(rem.engineering_justification || '')}</div>
        <div class="rem-deltas">
          <span>FoS Gain: ${escapeHTML(rem.fos_improvement || 'Significant')}</span>
          <span>Mass Delta: ${escapeHTML(rem.mass_impact || '~0%')}</span>
          <span>Cost Impact: ${escapeHTML(rem.cost_impact || 'Minimal')}</span>
        </div>
      </div>
    `).join("") || `<p class="text-muted">No remediations required.</p>`;

    const tableMaterialsBody = document.querySelector("#tableMaterials tbody");
    tableMaterialsBody.innerHTML = (optimization.material_comparison_table || []).map(m => `
      <tr>
        <td><strong>${escapeHTML(m.option_name || '-')}</strong></td>
        <td>${escapeHTML(m.material || '-')}</td>
        <td>${escapeHTML(m.yield_strength || '-')}</td>
        <td>${escapeHTML(m.durability_and_corrosion || '-')}</td>
        <td>${escapeHTML(m.cost_index || '-')}</td>
        <td><span class="card-badge">${escapeHTML(m.recommendation || '-')}</span></td>
      </tr>
    `).join("") || `<tr><td colspan="6" class="text-muted">No material alternatives modeled.</td></tr>`;
  }

  // Tab 5: Master Engineering Report
  function populateTabReport(report = {}) {
    const verdict = report.executive_verdict || {};
    const statusStr = (verdict.status || "EVALUATED").toUpperCase();
    const repDoc = document.getElementById("reportDocument");

    repDoc.innerHTML = `
      <div class="rep-header-block">
        <div class="rep-title">BeforeYouBuild AI — Comprehensive Engineering Assessment</div>
        <div class="rep-subtitle">Project: ${escapeHTML(componentNameInput.value || 'Engineering Design')} | Date: ${new Date().toLocaleDateString()} | Multi-Agent Simulation</div>
      </div>

      <div class="rep-section">
        <h4>1. Executive Sign-Off & Verdict</h4>
        <div class="verdict-banner verdict-${statusStr.includes("FAIL") ? "critical" : statusStr.includes("CONDITIONAL") ? "conditional" : "pass"}">
          <div class="verdict-main">
            <div class="verdict-badge">${statusStr}</div>
            <div>
              <div class="verdict-headline">${escapeHTML(verdict.headline || '')}</div>
              <div class="verdict-summary">${escapeHTML(verdict.summary || '')}</div>
            </div>
          </div>
        </div>
      </div>

      <div class="rep-section">
        <h4>2. Ranked Critical Risks & Gaps Summary</h4>
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr><th>Rank</th><th>Risk Title</th><th>Severity</th><th>Location</th><th>Remedy</th></tr>
            </thead>
            <tbody>
              ${(report.critical_risks_and_gaps_summary || []).map(r => `
                <tr>
                  <td><strong>#${r.rank || '-'}</strong></td>
                  <td><strong>${escapeHTML(r.risk_title || '-')}</strong></td>
                  <td><span class="gap-severity ${(r.severity || 'HIGH').toLowerCase()}">${escapeHTML(r.severity || '-')}</span></td>
                  <td>${escapeHTML(r.location || '-')}</td>
                  <td>${escapeHTML(r.remedy || '-')}</td>
                </tr>
              `).join("") || `<tr><td colspan="5" class="text-muted">No high risks identified.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <div class="rep-section">
        <h4>3. Actionable Next Steps</h4>
        <ol style="margin-left: 20px; color: var(--text-main); font-size: 13.5px;">
          ${(report.actionable_next_steps || []).map(step => `<li style="padding: 4px 0;">${escapeHTML(step)}</li>`).join("")}
        </ol>
      </div>

      <div class="rep-section">
        <h4>4. Independent Verification Audit</h4>
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr><th>Audit Check</th><th>Status</th><th>Engineering Findings</th></tr>
            </thead>
            <tbody>
              ${(report.verification_audit || []).map(v => `
                <tr>
                  <td><strong>${escapeHTML(v.check_name || '-')}</strong></td>
                  <td><code>${escapeHTML(v.status || 'Verified')}</code></td>
                  <td>${escapeHTML(v.details || '-')}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>

      <div class="rep-section">
        <h4>5. Assumptions and Limitations</h4>
        <ul style="margin-left: 20px; color: var(--text-muted); font-size: 13px;">
          ${(report.assumptions_and_limitations || []).map(a => `<li style="padding: 3px 0;">${escapeHTML(a)}</li>`).join("")}
        </ul>
      </div>

      <div class="rep-section">
        <p style="font-size: 12px; color: var(--text-dim); border-top: 1px solid var(--border); padding-top: 12px;">
          <strong>Engineering Disclaimer:</strong> ${escapeHTML(report.sign_off_note || 'This multi-agent simulation provides engineering decision-support screening and risk evaluation. Physical manufacturing or building construction of safety-critical elements should undergo stamped review by a licensed professional engineer.')}
        </p>
      </div>
    `;
  }

  // ----------------------------------------------------------------
  // 7. Tabs Switching
  // ----------------------------------------------------------------
  const tabBtns = document.querySelectorAll(".tab-btn");
  const tabPanes = document.querySelectorAll(".tab-pane");
  tabBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      tabBtns.forEach(b => b.classList.remove("active"));
      tabPanes.forEach(p => p.classList.remove("active"));
      btn.classList.add("active");
      const target = document.getElementById(btn.dataset.tab);
      if (target) target.classList.add("active");
    });
  });

  // ----------------------------------------------------------------
  // 8. Try Demo Button Handler
  // ----------------------------------------------------------------
  btnTryDemo.addEventListener("click", async () => {
    btnTryDemo.disabled = true;
    showToast("Loading pre-recorded River Crossing Bridge benchmark demo...", "info");

    try {
      const res = await fetch("/api/demo");
      if (!res.ok) throw new Error("Demo fixture not found on server.");
      const demoData = await res.json();

      // Populate Inputs
      componentNameInput.value = demoData.componentName || "River Crossing Bridge Blueprint";
      systemTypeSelect.value = demoData.systemType || "Civil Structure / Bridge / Truss";
      applicationNotesInput.value = "Riparian highway crossing subject to monsoon flood scour, freeze-thaw cycles, and heavy transport traffic.";

      // Preview Image
      previewImg.src = "/demo/river-crossing-bridge.png";
      dropContent.style.display = "none";
      previewBox.style.display = "flex";
      fileMeta.textContent = "river-crossing-bridge.png (Sample Demo Blueprint)";

      // Show Notice Banner & Render
      demoNoticeBanner.style.display = "flex";
      pipelineCard.style.display = "none";
      renderResults(demoData);
      showToast("Demo loaded successfully!", "success");
    } catch (err) {
      showToast("Failed to load demo: " + err.message, "error");
    } finally {
      btnTryDemo.disabled = false;
    }
  });

  // ----------------------------------------------------------------
  // 9. Run History Drawer
  // ----------------------------------------------------------------
  btnOpenHistory.addEventListener("click", async () => {
    historyDrawerBackdrop.style.display = "block";
    historyList.innerHTML = "<div class='text-muted' style='padding: 16px;'>Fetching previous runs...</div>";

    try {
      const res = await fetch("/api/runs");
      const data = await res.json();
      const runs = data.runs || [];

      if (runs.length === 0) {
        historyList.innerHTML = "<div class='text-muted' style='padding: 16px;'>No saved runs found. Launch an analysis first.</div>";
        return;
      }

      historyList.innerHTML = runs.map(r => `
        <div class="history-item" data-runid="${escapeHTML(r.id)}">
          <div class="history-header">
            <span class="history-name">${escapeHTML(r.componentName || 'Component')}</span>
            <span class="gap-severity ${r.verdict?.toLowerCase().includes('fail') ? 'critical' : r.verdict?.toLowerCase().includes('cond') ? 'high' : 'low'}">${escapeHTML(r.verdict || 'Assessed')}</span>
          </div>
          <div class="history-meta">
            ${r.startedAt ? new Date(r.startedAt).toLocaleString() : 'Past Run'} • FoS: ${escapeHTML(String(r.foS || 'N/A'))} • ${r.failuresCount} Zones
          </div>
        </div>
      `).join("");

      document.querySelectorAll(".history-item").forEach(item => {
        item.addEventListener("click", async () => {
          const runId = item.dataset.runid;
          historyDrawerBackdrop.style.display = "none";
          showToast(`Loading run ${runId}...`, "info");
          try {
            const runRes = await fetch(`/api/runs/${runId}`);
            const runData = await runRes.json();
            if (runData.run) {
              demoNoticeBanner.style.display = "none";
              pipelineCard.style.display = "none";
              renderResults(runData.run);
              showToast(`Loaded ${runData.run.componentName || 'run'}!`, "success");
            }
          } catch (e) {
            showToast("Failed to load run: " + e.message, "error");
          }
        });
      });
    } catch (err) {
      historyList.innerHTML = `<div class='text-danger' style='padding: 16px;'>Error: ${escapeHTML(err.message)}</div>`;
    }
  });

  btnCloseHistory.addEventListener("click", () => {
    historyDrawerBackdrop.style.display = "none";
  });
  historyDrawerBackdrop.addEventListener("click", (e) => {
    if (e.target === historyDrawerBackdrop) historyDrawerBackdrop.style.display = "none";
  });

  // Download JSON
  if (btnDownloadJson) {
    btnDownloadJson.addEventListener("click", () => {
      if (!currentResults) {
        showToast("No analysis results to download.", "error");
        return;
      }
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(currentResults, null, 2));
      const a = document.createElement("a");
      a.href = dataStr;
      a.download = `${currentRunId || 'engineering'}_assessment.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    });
  }

  // HTML Escaping Utility
  function escapeHTML(str) {
    if (str === null || str === undefined) return "";
    return String(str).replace(/[&<>'"]/g, tag => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[tag] || tag));
  }

  // ----------------------------------------------------------------
  // 10. Generative AI & CV Lab Suite (BAI505) Interactive Controls
  // ----------------------------------------------------------------
  const btnApplyRaw = document.getElementById("btnApplyRaw");
  const btnApplyCLAHE = document.getElementById("btnApplyCLAHE");
  const btnApplyCanny = document.getElementById("btnApplyCanny");
  const genaiCvCanvas = document.getElementById("genaiCvCanvas");
  const histRawCanvas = document.getElementById("histRawCanvas");
  const ddpmSlider = document.getElementById("ddpmSlider");
  const ddpmStepVal = document.getElementById("ddpmStepVal");
  const diffusionCanvas = document.getElementById("diffusionCanvas");

  function refreshGenAILab() {
    if (!inspectorOriginalImg || !inspectorOriginalImg.complete || !inspectorOriginalImg.naturalWidth) return;
    const pixelObj = window.GenAILabSuite.getImagePixels(inspectorOriginalImg);
    if (!pixelObj) return;

    window.GenAILabSuite.setRawImage(pixelObj.imageData);

    // Initial render of raw image on both canvases
    if (genaiCvCanvas) {
      genaiCvCanvas.width = pixelObj.width;
      genaiCvCanvas.height = pixelObj.height;
      genaiCvCanvas.getContext("2d").putImageData(pixelObj.imageData, 0, 0);
    }

    if (diffusionCanvas) {
      diffusionCanvas.width = pixelObj.width;
      diffusionCanvas.height = pixelObj.height;
      diffusionCanvas.getContext("2d").putImageData(pixelObj.imageData, 0, 0);
    }

    if (histRawCanvas) {
      const hist = window.GenAILabSuite.computeHistogram(pixelObj.imageData);
      window.GenAILabSuite.renderHistogramCanvas("histRawCanvas", hist, "Raw Blueprint Histogram");
    }
  }

  if (inspectorOriginalImg) {
    inspectorOriginalImg.addEventListener("load", refreshGenAILab);
  }

  if (btnApplyRaw) {
    btnApplyRaw.addEventListener("click", () => {
      refreshGenAILab();
      showToast("Raw blueprint restored.", "info");
    });
  }

  if (btnApplyCLAHE) {
    btnApplyCLAHE.addEventListener("click", () => {
      if (!inspectorOriginalImg || !genaiCvCanvas) return;
      const pixelObj = window.GenAILabSuite.getImagePixels(inspectorOriginalImg);
      if (!pixelObj) return;
      const enhanced = window.GenAILabSuite.applyCLAHE(pixelObj.imageData, 2.5);
      genaiCvCanvas.getContext("2d").putImageData(enhanced, 0, 0);
      const hist = window.GenAILabSuite.computeHistogram(enhanced);
      window.GenAILabSuite.renderHistogramCanvas("histRawCanvas", hist, "CLAHE Enhanced Histogram", "#34d399");
      showToast("CLAHE Contrast Equalization applied (Module 1).", "success");
    });
  }

  if (btnApplyCanny) {
    btnApplyCanny.addEventListener("click", () => {
      if (!inspectorOriginalImg || !genaiCvCanvas) return;
      const pixelObj = window.GenAILabSuite.getImagePixels(inspectorOriginalImg);
      if (!pixelObj) return;
      const edges = window.GenAILabSuite.applyCannyEdges(pixelObj.imageData, 40, 110);
      genaiCvCanvas.getContext("2d").putImageData(edges, 0, 0);
      showToast("Canny Edge Detector applied (Module 1).", "success");
    });
  }

  if (ddpmSlider && ddpmStepVal && diffusionCanvas) {
    ddpmSlider.addEventListener("input", (e) => {
      const step = parseInt(e.target.value, 10);
      ddpmStepVal.textContent = `t=${step}`;
      window.GenAILabSuite.applyDiffusionNoise(diffusionCanvas, step, 50);
    });
  }
});