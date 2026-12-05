const { executeAiCall } = require("../utils/aiCall");
const { MODELS } = require("../utils/groqClient");

/**
 * Agent 3: Structural Integrity, Sustainability & Gap Detection Agent
 */
async function runStructuralAgent({ deconstructionData, scenarioData, customKeys, onProgress, genaiData }) {
  const systemPrompt = `You are Agent 3: Senior Structural Integrity, Failure Physics & Sustainability Specialist for "BeforeYouBuild AI".
Your mission is to perform an uncompromising structural mechanics assessment, durability/sustainability audit, gap detection analysis, and pinpoint failure locations.

CRITICAL INSTRUCTIONS:
1. Load Path & Mechanics Analysis: Trace the flow of forces from points of application through beams, columns, piers, abutments, slabs, plates, and connections down to foundation.
2. Failure Modes Evaluation:
   - Flexural / Bending Yield: Check maximum bending stress vs material yield strength (σ_max vs f_y).
   - Direct & Punching Shear: Check girder shear, slab punching shear, bearing shear.
   - Buckling: Pier slenderness Euler buckling, lateral-torsional buckling of girders, local plate buckling.
   - Connection & Fastener Failures: Bearing pad degradation, anchor bolt pull-out/shear, joint tear-out.
   - Thermal & Cyclic Fatigue: Thermal expansion restraint stresses (σ = E × α × ΔT) and cyclic traffic fatigue.
   - Deflection & Vibration: Serviceability limits (δ_max ≤ L/500 or L/800 for bridges).
3. Sustainability & Durability Audit:
   - Water / scour resistance, freeze-thaw damage, carbonation/chloride attack on rebar.
   - Thermal expansion gaps and elastomeric bearing life.
4. GAP ANALYSIS (ESSENTIAL):
   - Explicitly list EVERY structural gap, missing element, or design deficiency.
   - For each gap: what is missing, where must it be filled, and why it is dangerous if omitted.
5. FAILURE REGIONS (COORDINATES FOR VISUAL HIGHLIGHTING):
   - Provide normalized bounding box coordinates on the uploaded diagram (percentage values 0 to 100 for x, y, width, height) where each critical stress concentration or failure occurs.

Respond strictly with a valid JSON object matching this schema:
{
  "structural_health_summary": {
    "status": "string (Pass, Marginal, Fail / Redesign Required)",
    "governing_failure_mode": "string",
    "lowest_factor_of_safety": "number (e.g. 0.85, 1.42, 2.1)",
    "required_factor_of_safety": "number (e.g. 1.67)",
    "overall_integrity_rating": "string (e.g. 42/100 or Critical Vulnerability)"
  },
  "failure_modes_analyzed": [
    {
      "mode_name": "string (e.g. Mid-Span Bending Moment Yield, Pier Cap Shear Failure, Thermal Expansion Restraint Stress)",
      "component_affected": "string",
      "calculated_stress_or_load": "string",
      "factor_of_safety": "number or string",
      "severity": "string (CRITICAL, HIGH, MODERATE, LOW)",
      "failure_mechanics": "string explaining how and why failure occurs"
    }
  ],
  "design_gaps_identified": [
    {
      "gap_id": "GAP-1",
      "severity": "string (CRITICAL, HIGH, MODERATE)",
      "title": "string (e.g. Insufficient Pier Scour Protection, Missing Expansion Joint Dampers)",
      "description": "string detailed description of the gap",
      "where_to_fill": "string exact location and remedy needed to fill this gap",
      "consequence_if_unfilled": "string failure scenario if ignored"
    }
  ],
  "sustainability_and_durability": {
    "overall_verdict": "string (Sustainable, Conditionally Sustainable, Unsustainable)",
    "lifespan_estimate": "string (e.g. 50-75 years with proper bearing replacement)",
    "corrosion_and_weather_risk": "string",
    "thermal_efficiency_and_bridging": "string",
    "embodied_carbon_and_material_usage": "string",
    "durability_recommendations": ["string"]
  },
  "failure_regions_coordinates": [
    {
      "id": "FR-1",
      "title": "string (e.g. Central Pier Cap Bearing Interface)",
      "component_affected": "string (name of the specific visible part, e.g. Base Frame, Arm Link, Wrist Assembly, or note if underground/internal)",
      "severity": "CRITICAL",
      "x": "number (0-100 percentage from left of image)",
      "y": "number (0-100 percentage from top of image)",
      "width": "number (0-100 percentage width of failure zone)",
      "height": "number (0-100 percentage height of failure zone)",
      "failure_type": "string (Bending Yield, Bearing Failure, Shear, Scour Undermining)",
      "description": "string concise note for visual marker"
    }
  ],
  "integrity_verdict_notes": "string comprehensive engineering commentary"
}`;

  let userPrompt = `Evaluate this structural system:
Deconstructed Elements: ${JSON.stringify(deconstructionData?.structural_elements || [])}
Connections & Fasteners: ${JSON.stringify(deconstructionData?.fasteners_and_connections || [])}
Load Scenarios & Environmental Demands: ${JSON.stringify(scenarioData?.load_cases || [])}
Environmental Profile: ${JSON.stringify(scenarioData?.environmental_profile || {})}

Identify all failure modes, evaluate sustainability, catalog all design gaps (what is missing and where to fill), name the specific visible part each failure zone refers to in component_affected, and provide coordinate estimates (0-100%) for visual failure highlighting.`;

  if (genaiData && genaiData.active) {
    const cnn = genaiData.cnn || {};
    const vae = genaiData.vae || {};
    userPrompt += `\n\n[GENAI TRAINED DAMAGE & ANOMALY VERDICT (DAE + OpenCV + 6-Class CNN + VAE)]:
- Unified Damage Verdict: ${genaiData.verdict || "UNKNOWN"} (Damage Detected: ${Boolean(genaiData.damage_detected)}, Confidence: ${((genaiData.damage_confidence || 0) * 100).toFixed(1)}%)
- CNN Fault Probability: ${((cnn.fault_probability || 0) * 100).toFixed(1)}% | Top Surface Class: ${genaiData.top_surface_class || "Unknown"}
- CNN Flagged Defect Coordinates: ${JSON.stringify((cnn.fault_regions || []).slice(0, 8))}
- VAE Structural Anomaly Score: ${vae.mean_anomaly_score || 0}
- VAE Flagged Anomaly Regions: ${JSON.stringify(vae.anomalous_regions || [])}
Use this trained model verdict and defect coordinates to determine whether a real structural defect is present and generate failure_regions_coordinates accordingly.`;
  }

  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt }
  ];

  return executeAiCall({
    agentIndex: 3,
    agentName: "Structural Integrity, Sustainability & Gap Detection Agent",
    model: MODELS.REASONING_PRIMARY,
    messages,
    maxTokens: 4096,
    temperature: 0.2,
    responseFormat: { type: "json_object" },
    reasoningEffort: "low",
    requiredKeys: [
      "structural_health_summary",
      "failure_modes_analyzed",
      "design_gaps_identified",
      "failure_regions_coordinates"
    ],
    customKeys,
    onProgress
  });
}

module.exports = { runStructuralAgent };