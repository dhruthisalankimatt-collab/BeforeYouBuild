const fs = require("fs");
const path = require("path");
const { executeAiCall } = require("../utils/aiCall");
const { MODELS } = require("../utils/groqClient");

/**
 * Agent 1: Vision & Structural Deconstruction Agent
 * Analyzes the uploaded image (blueprint, CAD render, diagram, photograph)
 * and breaks down every structural part, fastener, screw, bolt, weld, thickness, and dimension.
 */
async function runVisionAgent({ imagePath, componentName, systemType, applicationNotes, customKeys, onProgress, genaiData }) {
  const ext = path.extname(imagePath).toLowerCase();

  // SVG guard: Vision LLMs require raster images
  if (ext === ".svg") {
    throw new Error(
      "SVG uploads cannot be visually analyzed by the vision model without server-side rasterization. Please upload a PNG, JPG, or WEBP image."
    );
  }

  // Determine correct MIME type
  const mimeMap = {
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg"
  };
  const mimeType = mimeMap[ext] || "image/jpeg";

  // Read image and encode as base64 data URI
  const imageBuffer = fs.readFileSync(imagePath);
  const base64Image = `data:${mimeType};base64,${imageBuffer.toString("base64")}`;

  const systemPrompt = `You are Agent 1: Senior Engineering Vision & Structural Deconstruction Specialist for "BeforeYouBuild AI".
Your mission is to perform an exhaustive, forensic deconstruction of the uploaded engineering drawing, diagram, blueprint, CAD rendering, or structural schematic.

CRITICAL INSTRUCTIONS:
1. Deconstruct EVERY single component in the diagram.
   - If a building/bridge/civil structure: identify every pier, abutment, deck, girder, bearing wall, shear wall, column, beam, truss, slab, footing, lintel, joist, and roof framing.
   - If mechanical: identify every plate, bracket, rib, flange, web, bushing, shaft, and housing.
2. Catalog EVERY fastener, bolt, screw, rivet, and weld: identify bolt size, count, pitch, weld type (fillet, butt, groove), anchor bolts, and fixity (fixed, pinned, roller, slip-critical).
3. Extract all explicit dimensions, annotations, section callouts, thickness values, hole diameters, and spans. If dimensions are unannotated, provide rigorous engineering estimates based on visual scale and standard codes.
4. Identify or infer the material for each component (e.g. Structural Steel S275/A36, Reinforced Concrete C30/37, Aluminum 6061-T6, Timber GL24h, High-tensile Grade 8.8 bolts).
5. Document the assembly hierarchy: how each part connects to adjacent members and how loads are transferred between them.

Respond strictly with a valid JSON object matching this schema:
{
  "system_type": "string (e.g. Multi-Span Reinforced Concrete Bridge, Steel Frame Building, Mounting Bracket)",
  "component_name": "string",
  "overall_dimensions": {
    "length": "string or number with unit (e.g. 45 m or 350 mm)",
    "width": "string or number with unit",
    "height": "string or number with unit",
    "notes": "string"
  },
  "structural_elements": [
    {
      "id": "elem-1",
      "name": "string (e.g. Main Bridge Pier P1, Abutment Wall A1, Superstructure Deck Slab)",
      "category": "string (Pier, Abutment, Deck, Column, Beam, Wall, Slab, Truss, Plate, Rib, Foundation)",
      "quantity": "number or string",
      "dimensions": "string (e.g. 1200 mm diameter column, 250 mm thick deck)",
      "material": "string (e.g. Grade C35/45 Reinforced Concrete, Grade S355 Structural Steel)",
      "role": "string (e.g. Transfers superstructure dead and live traffic loads to foundation footings)"
    }
  ],
  "fasteners_and_connections": [
    {
      "id": "fast-1",
      "type": "string (e.g. Elastomeric Bridge Bearing Pad, M24 Grade 8.8 Anchor Bolts, 10mm Fillet Weld)",
      "location": "string (e.g. Pier-to-Girder Bearing Interface, Abutment Expansion Joint)",
      "quantity_or_length": "string (e.g. 4 bearings per pier cap, 12 bolts per baseplate)",
      "specifications": "string (e.g. Neoprene bearing 300x400x50 mm, hot-dip galvanized)",
      "fixity": "string (Pinned, Expansion / Roller, Fixed)"
    }
  ],
  "assembly_hierarchy": [
    {
      "joint_name": "string (e.g. Deck-to-Pier Cap Interface, Girder Splice)",
      "members_joined": ["string", "string"],
      "connection_method": "string",
      "load_transfer_path": "string"
    }
  ],
  "detected_annotations": [
    "string of notes or dimension callouts extracted from image"
  ],
  "geometric_complexity_rating": "string (Low, Medium, High, Extreme)",
  "deconstruction_summary": "string summary of structural topology and assembly"
}`;

  let userPrompt = `Analyze this engineering image thoroughly.
Component Name: ${componentName || "Engineering Design"}
Structural Category: ${systemType || "Standard Engineering Structure"}
User Application Notes: ${applicationNotes || "Standard structural application"}
Deconstruct every single element, wall, column, beam, pier, deck, fastener, screw, bolt, weld, thickness, and connection with full engineering precision.`;

  if (genaiData && genaiData.active) {
    const cnn = genaiData.cnn || {};
    const cv = genaiData.cv || {};
    userPrompt += `\n\n[GENAI TRAINED DAMAGE PREDICTION & IMAGE PROCESSING]:
- Unified Trained Verdict: ${genaiData.verdict || "UNKNOWN"} (Confidence: ${((genaiData.damage_confidence || 0) * 100).toFixed(1)}%)
- Top Surface Classification: ${genaiData.top_surface_class || "Unknown"}
- OpenCV Contrast & Edge Density: ${cv.edge_density_percent || 0}% (Raw mean: ${cv.mean_intensity_raw ?? "N/A"}, CLAHE enhanced mean: ${cv.mean_intensity_enhanced ?? "N/A"})
- 6-Class CNN Surface & Fault Breakdown: ${JSON.stringify(cnn.class_summary || {})}
- CNN Flagged Defect Regions: ${JSON.stringify((cnn.fault_regions || []).slice(0, 8))}
Use these trained model findings to confirm whether structural defects exist and map them to physical elements.`;
  }

  const messages = [
    { role: "system", content: systemPrompt },
    {
      role: "user",
      content: [
        { type: "text", text: userPrompt },
        { type: "image_url", image_url: { url: base64Image } }
      ]
    }
  ];

  return executeAiCall({
    agentIndex: 1,
    agentName: "Vision & Structural Deconstruction Agent",
    model: MODELS.VISION_PRIMARY,
    messages,
    maxTokens: 4096,
    temperature: 0.2,
    responseFormat: { type: "json_object" },
    requiredKeys: ["structural_elements", "fasteners_and_connections"],
    customKeys,
    onProgress
  });
}

module.exports = { runVisionAgent };