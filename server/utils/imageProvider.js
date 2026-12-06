const fs = require("fs");
const path = require("path");
const { parseImageDimensions } = require("./imageDimensions");
const { generateOptimizedDesignLocal } = require("./genaiBridge");

const GENERATED_DIR = path.join(__dirname, "../../public/generated");

function ensureGeneratedDir() {
  if (!fs.existsSync(GENERATED_DIR)) {
    fs.mkdirSync(GENERATED_DIR, { recursive: true });
  }
}

/**
 * Extracts raster dimensions from PNG or JPEG buffer, fallback to 1200x800.
 * Maintained for backward compatibility.
 */
function getImageDimensions(buffer, ext) {
  try {
    const dims = parseImageDimensions(buffer, ext);
    if (dims && dims.width > 0 && dims.height > 0) {
      return { width: dims.width, height: dims.height };
    }
  } catch (_) {}
  return { width: 1200, height: 800 };
}

/**
 * Generates a jagged crack path string within a bounding box.
 */
function generateCrackPath(x, y, w, h) {
  const startX = x + w * 0.15;
  const startY = y + h * 0.5;
  const mid1X = x + w * 0.4;
  const mid1Y = y + h * 0.35;
  const mid2X = x + w * 0.65;
  const mid2Y = y + h * 0.65;
  const endX = x + w * 0.88;
  const endY = y + h * 0.45;
  const branchX = x + w * 0.75;
  const branchY = y + h * 0.2;

  return `M ${startX.toFixed(1)} ${startY.toFixed(1)} ` +
    `L ${mid1X.toFixed(1)} ${mid1Y.toFixed(1)} ` +
    `L ${mid2X.toFixed(1)} ${mid2Y.toFixed(1)} ` +
    `L ${endX.toFixed(1)} ${endY.toFixed(1)} ` +
    `M ${mid2X.toFixed(1)} ${mid2Y.toFixed(1)} ` +
    `L ${branchX.toFixed(1)} ${branchY.toFixed(1)}`;
}

/**
 * Programmatic SVG Image Generator: Damage Simulation View
 */
