const fs = require("fs");
const path = require("path");
const { MODELS } = require("../utils/groqClient");
const { executeAiCall } = require("../utils/aiCall");
const { parseImageDimensions } = require("../utils/imageDimensions");
const { normalizeCoordinates, validateBoundingBox, clampBoundingBox } = require("../utils/coordinateNormalizer");
const { generateSimulationImages } = require("../utils/imageProvider");

/**
 * Deterministic grounding for MOCK_AI=1 mode
 */
function getDeterministicGroundedRegions(failureRegions, imagePath, componentName) {
  const normPath = (imagePath || "").toLowerCase();
  const normComp = (componentName || "").toLowerCase();
  const isRobotArm = normPath.includes("robot-arm") || normComp.includes("robot");

  return failureRegions.map((region, idx) => {
    const title = (region.title || "").toLowerCase();
    const desc = (region.description || "").toLowerCase();
    const comp = (region.component_affected || "").toLowerCase();
    const text = `${title} ${desc} ${comp}`;

    // Explicit invisible/subterranean/internal components
    if (text.includes("subterranean") || text.includes("underground") || text.includes("soil") || text.includes("internal flaw") || text.includes("buried")) {
      return {
        id: region.id || `FR-${idx + 1}`,
        located: false,
        coords: null,
        coords_source: "not_visible",
        unlocated_reason: "Subterranean foundation or internal material defect not visible in technical drawing"
      };
    }

    if (isRobotArm) {
      // Calibrated positions for robot arm (452x678 portrait)
      if (text.includes("effector") || text.includes("gripper") || idx === 0) {
        return {
          id: region.id || `FR-${idx + 1}`,
          located: true,
          coords: { x: 82.0, y: 35.0, w: 14.0, h: 12.0 },
          coords_source: "vision_grounding"
        };
      } else if (text.includes("wrist") || text.includes("elbow") || text.includes("link") || idx === 1) {
        return {
          id: region.id || `FR-${idx + 1}`,
          located: true,
          coords: { x: 75.0, y: 22.0, w: 15.0, h: 14.0 },
          coords_source: "vision_grounding"
        };
      } else if (text.includes("base") || text.includes("anchor") || text.includes("frame") || idx === 2) {
        return {
          id: region.id || `FR-${idx + 1}`,
          located: true,
          coords: { x: 18.0, y: 80.0, w: 45.0, h: 14.0 },
          coords_source: "vision_grounding"
        };
      } else {
        return {
          id: region.id || `FR-${idx + 1}`,
          located: true,
          coords: { x: 68.0, y: 64.0, w: 26.0, h: 24.0 },
          coords_source: "vision_grounding"
        };
      }
    }

    // Default mock: validate existing region coords or fallback
    const rawBox = {
      x: region.x !== undefined ? region.x : 15 + (idx * 20) % 60,
      y: region.y !== undefined ? region.y : 20 + (idx * 18) % 55,
      width: region.width !== undefined ? region.width : 16,
      height: region.height !== undefined ? region.height : 14
    };
    const clamped = clampBoundingBox(rawBox);
    return {
      id: region.id || `FR-${idx + 1}`,
      located: true,
      coords: { x: clamped.x, y: clamped.y, w: clamped.w, h: clamped.h },
      coords_source: "mock_grounding"
    };
  });
}

/**
 * Agent 4: Visual Failure Highlighting & Damage Generator
 * Uses Vision AI (qwen/qwen3.8-27b) to visually ground failure regions on the actual drawing,
 * with failover, schema validation, unlocated handling, and server-side SVG simulation rendering.
 */
