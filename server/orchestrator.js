const path = require("path");
const fs = require("fs");
const { runVisionAgent } = require("./agents/visionAgent");
const { runScenarioAgent } = require("./agents/scenarioAgent");
const { runStructuralAgent } = require("./agents/structuralAgent");
const { runHighlightAgent } = require("./agents/highlightAgent");
const { runOptimizationAgent } = require("./agents/optimizationAgent");
const { runReportAgent } = require("./agents/reportAgent");
const { generateRunId, saveRun, getRun, updateRun } = require("./utils/runStore");
const { regenerateImage } = require("./utils/imageProvider");
const { parseImageDimensions } = require("./utils/imageDimensions");
const {
  checkGenAiHealth,
  analyzeStructuralDamage
} = require("./utils/genaiBridge");

/**
 * Central Orchestrator: Coordinates the 6-agent sequential pipeline
 * with partial results streaming, run persistence, and resume capability.
 */
async function runMultiAgentPipeline({
  runId = null,
  imagePath,
  componentName,
  systemType,
  applicationNotes,
  customKeys = {},
  onProgress = null,
  startFromStep = 1,
  existingResults = null
}) {
  const currentRunId = runId || generateRunId();

  const notify = (step, agentName, status, details = {}) => {
    if (typeof onProgress === "function") {
      onProgress({
        runId: currentRunId,
        step,
        agentName,
        status,
        details,
        timestamp: new Date().toISOString()
      });
    }
  };

  const filename = path.basename(imagePath);
  const webImageUrl = imagePath.includes("demo") ? `/demo/${filename}` : `/uploads/${filename}`;

  let imageDims = { width: 1200, height: 800, aspectRatio: 1.5, orientation: "landscape" };
  try {
    if (fs.existsSync(imagePath)) {
      const imgBuffer = fs.readFileSync(imagePath);
      imageDims = parseImageDimensions(imgBuffer, path.extname(imagePath));
    }
  } catch (dimErr) {
    console.warn("[Orchestrator] Failed reading image dimensions:", dimErr.message);
  }

  const results = existingResults || {
    runId: currentRunId,
    id: currentRunId,
    startedAt: new Date().toISOString(),
    componentName: componentName || "Engineering Component",
    systemType: systemType || "Civil Structure / Bridge / Truss",
    applicationNotes: applicationNotes || "",
    imagePath,
    imageUrl: webImageUrl,
    filename,
    image: {
      width: imageDims.width,
      height: imageDims.height,
      aspectRatio: imageDims.aspectRatio,
      orientation: imageDims.orientation
    },
    status: "running",
    agents: {},
    keyAssignments: {}
  };

  if (!results.image) {
    results.image = {
      width: imageDims.width,
      height: imageDims.height,
      aspectRatio: imageDims.aspectRatio,
      orientation: imageDims.orientation
    };
  }

  if (!results.imageUrl) results.imageUrl = webImageUrl;
  if (!results.filename) results.filename = filename;
  if (!results.agents) results.agents = {};
  if (!results.keyAssignments) results.keyAssignments = {};

  // Initial persistence
  saveRun(currentRunId, results);

  try {
    // ----------------------------------------------------
    // STEP 0: GenAI Deep Learning & Computer Vision Suite
    // ----------------------------------------------------
    if (!results.genai) {
      notify(0, "GenAI Deep Learning & Computer Vision Suite", "running", {
        message: "Executing OpenCV contrast enhancement, edge analysis, CNN classifier, and VAE anomaly scan..."
      });

      try {
        const health = await checkGenAiHealth();
        if (health.available) {
          const damageRes = await analyzeStructuralDamage(imagePath);
          if (damageRes && !damageRes.fallback && !damageRes.error) {
            results.genai = {
              active: true,
              damage_detected: damageRes.damage_detected,
              verdict: damageRes.verdict,
              damage_confidence: damageRes.damage_confidence,
              top_surface_class: damageRes.top_surface_class,
              summary: damageRes.summary,
              cv: damageRes.cv,
              dae: damageRes.dae,
              cnn: damageRes.cnn,
              vae: damageRes.vae
            };
            notify(0, "GenAI Deep Learning & Computer Vision Suite", "completed", {
              summary: damageRes.summary
            });
          } else {
            results.genai = { active: false, status: damageRes?.error || "GenAI inference unavailable" };
            notify(0, "GenAI Deep Learning & Computer Vision Suite", "completed", {
              summary: "GenAI engine unavailable — operating in direct Groq LLM mode."
            });
          }
        } else {
          results.genai = { active: false, status: "Python microservice offline - operating in direct LLM mode" };
          notify(0, "GenAI Deep Learning & Computer Vision Suite", "completed", {
            summary: "Python GenAI microservice offline. Operating in direct LLM mode."
          });
        }
      } catch (genAiErr) {
        results.genai = { active: false, error: genAiErr.message };
        notify(0, "GenAI Deep Learning & Computer Vision Suite", "completed", {
          summary: "GenAI module pass completed with local fallbacks."
        });
      }
      saveRun(currentRunId, results);
    }

    // ----------------------------------------------------
    // AGENT 1: Vision & Structural Deconstruction
    // ----------------------------------------------------
    if (startFromStep <= 1 || !results.agents.vision) {
      notify(1, "Vision & Structural Deconstruction Agent", "running", {
        message: "Deconstructing engineering diagram, cataloging members, fasteners, and dimensions..."
      });

      try {
        const agent1Res = await runVisionAgent({
          imagePath,
          componentName: results.componentName,
          systemType: results.systemType,
          applicationNotes: results.applicationNotes,
          customKeys,
          onProgress: (p) => notify(1, "Vision & Structural Deconstruction Agent", p.status, p.details),
          genaiData: results.genai
        });

        results.agents.vision = agent1Res.data;
        results.keyAssignments.agent_1 = { key: agent1Res.keyUsed, source: agent1Res.keySource };
        saveRun(currentRunId, results);

        notify(1, "Vision & Structural Deconstruction Agent", "completed", {
          keyUsed: agent1Res.keyUsed,
          keySource: agent1Res.keySource,
          elementsCount: agent1Res.data?.structural_elements?.length || 0,
          fastenersCount: agent1Res.data?.fasteners_and_connections?.length || 0,
          summary: `Deconstructed ${agent1Res.data?.structural_elements?.length || 0} members and ${agent1Res.data?.fasteners_and_connections?.length || 0} connections.`
        });

        notify(1, "Vision & Structural Deconstruction Agent", "partial", {
          agent: "vision",
          data: agent1Res.data
        });
      } catch (err1) {
        results.status = "failed";
        results.failedStep = 1;
        results.error = err1.message;
        saveRun(currentRunId, results);
        notify(1, "Vision & Structural Deconstruction Agent", "agent-failed", {
          error: err1.message,
          runId: currentRunId
        });
        throw err1;
      }
    }

    // ----------------------------------------------------
    // AGENT 2: Real-World Scenarios & Environmental Loads
    // ----------------------------------------------------
    if (startFromStep <= 2 || !results.agents.scenarios) {
      notify(2, "Real-World Scenario & Environmental Load Agent", "running", {
        message: "Calculating real-life dead, live, wind pressure, seismic, and thermal gradient loads..."
      });

      try {
        const agent2Res = await runScenarioAgent({
          deconstructionData: results.agents.vision,
          systemType: results.systemType,
          applicationNotes: results.applicationNotes,
          customKeys,
          onProgress: (p) => notify(2, "Real-World Scenario & Environmental Load Agent", p.status, p.details)
        });

        results.agents.scenarios = agent2Res.data;
        results.keyAssignments.agent_2 = { key: agent2Res.keyUsed, source: agent2Res.keySource };
        saveRun(currentRunId, results);

        notify(2, "Real-World Scenario & Environmental Load Agent", "completed", {
          keyUsed: agent2Res.keyUsed,
          keySource: agent2Res.keySource,
          loadCasesCount: agent2Res.data?.load_cases?.length || 0,
          summary: `Formulated ${agent2Res.data?.load_cases?.length || 0} environmental & load combinations.`
        });

        notify(2, "Real-World Scenario & Environmental Load Agent", "partial", {
          agent: "scenarios",
          data: agent2Res.data
        });
      } catch (err2) {
        results.status = "failed";
        results.failedStep = 2;
        results.error = err2.message;
        saveRun(currentRunId, results);
        notify(2, "Real-World Scenario & Environmental Load Agent", "agent-failed", {
          error: err2.message,
          runId: currentRunId
        });
        throw err2;
      }
    }

    // ----------------------------------------------------
    // AGENT 3: Structural Integrity, Sustainability & Gaps
    // ----------------------------------------------------
    if (startFromStep <= 3 || !results.agents.structural) {
      notify(3, "Structural Integrity, Sustainability & Gap Detection Agent", "running", {
        message: "Tracing load paths, auditing sustainability, detecting missing parts/gaps, and locating failure regions..."
      });

      try {
        const agent3Res = await runStructuralAgent({
          deconstructionData: results.agents.vision,
          scenarioData: results.agents.scenarios,
          customKeys,
          onProgress: (p) => notify(3, "Structural Integrity, Sustainability & Gap Detection Agent", p.status, p.details),
          genaiData: results.genai
        });

        results.agents.structural = agent3Res.data;
        results.keyAssignments.agent_3 = { key: agent3Res.keyUsed, source: agent3Res.keySource };
        saveRun(currentRunId, results);

        notify(3, "Structural Integrity, Sustainability & Gap Detection Agent", "completed", {
          keyUsed: agent3Res.keyUsed,
          keySource: agent3Res.keySource,
          status: agent3Res.data?.structural_health_summary?.status || "Assessed",
          lowestFoS: agent3Res.data?.structural_health_summary?.lowest_factor_of_safety || "N/A",
          gapsCount: agent3Res.data?.design_gaps_identified?.length || 0,
          failureRegionsCount: agent3Res.data?.failure_regions_coordinates?.length || 0,
          summary: `Lowest FoS: ${agent3Res.data?.structural_health_summary?.lowest_factor_of_safety || 'N/A'}, ${agent3Res.data?.design_gaps_identified?.length || 0} design gaps flagged.`
        });

        notify(3, "Structural Integrity, Sustainability & Gap Detection Agent", "partial", {
          agent: "structural",
          data: agent3Res.data
        });
      } catch (err3) {
        results.status = "failed";
        results.failedStep = 3;
        results.error = err3.message;
        saveRun(currentRunId, results);
        notify(3, "Structural Integrity, Sustainability & Gap Detection Agent", "agent-failed", {
          error: err3.message,
          runId: currentRunId
        });
        throw err3;
      }
    }

    // ----------------------------------------------------
    // AGENT 4: Visual Failure Highlighting & Damage Generator
    // ----------------------------------------------------
    if (startFromStep <= 4 || !results.agents.highlight) {
      notify(4, "Visual Failure Highlighting & Damage Generator", "running", {
        message: "Generating high-precision failure overlays and server-side visual damage simulation..."
      });

      try {
        const agent4Res = await runHighlightAgent({
          runId: currentRunId,
          originalImagePath: imagePath,
          imageDims: results.image,
          componentName: results.componentName,
          failureRegions: results.agents.structural?.failure_regions_coordinates || [],
          deconstructionData: results.agents.vision,
          structuralData: results.agents.structural,
          optimizationData: results.agents.optimization || {},
          customKeys,
          onProgress: (p) => notify(4, "Visual Failure Highlighting & Damage Generator", p.status, p.details)
        });

        results.agents.highlight = agent4Res.data;
        results.keyAssignments.agent_4 = { key: agent4Res.keyUsed, source: agent4Res.keySource };
        saveRun(currentRunId, results);

        notify(4, "Visual Failure Highlighting & Damage Generator", "completed", {
          keyUsed: agent4Res.keyUsed,
          keySource: agent4Res.keySource,
          highlightsCount: agent4Res.data?.callouts?.length || 0,
          aiImageReady: !!agent4Res.data?.ai_simulation_image_url,
          summary: `Rendered ${agent4Res.data?.callouts?.length || 0} failure zones over original drawing.`
        });

        // Emit image events
        notify(4, "Visual Failure Highlighting & Damage Generator", "image", {
          kind: "damage",
          status: "ready",
          url: agent4Res.data.ai_simulation_image_url,
          provider: agent4Res.data.damage_provider || "svg"
        });

        notify(4, "Visual Failure Highlighting & Damage Generator", "image", {
          kind: "optimized",
          status: agent4Res.data.optimized_image_url ? "ready" : "pending",
          url: agent4Res.data.optimized_image_url,
          provider: agent4Res.data.optimized_provider || "svg"
        });

        notify(4, "Visual Failure Highlighting & Damage Generator", "partial", {
          agent: "highlight",
          data: agent4Res.data
        });
      } catch (err4) {
        results.status = "failed";
        results.failedStep = 4;
        results.error = err4.message;
        saveRun(currentRunId, results);
        notify(4, "Visual Failure Highlighting & Damage Generator", "agent-failed", {
          error: err4.message,
          runId: currentRunId
        });
        throw err4;
      }
    }

    // ----------------------------------------------------
    // AGENT 5: Engineering Optimization & Remediation
    // ----------------------------------------------------
    if (startFromStep <= 5 || !results.agents.optimization) {
      notify(5, "Design Optimization & Remediation Agent", "running", {
        message: "Formulating dimensional reinforcements, stiffeners, fastener upgrades, and material alternatives..."
      });

      try {
        const agent5Res = await runOptimizationAgent({
          deconstructionData: results.agents.vision,
          structuralData: results.agents.structural,
          scenarioData: results.agents.scenarios,
          customKeys,
          onProgress: (p) => notify(5, "Design Optimization & Remediation Agent", p.status, p.details)
        });

        results.agents.optimization = agent5Res.data;
        results.keyAssignments.agent_5 = { key: agent5Res.keyUsed, source: agent5Res.keySource };

        // Refresh optimized image with Agent 5 remediations (from-scratch CAD blueprint via Groq)
        try {
          const refreshedOpt = await regenerateImage({
            runId: currentRunId,
            kind: "optimized",
            imagePath,
            failureRegions: results.agents.structural?.failure_regions_coordinates || [],
            remediationActions: agent5Res.data?.remediation_actions || [],
            componentName: results.componentName,
            projectedFoS: agent5Res.data?.predicted_performance_after_optimization?.projected_overall_fos,
            deconstructionData: results.agents.vision,
            structuralData: results.agents.structural,
            optimizationData: agent5Res.data,
            customKeys
          });
          if (results.agents.highlight) {
            results.agents.highlight.optimized_image_url = refreshedOpt.url;
            results.agents.highlight.optimized_provider = refreshedOpt.provider;
            delete results.agents.highlight.optimized_error;
          }
          notify(5, "Design Optimization & Remediation Agent", "image", {
            kind: "optimized",
            status: "ready",
            url: refreshedOpt.url,
            provider: refreshedOpt.provider
          });
        } catch (imageError) {
          console.error("[Optimized Design]", imageError.message);
          if (results.agents.highlight) {
            results.agents.highlight.optimized_image_url = null;
            results.agents.highlight.optimized_provider = "failed";
            results.agents.highlight.optimized_error = imageError.message;
          }
          notify(5, "Design Optimization & Remediation Agent", "image", { kind: "optimized", status: "failed", error: imageError.message });
        }

        saveRun(currentRunId, results);

        notify(5, "Design Optimization & Remediation Agent", "completed", {
          keyUsed: agent5Res.keyUsed,
          keySource: agent5Res.keySource,
          remediationsCount: agent5Res.data?.remediation_actions?.length || 0,
          projectedFoS: agent5Res.data?.predicted_performance_after_optimization?.projected_overall_fos || "Optimized",
          summary: `${agent5Res.data?.remediation_actions?.length || 0} engineering remediations generated.`
        });

        notify(5, "Design Optimization & Remediation Agent", "partial", {
          agent: "optimization",
          data: agent5Res.data
        });
      } catch (err5) {
        results.status = "failed";
        results.failedStep = 5;
        results.error = err5.message;
        saveRun(currentRunId, results);
        notify(5, "Design Optimization & Remediation Agent", "agent-failed", {
          error: err5.message,
          runId: currentRunId
        });
        throw err5;
      }
    }

    // ----------------------------------------------------
    // AGENT 6: Independent Verification & Master Report
    // ----------------------------------------------------
    if (startFromStep <= 6 || !results.agents.report) {
      notify(6, "Independent Verification & Master Report Agent", "running", {
        message: "Auditing consistency, conducting independent verification, and compiling the master assessment..."
      });

      try {
        const agent6Res = await runReportAgent({
          deconstructionData: results.agents.vision,
          scenarioData: results.agents.scenarios,
          structuralData: results.agents.structural,
          highlightData: results.agents.highlight,
          optimizationData: results.agents.optimization,
          customKeys,
          onProgress: (p) => notify(6, "Independent Verification & Master Report Agent", p.status, p.details),
          genaiData: results.genai
        });

        results.agents.report = agent6Res.data;
        results.keyAssignments.agent_6 = { key: agent6Res.keyUsed, source: agent6Res.keySource };
        saveRun(currentRunId, results);

        notify(6, "Independent Verification & Master Report Agent", "completed", {
          keyUsed: agent6Res.keyUsed,
          keySource: agent6Res.keySource,
          verdict: agent6Res.data?.executive_verdict?.status || "COMPLETE",
          headline: agent6Res.data?.executive_verdict?.headline || "Engineering Report Compiled",
          summary: `Master report assembled. Verdict: ${agent6Res.data?.executive_verdict?.status || 'COMPLETE'}`
        });

        notify(6, "Independent Verification & Master Report Agent", "partial", {
          agent: "report",
          data: agent6Res.data
        });
      } catch (err6) {
        results.status = "failed";
        results.failedStep = 6;
        results.error = err6.message;
        saveRun(currentRunId, results);
        notify(6, "Independent Verification & Master Report Agent", "agent-failed", {
          error: err6.message,
          runId: currentRunId
        });
        throw err6;
      }
    }

    results.completedAt = new Date().toISOString();
    results.status = "complete";
    results.success = true;
    saveRun(currentRunId, results);

    return results;
  } catch (err) {
    console.error("Pipeline Execution Error:", err);
    notify(99, "Pipeline Error", "failed", { error: err.message, runId: currentRunId });
    throw err;
  }
}

