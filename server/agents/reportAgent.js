const { executeAiCall } = require("../utils/aiCall");
const { MODELS } = require("../utils/groqClient");

/**
 * Agent 6: Independent Verification & Master Report Agent
 * Audits consistency and physical realism, and synthesizes the master engineering assessment.
 */
async function runReportAgent({
  deconstructionData,
  scenarioData,
  structuralData,
  highlightData,
  optimizationData,
  customKeys,
  onProgress,
  genaiData
}) {
  const systemPrompt = `You are Agent 6: Senior Independent Verification & Master Report Specialist for "BeforeYouBuild AI".
Your mission is to perform an impartial, independent audit of all prior agent findings, check dimensional and physical consistency, and assemble the comprehensive master engineering assessment.

CRITICAL INSTRUCTIONS:
1. Independent Physical & Dimensional Audit:
   - Check unit consistency (mm, m, N, kN, MPa, GPa).
   - Verify boundary conditions, shear and moment equilibrium.
   - Confirm whether assumptions are valid or if nonlinear/plastic degradation occurs.
2. Executive Verdict:
   - Must be one of:
     * "PASS" (Suitable for Manufacture / Construction)
     * "CONDITIONAL" (Passes with Mandatory Remediation)
     * "CRITICAL FAILURE" (Redesign Required Before Building)
3. Compile the Complete Master Assessment:
   - Executive Summary
   - Component & Assembly Ledger
   - Environmental & Scenario Schedule
   - Structural Failure & Gap Matrix
   - Actionable Remediation Roadmap
   - Verification Checklist & Assumptions

Respond strictly with a valid JSON object matching this schema:
{
  "executive_verdict": {
    "status": "string (PASS, CONDITIONAL, CRITICAL FAILURE)",
    "status_color": "string (green, amber, red)",
    "overall_factor_of_safety": "number or string",
    "required_factor_of_safety": "number or string",
    "headline": "string punchy executive headline",
    "summary": "string high-level summary of findings"
  },
  "verification_audit": [
    {
      "check_name": "string (e.g. Dimensional & Unit Consistency, Load Path Equilibrium, Dynamic Resonance Risk, Foundation Stability)",
      "status": "string (Verified, Warning, Failed)",
      "details": "string"
    }
  ],
  "critical_risks_and_gaps_summary": [
    {
      "rank": "number",
      "risk_title": "string",
      "severity": "string (CRITICAL, HIGH, MODERATE)",
      "location": "string",
      "remedy": "string"
    }
  ],
  "actionable_next_steps": [
    "string numbered step 1",
    "string numbered step 2",
    "string numbered step 3"
  ],
  "assumptions_and_limitations": [
    "string documented engineering assumption or limitation"
  ],
  "sign_off_note": "string professional engineering disclaimer"
}`;

  // Compact real findings to stay well within token budget while giving Agent 6 real context
  const compactedFailureModes = (structuralData?.failure_modes_analyzed || []).map(f => ({
    mode: f.mode_name,
    component: f.component_affected,
    severity: f.severity,
    fos: f.factor_of_safety,
    mechanics: f.failure_mechanics
  }));

  const compactedGaps = (structuralData?.design_gaps_identified || []).map(g => ({
    id: g.gap_id,
    title: g.title,
    severity: g.severity,
    where_to_fill: g.where_to_fill,
    consequence: g.consequence_if_unfilled
  }));

  const compactedRemediations = (optimizationData?.remediation_actions || []).map(r => ({
    id: r.id,
    target: r.target_component_or_gap,
    action: r.action_type,
    current: r.current_specification,
    recommended: r.recommended_specification,
    fos_gain: r.fos_improvement
  }));

  const compactedLoadCases = (scenarioData?.load_cases || []).map(lc => ({
    id: lc.case_id,
    name: lc.name,
    type: lc.type,
    primary_values: lc.primary_load_values
  }));

  let userPrompt = `Synthesize the Master Engineering Assessment with full independent verification:
Component: ${deconstructionData?.component_name || "Design Evaluation"}
System Type: ${deconstructionData?.system_type || "Structural / Civil"}
Structural Dimensions: ${JSON.stringify(deconstructionData?.overall_dimensions || {})}
Structural Members Count: ${deconstructionData?.structural_elements?.length || 0}
Fasteners Count: ${deconstructionData?.fasteners_and_connections?.length || 0}

Load Cases Formulated:
${JSON.stringify(compactedLoadCases, null, 1)}

Structural Health Summary:
Status: ${structuralData?.structural_health_summary?.status || "Evaluated"}
Lowest FoS: ${structuralData?.structural_health_summary?.lowest_factor_of_safety || "N/A"}
Governing Failure Mode: ${structuralData?.structural_health_summary?.governing_failure_mode || "N/A"}

Critical Failure Modes Analyzed:
${JSON.stringify(compactedFailureModes, null, 1)}

Design Gaps Identified (What is missing & where to fill):
${JSON.stringify(compactedGaps, null, 1)}

Visual Failure Regions: ${highlightData?.callouts?.length || 0} localized zones flagged

Proposed Remediation Actions:
${JSON.stringify(compactedRemediations, null, 1)}
Projected FoS After Optimization: ${optimizationData?.predicted_performance_after_optimization?.projected_overall_fos || "N/A"}`;

  if (genaiData && genaiData.active) {
    const cnn = genaiData.cnn || {};
    const vae = genaiData.vae || {};
    const cv = genaiData.cv || {};
    userPrompt += `\n\nGenAI Trained Damage Detection Summary (DAE + OpenCV + 6-Class CNN + VAE):
- Unified Damage Verdict: ${genaiData.verdict || "UNKNOWN"} (Confidence: ${((genaiData.damage_confidence || 0) * 100).toFixed(1)}%, Top Class: ${genaiData.top_surface_class || "Unknown"})
- Module 1 (OpenCV): Edge density ${cv.edge_density_percent || 0}%, CLAHE contrast (${cv.mean_intensity_raw ?? "N/A"} -> ${cv.mean_intensity_enhanced ?? "N/A"})
- Module 2 (6-Class CNN): Fault Probability ${((cnn.fault_probability || 0) * 100).toFixed(1)}% | Regions scanned: ${cnn.detected_count || 0}
- Module 3 (VAE Anomaly Scan): Mean anomaly score ${vae.mean_anomaly_score || 0} (${vae.anomalous_regions?.length || 0} anomaly clusters)`;
  }

  userPrompt += `\n\nPerform the independent verification and compile the final executive engineering report.`;

  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt }
  ];

  return executeAiCall({
    agentIndex: 6,
    agentName: "Independent Verification & Master Report Agent",
    model: MODELS.REASONING_PRIMARY,
    messages,
    maxTokens: 4096,
    temperature: 0.2,
    responseFormat: { type: "json_object" },
    reasoningEffort: "low",
    requiredKeys: [
      "executive_verdict",
      "verification_audit",
      "critical_risks_and_gaps_summary",
      "actionable_next_steps"
    ],
    customKeys,
    onProgress
  });
}

module.exports = { runReportAgent };