function renderDamageSvg({ imageBuffer, mimeType, width, height, failureRegions, componentName, lowestFoS }) {
  const dataUri = `data:${mimeType};base64,${imageBuffer.toString("base64")}`;
  // Filter only located regions with coordinates
  const locatedRegions = (failureRegions || []).filter(r => r.located !== false && (r.coords || r.x !== undefined));

  const minDim = Math.min(width, height);
  const pinRadius = Math.max(12, Math.min(24, minDim * 0.024));
  const strokeWidth = Math.max(2, Math.min(4.5, minDim * 0.0035));
  const fontSize = Math.round(pinRadius * 0.88);

  // Parse bounding boxes and pin targets
  const pinData = locatedRegions.map((r, idx) => {
    const rawX = r.coords ? r.coords.x : (parseFloat(r.x) || 10);
    const rawY = r.coords ? r.coords.y : (parseFloat(r.y) || 10);
    const rawW = r.coords ? (r.coords.w || r.coords.width) : (parseFloat(r.width) || 15);
    const rawH = r.coords ? (r.coords.h || r.coords.height) : (parseFloat(r.height) || 15);

    // Pixel values clamped strictly inside the image rectangle
    const rx = Math.max(0, Math.min(width - 10, (rawX / 100) * width));
    const ry = Math.max(0, Math.min(height - 10, (rawY / 100) * height));
    const rw = Math.max(10, Math.min(width - rx, (rawW / 100) * width));
    const rh = Math.max(10, Math.min(height - ry, (rawH / 100) * height));

    const cx = rx + rw * 0.5;
    const cy = ry + rh * 0.5;

    return {
      index: r.index !== undefined ? r.index : idx + 1,
      title: r.title || `Failure Zone #${idx + 1}`,
      severity: (r.severity || "MODERATE").toUpperCase(),
      rx,
      ry,
      rw,
      rh,
      cx,
      cy,
      badgeX: cx,
      badgeY: cy,
      nudged: false
    };
  });

  // De-overlap pin badges
  const minDistance = pinRadius * 2.2;
  for (let i = 0; i < pinData.length; i++) {
    for (let j = i + 1; j < pinData.length; j++) {
      const p1 = pinData[i];
      const p2 = pinData[j];
      const dx = p2.badgeX - p1.badgeX;
      const dy = p2.badgeY - p1.badgeY;
      const dist = Math.hypot(dx, dy);

      if (dist < minDistance) {
        const angle = dist === 0 ? Math.PI / 4 : Math.atan2(dy, dx);
        const shift = minDistance - dist + 4;
        p2.badgeX = Math.max(pinRadius, Math.min(width - pinRadius, p2.badgeX + Math.cos(angle) * shift));
        p2.badgeY = Math.max(pinRadius, Math.min(height - pinRadius, p2.badgeY + Math.sin(angle) * shift));
        p2.nudged = true;
      }
    }
  }

  let regionsSvg = "";
  pinData.forEach(p => {
    const isCritical = p.severity === "CRITICAL";
    const isHigh = p.severity === "HIGH";
    const strokeColor = isCritical ? "#ef4444" : isHigh ? "#f97316" : "#eab308";
    const fillColor = isCritical ? "rgba(239, 68, 68, 0.32)" : isHigh ? "rgba(249, 115, 22, 0.28)" : "rgba(234, 179, 8, 0.25)";
    const crackPath = generateCrackPath(p.rx, p.ry, p.rw, p.rh);

    let leaderLine = "";
    if (p.nudged) {
      leaderLine = `<line x1="${p.cx.toFixed(1)}" y1="${p.cy.toFixed(1)}" x2="${p.badgeX.toFixed(1)}" y2="${p.badgeY.toFixed(1)}" stroke="#ffffff" stroke-width="1.8" stroke-dasharray="3 2" opacity="0.85" />`;
    }

    regionsSvg += `
      <!-- Failure Region ${p.index}: ${escapeXml(p.title)} -->
      <g class="failure-zone">
        <!-- Thermal stress / damage heat glow -->
        <ellipse cx="${p.cx.toFixed(1)}" cy="${p.cy.toFixed(1)}" rx="${(p.rw * 0.6).toFixed(1)}" ry="${(p.rh * 0.6).toFixed(1)}"
          fill="${fillColor}" filter="url(#damage-glow)" />

        <!-- Failure perimeter boundary -->
        <rect x="${p.rx.toFixed(1)}" y="${p.ry.toFixed(1)}" width="${p.rw.toFixed(1)}" height="${p.rh.toFixed(1)}" rx="6"
          fill="none" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-dasharray="8 4" />

        <!-- Crack propagation path -->
        <path d="${crackPath}" stroke="#ffffff" stroke-width="3" stroke-linecap="round" fill="none" filter="drop-shadow(0px 0px 3px rgba(0,0,0,0.8))" />
        <path d="${crackPath}" stroke="${strokeColor}" stroke-width="1.8" stroke-linecap="round" fill="none" />

        <!-- Deflection vector arrow -->
        <line x1="${p.cx.toFixed(1)}" y1="${(p.cy - p.rh * 0.25).toFixed(1)}" x2="${p.cx.toFixed(1)}" y2="${(p.cy + p.rh * 0.35).toFixed(1)}"
          stroke="#ffffff" stroke-width="3" marker-end="url(#arrow-${isCritical ? 'red' : 'amber'})" />

        <!-- Leader line if badge nudged -->
        ${leaderLine}

        <!-- Numbered pin marker -->
        <g transform="translate(${p.badgeX.toFixed(1)}, ${p.badgeY.toFixed(1)})">
          <circle cx="0" cy="0" r="${pinRadius}" fill="${strokeColor}" stroke="#ffffff" stroke-width="2.2" filter="drop-shadow(0 2px 5px rgba(0,0,0,0.7))" />
          <text x="0" y="${(fontSize * 0.35).toFixed(1)}" font-family="'Inter', sans-serif" font-size="${fontSize}" font-weight="bold" fill="#ffffff" text-anchor="middle">${p.index}</text>
        </g>
      </g>
    `;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%">
  <defs>
    <filter id="damage-glow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="14" result="blur" />
      <feComposite in="SourceGraphic" in2="blur" operator="over" />
    </filter>
    <marker id="arrow-red" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#ef4444" />
    </marker>
    <marker id="arrow-amber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#f97316" />
    </marker>
  </defs>

  <!-- Base Layer: Original Engineering Drawing -->
  <image href="${dataUri}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet" opacity="0.92" />

  <!-- Semi-transparent dark contrast grading -->
  <rect x="0" y="0" width="${width}" height="${height}" fill="rgba(10, 14, 23, 0.22)" pointer-events="none" />

  <!-- Damage Simulation Overlays -->
  ${regionsSvg}

  <!-- HUD Banner Header -->
  <g transform="translate(24, 24)">
    <rect x="0" y="0" width="360" height="64" rx="8" fill="rgba(18, 24, 38, 0.90)" stroke="#233047" stroke-width="1.5" />
    <text x="16" y="26" font-family="'Inter', sans-serif" font-size="13" font-weight="700" fill="#f87171">AI DAMAGE SIMULATION</text>
    <text x="16" y="46" font-family="'Inter', sans-serif" font-size="11" fill="#94a3b8">${escapeXml(componentName || "Component")} • Lowest FoS: ${lowestFoS || "N/A"}</text>
  </g>

  <!-- Disclaimer Footer Badge (Requirement) -->
  <g transform="translate(24, ${height - 48})">
    <rect x="0" y="0" width="460" height="30" rx="6" fill="rgba(10, 14, 23, 0.92)" stroke="#334155" stroke-width="1" />
    <text x="14" y="20" font-family="'Inter', sans-serif" font-size="11" font-weight="600" fill="#f1f5f9">
      ⚠ Illustrative simulation, not an engineering analysis
    </text>
  </g>
</svg>`;
}

/**
 * Programmatic SVG Image Generator: Optimized Design View (From-Scratch CAD Blueprint Fallback)
 * Drawn 100% from scratch with vector geometry (no overlay of the original image).
 */
function renderOptimizedSvg({ width = 1400, height = 900, failureRegions = [], remediationActions = [], componentName, projectedFoS, deconstructionData = null, optimizationData = null }) {
  const w = Math.max(1200, width || 1400);
  const h = Math.max(800, height || 900);
  const remediations = remediationActions || [];
  const elements = deconstructionData?.structural_elements || [];
  const regions = (failureRegions || []).filter(r => r.located !== false && (r.coords || r.x !== undefined));

  // Build structural schematic blocks from Agent 1 elements or failure regions
  const drawAreaW = w - 430;
  const drawAreaH = h - 170;
  let blueprintVectors = "";

  if (elements.length > 0) {
    const cols = Math.min(3, Math.max(1, Math.ceil(Math.sqrt(elements.length))));
    const cellW = Math.floor((drawAreaW - 80) / cols);
    const rows = Math.ceil(elements.length / cols);
    const cellH = Math.floor((drawAreaH - 80) / Math.max(1, rows));

    elements.slice(0, 9).forEach((el, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const bx = 60 + col * cellW;
      const by = 110 + row * cellH;
      const bw = Math.max(120, cellW - 30);
      const bh = Math.max(70, cellH - 30);
      const isUpgraded = remediations.some(r =>
        (r.target_component_or_gap || "").toLowerCase().includes((el.name || "").toLowerCase().split(" ")[0])
      );
      const stroke = isUpgraded ? "#10b981" : "#38bdf8";

      blueprintVectors += `
        <g>
          <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="4" fill="${isUpgraded ? "rgba(16,185,129,0.10)" : "rgba(56,189,248,0.06)"}" stroke="${stroke}" stroke-width="${isUpgraded ? 2.5 : 1.5}" />
          <line x1="${bx}" y1="${by + bh * 0.5}" x2="${bx + bw}" y2="${by + bh * 0.5}" stroke="${stroke}" stroke-width="0.8" stroke-dasharray="6 4" opacity="0.6" />
          <circle cx="${bx + 14}" cy="${by + 14}" r="4" fill="${stroke}" />
          <circle cx="${bx + bw - 14}" cy="${by + 14}" r="4" fill="${stroke}" />
          <circle cx="${bx + 14}" cy="${by + bh - 14}" r="4" fill="${stroke}" />
          <circle cx="${bx + bw - 14}" cy="${by + bh - 14}" r="4" fill="${stroke}" />
          <text x="${bx + 14}" y="${by + 30}" font-family="'Inter', monospace" font-size="12" font-weight="700" fill="#f8fafc">${escapeXml(truncate(el.name || `Member ${idx + 1}`, 26))}</text>
          <text x="${bx + 14}" y="${by + 48}" font-family="'Inter', monospace" font-size="10" fill="#94a3b8">${escapeXml(truncate(el.dimensions || el.material || "Reinforced Section", 30))}</text>
          ${isUpgraded ? `<text x="${bx + 14}" y="${by + bh - 12}" font-family="'Inter', monospace" font-size="10" font-weight="700" fill="#34d399">✓ OPTIMIZED &amp; REINFORCED</text>` : ""}
        </g>`;
    });
  } else {
    // Generic structural elevation frame + reinforced bays
    blueprintVectors = `
      <g>
        <rect x="80" y="140" width="${drawAreaW - 100}" height="${drawAreaH - 120}" fill="rgba(56,189,248,0.04)" stroke="#38bdf8" stroke-width="2" />
        <line x1="80" y1="${140 + (drawAreaH - 120) / 2}" x2="${drawAreaW - 20}" y2="${140 + (drawAreaH - 120) / 2}" stroke="#10b981" stroke-width="2.5" />
        <line x1="80" y1="140" x2="${drawAreaW - 20}" y2="${drawAreaH + 20}" stroke="#10b981" stroke-width="1.8" stroke-dasharray="8 4" />
        <line x1="${drawAreaW - 20}" y1="140" x2="80" y2="${drawAreaH + 20}" stroke="#10b981" stroke-width="1.8" stroke-dasharray="8 4" />
      </g>`;
  }

  // Right-hand Remediation & Engineering Specification Schedule
  const panelX = w - 370;
  let scheduleRows = "";
  remediations.slice(0, 7).forEach((rem, i) => {
    const ry = 135 + i * 86;
    scheduleRows += `
      <g transform="translate(${panelX + 16}, ${ry})">
        <rect x="0" y="0" width="318" height="76" rx="5" fill="#0f1f38" stroke="#1e3a5f" stroke-width="1" />
        <circle cx="16" cy="18" r="10" fill="#10b981" />
        <text x="16" y="22" font-family="'Inter', sans-serif" font-size="10" font-weight="700" fill="#ffffff" text-anchor="middle">${i + 1}</text>
        <text x="34" y="21" font-family="'Inter', sans-serif" font-size="11.5" font-weight="700" fill="#f8fafc">${escapeXml(truncate(rem.target_component_or_gap || rem.action_type || "Optimization", 32))}</text>
        <text x="12" y="42" font-family="'Inter', monospace" font-size="10" fill="#34d399">Spec: ${escapeXml(truncate(rem.recommended_specification || "", 42))}</text>
        <text x="12" y="60" font-family="'Inter', monospace" font-size="9.5" fill="#94a3b8">FoS: ${escapeXml(rem.fos_improvement || "Improved")} • ${escapeXml(rem.action_type || "Upgrade")}</text>
      </g>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="100%">
  <defs>
    <pattern id="cad-grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#132a4a" stroke-width="0.8" />
    </pattern>
  </defs>

  <!-- CAD Blueprint Background -->
  <rect x="0" y="0" width="${w}" height="${h}" fill="#0a1628" />
  <rect x="20" y="20" width="${w - 40}" height="${h - 40}" fill="url(#cad-grid)" stroke="#38bdf8" stroke-width="2" />

  <!-- Header Banner -->
  <rect x="36" y="34" width="${w - 420}" height="52" rx="4" fill="#0f1f38" stroke="#10b981" stroke-width="1.5" />
  <text x="52" y="57" font-family="'Inter', monospace" font-size="15" font-weight="700" fill="#34d399">PROPOSED OPTIMIZED DESIGN — ${escapeXml((componentName || "STRUCTURAL ASSEMBLY").toUpperCase())}</text>
  <text x="52" y="75" font-family="'Inter', monospace" font-size="11" fill="#94a3b8">Projected FoS: ${escapeXml(String(projectedFoS || "Target Met"))} • Generated From Scratch with Agent 5 Specifications</text>

  <!-- Main From-Scratch Structural CAD Vectors -->
  ${blueprintVectors}

  <!-- Right Panel: Agent 5 Remediation Schedule -->
  <rect x="${panelX}" y="34" width="350" height="${h - 140}" rx="6" fill="#091322" stroke="#1e3a5f" stroke-width="1.5" />
  <text x="${panelX + 16}" y="62" font-family="'Inter', monospace" font-size="13" font-weight="700" fill="#38bdf8">REMEDIATION SCHEDULE</text>
  <text x="${panelX + 16}" y="80" font-family="'Inter', monospace" font-size="10" fill="#94a3b8">${remediations.length} engineering upgrades applied</text>
  <line x1="${panelX + 16}" y1="92" x2="${panelX + 334}" y2="92" stroke="#1e3a5f" stroke-width="1" />
  ${scheduleRows}

  <!-- CAD Title Block (Bottom Right) -->
  <rect x="${panelX}" y="${h - 94}" width="350" height="58" rx="4" fill="#0f1f38" stroke="#38bdf8" stroke-width="1.2" />
  <text x="${panelX + 14}" y="${h - 70}" font-family="'Inter', monospace" font-size="11" font-weight="700" fill="#f8fafc">BeforeYouBuild AI • REV-OPT-1</text>
  <text x="${panelX + 14}" y="${h - 50}" font-family="'Inter', monospace" font-size="10" fill="#94a3b8">⚠ Schematic of proposed changes, not to scale</text>
</svg>`;
}

function escapeXml(unsafe) {
  if (!unsafe) return "";
  return String(unsafe)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function truncate(str, len) {
  if (!str) return "";
  return str.length > len ? str.slice(0, len) + "…" : str;
}

/**
 * Main generator entrypoint called by Agent 4.
 */
async function generateSimulationImages({
  runId,
  imagePath,
  failureRegions = [],
  remediationActions = [],
  componentName = "",
  lowestFoS = "N/A",
  projectedFoS = "Optimized",
  imageDims = null
}) {
  ensureGeneratedDir();

  const imageBuffer = fs.readFileSync(imagePath);
  const ext = path.extname(imagePath).toLowerCase();
  const mimeMap = {
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml"
  };
  const mimeType = mimeMap[ext] || "image/jpeg";

  let width = 1200;
  let height = 800;
  if (imageDims && imageDims.width && imageDims.height) {
    width = imageDims.width;
    height = imageDims.height;
  } else {
    const dims = getImageDimensions(imageBuffer, ext);
    width = dims.width;
    height = dims.height;
  }

  // 1. Generate Damage View
  const damageSvg = renderDamageSvg({
    imageBuffer,
    mimeType,
    width,
    height,
    failureRegions,
    componentName,
    lowestFoS
  });
  const damageFilename = `${runId}_damage.svg`;
  const damageFilePath = path.join(GENERATED_DIR, damageFilename);
  fs.writeFileSync(damageFilePath, damageSvg, "utf-8");

  // Live optimized images are generated only after Agent 5 finishes.
  if (process.env.MOCK_AI !== "1") return { damageUrl: `/generated/${damageFilename}`, optimizedUrl: null, damageProvider: "svg", optimizedProvider: "pending", providerUsed: "svg" };

  // 2. Generate Optimized View
  const optimizedSvg = renderOptimizedSvg({
    imageBuffer,
    mimeType,
    width,
    height,
    failureRegions,
    remediationActions,
    componentName,
    projectedFoS
  });
  const optimizedFilename = `${runId}_optimized.svg`;
  const optimizedFilePath = path.join(GENERATED_DIR, optimizedFilename);
  fs.writeFileSync(optimizedFilePath, optimizedSvg, "utf-8");

  return {
    damageUrl: `/generated/${damageFilename}`,
    optimizedUrl: `/generated/${optimizedFilename}`,
    damageProvider: "svg",
    optimizedProvider: "svg",
    providerUsed: "svg"
  };
}

/**
 * Uses Groq API (dedicated GROQ_API_KEY_OPTIMIZED_BLUEPRINT or key pool) to generate
 * a complete, from-scratch standalone CAD engineering blueprint SVG incorporating
 * every Agent 1 member and every Agent 5 optimization/remediation change.
 */
async function generateOptimizedBlueprintWithGroq({
  componentName,
  deconstructionData = null,
  structuralData = null,
  optimizationData = null,
  remediationActions = [],
  projectedFoS = "Optimized",
  customKeys = {}
}) {
  if (process.env.MOCK_AI === "1") return null;

  const dedicatedKey = process.env.GROQ_API_KEY_OPTIMIZED_BLUEPRINT;
  const mergedKeys = {
    ...(customKeys || {}),
    ...(dedicatedKey ? { agent_5: dedicatedKey } : {})
  };

  const hasAnyKey = Boolean(
    dedicatedKey ||
    mergedKeys.agent_5 ||
    mergedKeys.default ||
    (Array.isArray(mergedKeys.pool) && mergedKeys.pool.length > 0) ||
    process.env.GROQ_API_KEY ||
    process.env.GROQ_API_KEYS ||
    process.env.GROQ_API_KEY_AGENT_5
  );
  if (!hasAnyKey) return null;

  const elements = deconstructionData?.structural_elements || [];
  const connections = deconstructionData?.fasteners_and_connections || [];
  const gaps = structuralData?.design_gaps_identified || [];
  const remediations = optimizationData?.remediation_actions || remediationActions || [];
  const materials = optimizationData?.material_comparison_table || [];

  const systemPrompt = `You are a Senior CAD & Structural Engineering Draftsman.
Your task is to draw a COMPLETE, STANDALONE, FROM-SCRATCH engineering CAD blueprint SVG (viewBox="0 0 1400 900") showing the OPTIMIZED & REMEDIATED design of the structure.

STRICT RULES:
1. NEVER use <image> tags. Draw the entire structure from scratch using crisp vector geometry (<rect>, <line>, <path>, <polygon>, <circle>, <ellipse>, <g>, <text>, <defs>, <pattern>).
2. Deep CAD blueprint styling: dark navy background (#0a1628), subtle technical grid (#132a4a), crisp cyan/white structural outlines (#38bdf8, #e2e8f0), dashed centerlines, and bright emerald green (#10b981 / #34d399) for ALL newly added/upgraded reinforcements, stiffeners, gusset plates, enlarged sections, and upgraded fasteners.
3. Draw the actual physical structure clearly in the left/center area (x: 40..960, y: 100..820) — e.g. if it is a robotic arm, draw the complete redesigned robotic arm with reinforced arm links, gusset ribs, upgraded M-series bolt clusters, and reinforced baseplate; if a bridge, draw the full bridge elevation with pier scour armor, PTFE bearings, and cross-bracing; if a steel frame, draw the frame with added diagonal bracing and stiffeners.
4. Add explicit engineering dimension lines, leader arrows, and callout badges (#1, #2, #3...) pointing to EVERY changed/upgraded part so comparing the original diagram vs. this blueprint makes every optimization immediately visible.
5. Include a clean right-side "OPTIMIZATION & REMEDIATION SCHEDULE" panel (x: 990..1365) listing all Agent 5 changes (current -> recommended spec, FoS improvement) and a standard CAD Title Block at the bottom right containing the exact text: "Schematic of proposed changes, not to scale".
6. Return ONLY a valid JSON object: { "svg": "<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 1400 900\\" width=\\"100%\\" height=\\"100%\\">...</svg>" }`;

  const userPrompt = `Generate the complete from-scratch Optimized CAD Blueprint SVG for:
Component: ${componentName || deconstructionData?.component_name || "Engineering Structure"}
System Type: ${deconstructionData?.system_type || "Structural / Mechanical Assembly"}
Overall Dimensions: ${JSON.stringify(deconstructionData?.overall_dimensions || {})}
Original Structural Elements (Agent 1): ${JSON.stringify(elements.slice(0, 12))}
Fasteners & Connections (Agent 1): ${JSON.stringify(connections.slice(0, 10))}
Design Gaps Identified (Agent 3): ${JSON.stringify(gaps.slice(0, 8))}
Agent 5 Remediation Actions (MUST ALL BE DRAWN & LABELED): ${JSON.stringify(remediations)}
Material Upgrades: ${JSON.stringify(materials.slice(0, 4))}
Projected Overall FoS: ${projectedFoS || optimizationData?.predicted_performance_after_optimization?.projected_overall_fos || "Optimized"}`;

  const aiRes = await executeAiCall({
    agentIndex: 5,
    agentName: "Optimized CAD Blueprint Generator",
    model: MODELS.REASONING_PRIMARY,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ],
    maxTokens: 8192,
    temperature: 0.25,
    responseFormat: { type: "json_object" },
    reasoningEffort: "low",
    requiredKeys: ["svg"],
    customKeys: mergedKeys
  });

  let svg = aiRes?.data?.svg;
  if (typeof svg !== "string" || !svg.includes("<svg") || !svg.includes("</svg>")) {
    return null;
  }

  // Strictly enforce from-scratch rule: reject any embedded raster <image>
  if (/<image[\s>]/i.test(svg)) {
    svg = svg.replace(/<image\b[^>]*>(\s*<\/image>)?/gi, "");
  }

  if (!svg.includes("Schematic of proposed changes, not to scale")) {
    svg = svg.replace(
      /<\/svg>/i,
      `<text x="36" y="882" font-family="'Inter', monospace" font-size="11" fill="#94a3b8">⚠ Schematic of proposed changes, not to scale</text></svg>`
    );
  }

  if (!svg.trim().startsWith("<?xml")) {
    svg = `<?xml version="1.0" encoding="UTF-8"?>\n${svg.trim()}`;
  }
  return svg;
}

/**
 * Regenerates a single image (damage or optimized) for a run.
 */
async function regenerateImage({
  runId,
  kind,
  imagePath,
  failureRegions,
  remediationActions,
  componentName,
  lowestFoS,
  projectedFoS,
  imageDims = null,
  deconstructionData = null,
  structuralData = null,
  optimizationData = null,
  customKeys = {}
}) {
  ensureGeneratedDir();
  const imageBuffer = fs.readFileSync(imagePath);
  const ext = path.extname(imagePath).toLowerCase();
  const mimeMap = {
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml"
  };
  const mimeType = mimeMap[ext] || "image/jpeg";

  let width = 1200;
  let height = 800;
  if (imageDims && imageDims.width && imageDims.height) {
    width = imageDims.width;
    height = imageDims.height;
  } else {
    const dims = getImageDimensions(imageBuffer, ext);
    width = dims.width;
    height = dims.height;
  }

  if (kind === "damage") {
    const svg = renderDamageSvg({ imageBuffer, mimeType, width, height, failureRegions, componentName, lowestFoS });
    const filename = `${runId}_damage.svg`;
    fs.writeFileSync(path.join(GENERATED_DIR, filename), svg, "utf-8");
    return { url: `/generated/${filename}`, provider: "svg" };
  } else {
    // Reference-conditioned redesign after Agent 5; keep mock and damage paths unchanged.
    if (process.env.MOCK_AI !== "1") {
      if (!process.env.OPENAI_API_KEY?.trim()) throw new Error("OPENAI_API_KEY is missing from the server .env file. Restart Node after setting it.");
      if (!optimizationData && !remediationActions?.length) throw new Error("Agent 5 optimization data is not available yet.");
      if (!["image/png", "image/jpeg", "image/webp"].includes(mimeType)) {
        throw new Error("OpenAI optimized design requires a PNG, JPEG or WebP reference; convert SVG/GIF to PNG before uploading.");
      }
      const actions = optimizationData?.remediation_actions || remediationActions || [];
      const prompt = [
        "Generate a complete NEW optimized CAD illustration using the uploaded image as the reference.",
        "Match its projection, perspective, background, drawing conventions, layout and unaffected geometry. Do not merely recolor or annotate the original.",
        "Implement every recommended geometric change visibly, including thickness, reinforcement, joints, fasteners and component dimensions where specified. Preserve functionality and unaffected components.",
        "Use readable dimension lines, leader arrows, units, material grades and numbered callouts for every recommendation. Include a complete optimization schedule, including nonvisual material or process changes. Copy supplied specifications exactly. Distinguish estimated and proposed values; label unknown values as unknown. Never invent measurements or materials.",
        "Label the output Conceptual proposed design — not to scale; engineering validation required. Do not imply that predicted FoS is verified.",
        JSON.stringify({ componentName, originalDesign: deconstructionData, optimizationData, remediationActions: actions, projectedFoS })
      ].join("\n\n");
      if (prompt.length > 32000) throw new Error("Optimization prompt exceeds image API limit; reduce analysis context without omitting recommendations.");
      const form = new FormData();
      form.append("model", process.env.OPENAI_IMAGE_MODEL || "gpt-image-2");
      form.append("image", new Blob([imageBuffer], { type: mimeType }), path.basename(imagePath));
      form.append("prompt", prompt);
      form.append("size", "auto");
      form.append("quality", "high");
      form.append("output_format", "png");
      const response = await fetch("https://api.openai.com/v1/images/edits", {
        method: "POST",
        headers: { Authorization: "Bearer " + process.env.OPENAI_API_KEY },
        body: form,
        signal: AbortSignal.timeout(300000)
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        const detail = String(body.error?.message || "Check billing, model access and input format.").replace(/sk-[A-Za-z0-9_-]+/g, "[redacted]").slice(0, 500);
        throw new Error("OpenAI optimized image generation failed (HTTP " + response.status + "): " + detail);
      }
      const result = await response.json();
      const encoded = result?.data?.[0]?.b64_json;
      if (!encoded) throw new Error("OpenAI returned no optimized image.");
      const png = Buffer.from(encoded, "base64");
      if (png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error("OpenAI returned an unexpected image format.");
      const filename = `${runId}_optimized.png`;
      fs.writeFileSync(path.join(GENERATED_DIR, filename), png);
      return { url: `/generated/${filename}`, provider: "openai-image" };
    }

    // Optimized Design ONLY: Use Local Python Model (/api/generate-optimized-design)
    if (process.env.MOCK_AI !== "1" && ((remediationActions && remediationActions.length > 0) || optimizationData)) {
      try {
        const localRes = await generateOptimizedDesignLocal({
          imagePath,
          componentName,
          failureRegions,
          remediationActions: optimizationData?.remediation_actions || remediationActions || [],
          projectedFoS
        });
        if (localRes && localRes.image_base64 && !localRes.fallback && !localRes.error) {
          const base64Data = localRes.image_base64.replace(/^data:image\/\w+;base64,/, "");
          const filename = `${runId}_optimized.png`;
          fs.writeFileSync(path.join(GENERATED_DIR, filename), Buffer.from(base64Data, "base64"));
          return { url: `/generated/${filename}`, provider: localRes.provider || "local-model" };
        }
      } catch (err) {
        console.warn("[Optimized Blueprint] Local Python generation failed, using SVG blueprint fallback:", err.message);
      }
    }

    const svg = renderOptimizedSvg({
      width,
      height,
      failureRegions,
      remediationActions,
      componentName,
      projectedFoS,
      deconstructionData,
      optimizationData
    });
    const filename = `${runId}_optimized.svg`;
    fs.writeFileSync(path.join(GENERATED_DIR, filename), svg, "utf-8");
    return { url: `/generated/${filename}`, provider: "svg" };
  }
}

module.exports = {
  generateSimulationImages,
  regenerateImage,
  renderDamageSvg,
  renderOptimizedSvg,
  getImageDimensions,
  GENERATED_DIR
};