/**
 * Resumes a failed or incomplete run from the first failed agent.
 */
async function resumeMultiAgentPipeline({ runId, customKeys = {}, onProgress = null }) {
  const existing = getRun(runId);
  if (!existing) {
    throw new Error(`Run "${runId}" not found in run store.`);
  }

  // Determine starting step
  let startStep = 1;
  if (existing.agents?.vision) startStep = 2;
  if (existing.agents?.vision && existing.agents?.scenarios) startStep = 3;
  if (existing.agents?.vision && existing.agents?.scenarios && existing.agents?.structural) startStep = 4;
  if (existing.agents?.vision && existing.agents?.scenarios && existing.agents?.structural && existing.agents?.highlight) startStep = 5;
  if (existing.agents?.vision && existing.agents?.scenarios && existing.agents?.structural && existing.agents?.highlight && existing.agents?.optimization) startStep = 6;

  console.log(`Resuming run ${runId} from Step ${startStep}...`);

  return runMultiAgentPipeline({
    runId,
    imagePath: existing.imagePath,
    componentName: existing.componentName,
    systemType: existing.systemType,
    applicationNotes: existing.applicationNotes,
    customKeys,
    onProgress,
    startFromStep: startStep,
    existingResults: existing
  });
}

module.exports = {
  runMultiAgentPipeline,
  resumeMultiAgentPipeline
};