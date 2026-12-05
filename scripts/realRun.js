const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const { runMultiAgentPipeline } = require("../server/orchestrator");

async function executeRealRun() {
  console.log("=================================================");
  console.log("BeforeYouBuild AI — Live Benchmark Execution");
  console.log("=================================================");

  const imagePath = path.join(__dirname, "../public/demo/river-crossing-bridge.png");
  if (!fs.existsSync(imagePath)) {
    console.error("Benchmark image not found:", imagePath);
    process.exit(1);
  }

  const timings = {};
  const agentResults = {};
  const retries = [];
  let stepStart = Date.now();
  let currentStep = 0;

  console.log(`Starting real run with image: ${path.basename(imagePath)}`);
  const overallStart = Date.now();

  try {
    const results = await runMultiAgentPipeline({
      imagePath,
      componentName: "River Crossing Bridge Blueprint",
      systemType: "Civil Structure / Bridge / Truss",
      applicationNotes: "Two-lane vehicular bridge crossing a turbulent river valley subject to seasonal high currents, scour vulnerability, dynamic heavy vehicular traffic, and sub-zero winter temperatures.",
      onProgress: (progress) => {
        const now = Date.now();
        if (progress.status === "running") {
          currentStep = progress.step;
          stepStart = now;
          console.log(`\n▶ [Agent ${progress.step}] ${progress.agentName} started...`);
        } else if (progress.status === "retrying") {
          retries.push({ step: progress.step, details: progress.details });
          console.log(`  ↻ [Retry] ${progress.details?.message}`);
        } else if (progress.status === "completed") {
          const duration = ((now - stepStart) / 1000).toFixed(2);
          timings[`agent_${progress.step}`] = `${duration}s`;
          console.log(`  ✓ [Agent ${progress.step}] Completed in ${duration}s.`);
          console.log(`    Key used: ${progress.details?.keyUsed || 'N/A'} (${progress.details?.keySource || 'N/A'})`);
          console.log(`    Summary: ${progress.details?.summary || 'Completed'}`);
        } else if (progress.status === "image") {
          console.log(`  🖼 [Image Ready] ${progress.details?.kind}: ${progress.details?.url} (${progress.details?.provider})`);
        }
      }
    });

    const totalDuration = ((Date.now() - overallStart) / 1000).toFixed(2);
    console.log("\n=================================================");
    console.log(`✓ Real Run Completed in ${totalDuration}s`);
    console.log("=================================================");

    console.log("\nTimings per agent:");
    for (const [k, v] of Object.entries(timings)) {
      console.log(`  ${k}: ${v}`);
    }

    console.log("\nKey assignments & providers:");
    for (const [agent, info] of Object.entries(results.keyAssignments || {})) {
      console.log(`  ${agent}: ${info.key} (${info.source})`);
    }
    console.log(`  Damage image provider: ${results.agents?.highlight?.damage_provider || 'N/A'}`);
    console.log(`  Optimized image provider: ${results.agents?.highlight?.optimized_provider || 'N/A'}`);

    console.log(`\nRetries encountered: ${retries.length}`);
    retries.forEach((r, i) => console.log(`  ${i + 1}. Step ${r.step}: ${r.details?.message}`));

    // Audit fields for empty values
    console.log("\nField completeness audit:");
    const agents = results.agents || {};
    const checks = [
      ["Agent 1 Structural Elements", agents.vision?.structural_elements?.length > 0],
      ["Agent 1 Fasteners", agents.vision?.fasteners_and_connections?.length > 0],
      ["Agent 1 Assembly Hierarchy", agents.vision?.assembly_hierarchy?.length > 0],
      ["Agent 1 Detected Annotations", agents.vision?.detected_annotations?.length > 0],
      ["Agent 2 Environmental Profile", !!agents.scenarios?.environmental_profile?.intended_environment],
      ["Agent 2 Load Cases", agents.scenarios?.load_cases?.length > 0],
      ["Agent 2 Governing Criteria", agents.scenarios?.governing_design_criteria?.length > 0],
      ["Agent 3 Structural Health Summary", !!agents.structural?.structural_health_summary?.status],
      ["Agent 3 Lowest FoS", agents.structural?.structural_health_summary?.lowest_factor_of_safety !== undefined],
      ["Agent 3 Failure Modes", agents.structural?.failure_modes_analyzed?.length > 0],
      ["Agent 3 Design Gaps", agents.structural?.design_gaps_identified?.length > 0],
      ["Agent 3 Failure Regions Coordinates", agents.structural?.failure_regions_coordinates?.length > 0],
      ["Agent 3 Durability Recommendations", agents.structural?.sustainability_and_durability?.durability_recommendations?.length > 0],
      ["Agent 4 Callouts", agents.highlight?.callouts?.length > 0],
      ["Agent 4 Damage Image URL", !!agents.highlight?.ai_simulation_image_url],
      ["Agent 4 Optimized Image URL", !!agents.highlight?.optimized_image_url],
      ["Agent 5 Remediation Actions", agents.optimization?.remediation_actions?.length > 0],
      ["Agent 5 Material Comparison", agents.optimization?.material_comparison_table?.length > 0],
      ["Agent 5 Predicted Performance", !!agents.optimization?.predicted_performance_after_optimization?.projected_overall_fos],
      ["Agent 6 Executive Verdict", !!agents.report?.executive_verdict?.status],
      ["Agent 6 Verification Audit", agents.report?.verification_audit?.length > 0],
      ["Agent 6 Critical Risks Summary", agents.report?.critical_risks_and_gaps_summary?.length > 0],
      ["Agent 6 Actionable Next Steps", agents.report?.actionable_next_steps?.length > 0]
    ];

    let emptyCount = 0;
    checks.forEach(([name, passed]) => {
      if (passed) {
        console.log(`  ✓ ${name}: Present`);
      } else {
        console.log(`  ✕ ${name}: EMPTY`);
        emptyCount++;
      }
    });

    console.log(`\nEmpty fields found: ${emptyCount}`);
    console.log(`Final Executive Verdict: ${agents.report?.executive_verdict?.status} - ${agents.report?.executive_verdict?.headline}`);

  } catch (err) {
    console.error("\n✕ Live Run Failed:", err.message);
    process.exit(1);
  }
}

executeRealRun();
