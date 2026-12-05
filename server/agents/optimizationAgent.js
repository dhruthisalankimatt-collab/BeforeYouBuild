const { executeAiCall } = require("../utils/aiCall");
const { MODELS } = require("../utils/groqClient");

/**
 * Agent 5: Engineering Optimization & Remediation Agent
 */
async function runOptimizationAgent({ deconstructionData, structuralData, scenarioData, customKeys, onProgress }) {
  const systemPrompt = `You are Agent 5: Senior Engineering Design Optimization & Remediation Specialist for "BeforeYouBuild AI".
Your mission is to provide concrete, mathematically justified engineering solutions for every failure mode and structural gap identified by Agent 3.

CRITICAL INSTRUCTIONS:
1. Geometric & Sectional Adjustments: Specify exact dimension changes (e.g. "Increase girder flange thickness from 16mm to 25mm", "Add 250mm filleted transition at pier-column interface").
2. Structural Reinforcements: Detail exact additions (e.g. "Install rip-rap stone scour armor around pier footing", "Add shear cross-frames between main longitudinal girders").
3. Fasteners & Joint Upgrades: Specify connection fixes (e.g. "Upgrade elastomeric bearing pads to multi-directional PTFE pot bearings", "Increase anchor bolt diameter from M24 to M36 Grade 8.8").
4. Material Alternatives: Compare original material against superior alternatives (e.g. Upgrade C30 concrete to C45 high-durability microsilica concrete for water exposure, or epoxy-coated rebar).
5. Quantified Performance Comparison:
   - Original Factor of Safety vs Optimized Factor of Safety.
   - Estimated weight / mass percentage change.
   - Relative manufacturing or construction cost impact.

Respond strictly with a valid JSON object matching this schema:
{
  "optimization_strategy_summary": "string overview of recommended design improvements",
  "remediation_actions": [
    {
      "id": "OPT-1",
      "target_component_or_gap": "string",
      "action_type": "string (Geometry Resize, Stiffener Addition, Fastener Upgrade, Material Change)",
      "current_specification": "string",
      "recommended_specification": "string",
      "engineering_justification": "string",
      "fos_improvement": "string (e.g. 0.85 -> 2.15)",
      "mass_impact": "string (e.g. +6% mass)",
      "cost_impact": "string (e.g. +8% material cost, eliminates catastrophic failure risk)"
    }
  ],
  "material_comparison_table": [
    {
      "option_name": "string (Current vs Alternative 1 vs Alternative 2)",
      "material": "string",
      "yield_strength": "string",
      "ultimate_strength": "string",
      "durability_and_corrosion": "string",
      "cost_index": "string",
      "recommendation": "string (Recommended, Acceptable, Not Recommended)"
    }
  ],
  "predicted_performance_after_optimization": {
    "projected_overall_fos": "number or string (e.g. 2.25)",
    "deflection_reduction_percent": "string (e.g. 45% reduction)",
    "fatigue_life_extension": "string (e.g. > 100 years design life)",
    "compliance_status": "string (Fully Compliant with AASHTO / Eurocode)"
  }
}`;

  const userPrompt = `Develop comprehensive engineering optimizations:
Component: ${deconstructionData?.component_name || "Structural Design"}
Identified Failure Modes: ${JSON.stringify(structuralData?.failure_modes_analyzed || [])}
Design Gaps: ${JSON.stringify(structuralData?.design_gaps_identified || [])}
Current Lowest FoS: ${structuralData?.structural_health_summary?.lowest_factor_of_safety || "Unknown"}
Governing Load Case: ${JSON.stringify(scenarioData?.load_cases?.[1] || {})}

Provide exact dimensional changes, reinforcements, fastener upgrades, and material comparisons.`;

  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt }
  ];

  return executeAiCall({
    agentIndex: 5,
    agentName: "Design Optimization & Remediation Agent",
    model: MODELS.REASONING_PRIMARY,
    messages,
    maxTokens: 4096,
    temperature: 0.2,
    responseFormat: { type: "json_object" },
    reasoningEffort: "low",
    requiredKeys: ["remediation_actions", "material_comparison_table"],
    customKeys,
    onProgress
  });
}

module.exports = { runOptimizationAgent };