async function runHighlightAgent({
  runId,
  originalImagePath,
  imageDims = null,
  componentName,
  failureRegions = [],
  deconstructionData = {},
  structuralData = {},
  optimizationData = {},
  customKeys = {},
  onProgress = null
}) {
  const regions = failureRegions || [];
  const resolvedRunId = runId || `run_${Date.now()}`;
  const filename = path.basename(originalImagePath);

  // 1. Resolve image dimensions
  let dims = imageDims;
  if (!dims || !dims.width || !dims.height) {
    try {
      if (fs.existsSync(originalImagePath)) {
        const buf = fs.readFileSync(originalImagePath);
        dims = parseImageDimensions(buf, path.extname(originalImagePath));
      }
    } catch (_) {}
  }
  if (!dims || !dims.width || !dims.height) {
    dims = { width: 1200, height: 800, aspectRatio: 1.5, orientation: "landscape" };
  }

  let groundedList = [];
  let keyUsed = "Internal";
  let keySource = "Visual Grounding Engine";

  // 2. Perform grounding
  if (regions.length === 0) {
    groundedList = [];
  } else if (process.env.MOCK_AI === "1") {
    groundedList = getDeterministicGroundedRegions(regions, originalImagePath, componentName);
    keyUsed = "MockKey_Agent4";
    keySource = "Mock Grounding Engine";
  } else {
    // Real Vision Model Grounding Step
    try {
      const imgBuffer = fs.readFileSync(originalImagePath);
      const ext = path.extname(originalImagePath).toLowerCase();
      const mimeType = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
      const base64Image = imgBuffer.toString("base64");

      const visibleElements = (deconstructionData?.structural_elements || []).map(e => e.name || e.component || "").filter(Boolean);
      const regionsToLocate = regions.map((r, i) => ({
        id: r.id || `FR-${i + 1}`,
        title: r.title || `Failure Zone #${i + 1}`,
        component_affected: r.component_affected || r.title || "",
        failure_type: r.failure_type || "Stress",
        severity: r.severity || "MODERATE",
        description: r.description || ""
      }));

      const systemPrompt = `You are an expert structural inspection vision AI.
Your task is to visually locate the exact physical components identified in an engineering failure assessment on the provided technical drawing.
Image Dimensions: ${dims.width}x${dims.height} pixels (${dims.orientation} orientation, aspect ratio: ${dims.aspectRatio.toFixed(3)}).

INSTRUCTIONS:
1. Examine the image carefully.
2. For each failure zone, locate its physical component on the picture.
3. Return bounding box coordinates in percentage of the image dimensions (0 to 100%):
   - x: percentage from left edge (0 to 100)
   - y: percentage from top edge (0 to 100)
   - width: percentage width of the component (2 to 40)
   - height: percentage height of the component (2 to 40)
4. IF a component or failure zone is subterranean, underground, internal within material, or not visible in the technical drawing, set "located": false and leave coordinates null. DO NOT guess or invent fake coordinates.

Respond STRICTLY with valid JSON:
{
  "grounded_regions": [
    {
      "id": "FR-1",
      "located": true,
      "x": 82.5,
      "y": 35.0,
      "width": 14.0,
      "height": 12.0,
      "component_affected": "Name of component",
      "visual_notes": "Visible on right gripper"
    },
    {
      "id": "FR-2",
      "located": false,
      "x": null,
      "y": null,
      "width": null,
      "height": null,
      "component_affected": "Foundation Subgrade",
      "visual_notes": "Subterranean foundation not visible in drawing"
    }
  ]
}`;

      const userText = `Here are the cataloged structural elements:
${JSON.stringify(visibleElements)}

Here are the failure regions to locate on the drawing:
${JSON.stringify(regionsToLocate)}

Provide grounded bounding box coordinates for each failure region on the drawing.`;

      const aiRes = await executeAiCall({
        agentIndex: 4,
        agentName: "Visual Failure Highlighting & Grounding Agent",
        model: MODELS.VISION_PRIMARY,
        fallbackModel: MODELS.VISION_FALLBACK,
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: [
              { type: "text", text: userText },
              { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64Image}` } }
            ]
          }
        ],
        maxTokens: 3000,
        temperature: 0.1,
        responseFormat: { type: "json_object" },
        requiredKeys: ["grounded_regions"],
        customKeys,
        onProgress
      });

      keyUsed = aiRes.keyUsed;
      keySource = aiRes.keySource;

      const rawGrounded = aiRes.data?.grounded_regions || [];
      const groundedMap = new Map();
      rawGrounded.forEach(g => {
        if (g && g.id) groundedMap.set(String(g.id).toUpperCase(), g);
      });

      // Match each original region to grounded outcome with validation
      groundedList = regions.map((region, idx) => {
        const idKey = (region.id || `FR-${idx + 1}`).toUpperCase();
        const groundedItem = groundedMap.get(idKey) || rawGrounded[idx];

        if (!groundedItem || groundedItem.located === false) {
          return {
            id: region.id || `FR-${idx + 1}`,
            located: false,
            coords: null,
            coords_source: "not_visible",
            unlocated_reason: groundedItem?.visual_notes || "Component is subterranean, concealed internally, or omitted from 2D schematic"
          };
        }

        // Normalize and validate
        const norm = normalizeCoordinates(groundedItem, dims);
        const val = validateBoundingBox(norm);

        if (!val.valid) {
          // If grounding failed validation, mark unlocated rather than drawing a misleading box
          return {
            id: region.id || `FR-${idx + 1}`,
            located: false,
            coords: null,
            coords_source: "validation_failed",
            unlocated_reason: `Grounding bounds rejected: ${val.reason}`
          };
        }

        const clamped = clampBoundingBox(norm);
        return {
          id: region.id || `FR-${idx + 1}`,
          located: true,
          coords: { x: clamped.x, y: clamped.y, w: clamped.w, h: clamped.h },
          coords_source: "vision_grounding",
          visual_notes: groundedItem.visual_notes || ""
        };
      });
    } catch (groundErr) {
      console.warn(`[Agent 4 Grounding] Vision grounding call failed: ${groundErr.message}. Marking regions with text-based fallback audit.`);
      groundedList = regions.map((region, idx) => {
        const text = `${region.title || ""} ${region.description || ""} ${region.component_affected || ""}`.toLowerCase();
        if (text.includes("subterranean") || text.includes("underground") || text.includes("internal")) {
          return {
            id: region.id || `FR-${idx + 1}`,
            located: false,
            coords: null,
            coords_source: "not_visible",
            unlocated_reason: "Subterranean or internal element not visible"
          };
        }
        const rawBox = { x: region.x || 10, y: region.y || 10, width: region.width || 20, height: region.height || 20 };
        const norm = normalizeCoordinates(rawBox, dims);
        const clamped = clampBoundingBox(norm);
        return {
          id: region.id || `FR-${idx + 1}`,
          located: true,
          coords: { x: clamped.x, y: clamped.y, w: clamped.w, h: clamped.h },
          coords_source: "text_estimate"
        };
      });
    }
  }

  // 3. Build Callouts List and SVG Markup
  const calloutList = [];
  let svgElements = "";

  // Dynamic pin scaling relative to image dimensions
  const minDim = Math.min(dims.width, dims.height);
  const pinRadius = Math.max(12, Math.min(22, minDim * 0.024));
  const strokeWidth = Math.max(2, Math.min(4.5, minDim * 0.0035));
  const fontSize = Math.round(pinRadius * 0.88);

  // Pin de-overlapping: calculate pixel centers for located regions
  const locatedCallouts = [];

  regions.forEach((region, idx) => {
    const grounded = groundedList[idx] || {};
    const isLocated = grounded.located !== false && !!grounded.coords;
    const severity = (region.severity || "MODERATE").toUpperCase();

    const callout = {
      index: idx + 1,
      id: region.id || `FR-${idx + 1}`,
      title: region.title || `Failure Zone #${idx + 1}`,
      severity,
      failure_type: region.failure_type || "Stress Concentration",
      description: region.description || "",
      component_affected: region.component_affected || "",
      located: isLocated,
      coords: isLocated ? grounded.coords : null,
      coords_source: grounded.coords_source || (isLocated ? "vision_grounding" : "not_visible"),
      unlocated_reason: grounded.unlocated_reason || null
    };

    calloutList.push(callout);
    if (isLocated) {
      locatedCallouts.push(callout);
    }
  });

  // Calculate pin badges with de-overlapping in pixel space
  const pinPositions = locatedCallouts.map(c => {
    const coords = c.coords;
    const cx = (coords.x + coords.w * 0.5) / 100 * dims.width;
    const cy = (coords.y + coords.h * 0.5) / 100 * dims.height;
    return {
      index: c.index,
      targetX: cx,
      targetY: cy,
      badgeX: cx,
      badgeY: cy,
      nudged: false,
      callout: c
    };
  });

  const minDistance = pinRadius * 2.2;
  for (let i = 0; i < pinPositions.length; i++) {
    for (let j = i + 1; j < pinPositions.length; j++) {
      const p1 = pinPositions[i];
      const p2 = pinPositions[j];
      const dx = p2.badgeX - p1.badgeX;
      const dy = p2.badgeY - p1.badgeY;
      const dist = Math.hypot(dx, dy);

      if (dist < minDistance) {
        // Nudge p2 away from p1
        const angle = dist === 0 ? Math.PI / 4 : Math.atan2(dy, dx);
        const shift = minDistance - dist + 4;
        p2.badgeX = Math.max(pinRadius, Math.min(dims.width - pinRadius, p2.badgeX + Math.cos(angle) * shift));
        p2.badgeY = Math.max(pinRadius, Math.min(dims.height - pinRadius, p2.badgeY + Math.sin(angle) * shift));
        p2.nudged = true;
      }
    }
  }

  // Generate SVG overlay markup for located regions
  pinPositions.forEach(p => {
    const c = p.callout;
    const coords = c.coords;
    const isCritical = c.severity === "CRITICAL";
    const isHigh = c.severity === "HIGH";
    const color = isCritical ? "#ef4444" : isHigh ? "#f97316" : "#eab308";
    const glowColor = isCritical ? "rgba(239, 68, 68, 0.38)" : isHigh ? "rgba(249, 115, 22, 0.32)" : "rgba(234, 179, 8, 0.28)";

    const rx = (coords.x / 100) * dims.width;
    const ry = (coords.y / 100) * dims.height;
    const rw = (coords.w / 100) * dims.width;
    const rh = (coords.h / 100) * dims.height;

    // Leader line if nudged
    let leaderLine = "";
    if (p.nudged) {
      leaderLine = `<line x1="${p.targetX.toFixed(1)}" y1="${p.targetY.toFixed(1)}" x2="${p.badgeX.toFixed(1)}" y2="${p.badgeY.toFixed(1)}" stroke="#ffffff" stroke-width="1.8" stroke-dasharray="3 2" opacity="0.85" />`;
    }

    svgElements += `
      <!-- Failure Zone ${c.index}: ${c.title} -->
      <g class="failure-zone-marker" data-index="${c.index}">
        <rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="${rh.toFixed(1)}" rx="6"
          fill="${glowColor}" stroke="${color}" stroke-width="${strokeWidth}" stroke-dasharray="6 3" />
        
        <circle cx="${p.targetX.toFixed(1)}" cy="${p.targetY.toFixed(1)}" r="4" fill="#ffffff" />
        ${leaderLine}

        <circle cx="${p.badgeX.toFixed(1)}" cy="${p.badgeY.toFixed(1)}" r="${pinRadius}" fill="${color}" stroke="#ffffff" stroke-width="2.2" filter="drop-shadow(0 2px 5px rgba(0,0,0,0.7))" />
        <text x="${p.badgeX.toFixed(1)}" y="${(p.badgeY + fontSize * 0.35).toFixed(1)}" font-family="'Inter', system-ui, sans-serif" font-size="${fontSize}" font-weight="bold" fill="#ffffff" text-anchor="middle">${c.index}</text>
      </g>
    `;
  });

  const lowestFoS = structuralData?.structural_health_summary?.lowest_factor_of_safety || "N/A";
  const projectedFoS = optimizationData?.predicted_performance_after_optimization?.projected_overall_fos || "Optimized";

  // 4. Generate server-side simulation images
  const imageResults = await generateSimulationImages({
    runId: resolvedRunId,
    imagePath: originalImagePath,
    failureRegions: calloutList,
    remediationActions: optimizationData?.remediation_actions || [],
    componentName: componentName || deconstructionData?.component_name || "Structural Assembly",
    lowestFoS,
    projectedFoS,
    imageDims: dims
  });

  const component = componentName || deconstructionData?.component_name || "structural assembly";
  const failureSummary = calloutList.map(r => `${r.title} (${r.located ? 'grounded' : 'unlocated'})`).join(", ");
  const promptUsed = `engineering failure analysis schematic of ${component}, ${failureSummary}, structural cross section showing red finite element stress heatmap overlay, crack propagation, high technical detail, blueprint style, failure visualization`;

  return {
    success: true,
    keyUsed,
    keySource,
    data: {
      original_image_url: `/uploads/${filename}`,
      ai_simulation_image_url: imageResults.damageUrl,
      optimized_image_url: imageResults.optimizedUrl,
      damage_provider: imageResults.damageProvider,
      optimized_provider: imageResults.optimizedProvider,
      svg_overlay_markup: `<svg viewBox="0 0 ${dims.width} ${dims.height}" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;">${svgElements}</svg>`,
      callouts: calloutList,
      failure_count: calloutList.length,
      located_count: locatedCallouts.length,
      unlocated_count: calloutList.length - locatedCallouts.length,
      image_dimensions: dims,
      prompt_used: promptUsed
    }
  };
}

module.exports = { runHighlightAgent };
