const { executeAiCall } = require("../utils/aiCall");
const { MODELS } = require("../utils/groqClient");

/**
 * Agent 2: Real-World Scenario & Environmental Load Agent
 * Takes the deconstructed geometry and application context from Agent 1
 * and calculates realistic dead, live, wind, seismic, thermal, and abnormal load scenarios.
 */
async function runScenarioAgent({ deconstructionData, systemType, applicationNotes, customKeys, onProgress }) {
  const systemPrompt = `You are Agent 2: Real-World Scenario & Environmental Load Specialist for "BeforeYouBuild AI".
Your mission is to formulate an exhaustive, realistic engineering load schedule and environmental exposure profile based on the structural system deconstructed by Agent 1.

CRITICAL INSTRUCTIONS:
1. Dead Loads (G): Calculate or estimate self-weight based on member dimensions, volumes, and material densities (e.g. steel 7850 kg/m³, concrete 2400-2500 kg/m³, timber 500 kg/m³), plus superimposed dead loads (wearing surface, parapets, MEP).
2. Live Loads (Q): Realistic operational live loads based on usage (e.g. bridge traffic HL-93 / Eurocode LM1, pedestrian 5.0 kN/m², industrial machinery 5.0-10.0 kN/m²).
3. Aerodynamic & Wind Loads (W): Calculate realistic wind pressure based on structure height, exposure category, and aerodynamic drag. Include stagnation pressure, lateral windward force, and leeward suction / uplift.
4. Seismic & Dynamic Loads (E): Estimate base shear lateral coefficients, peak ground acceleration sensitivity, and dynamic vibration risks from cyclic traffic or wind-induced vortex shedding.
5. Thermal & Weathering Extremes:
   - Temperature extremes (e.g. -20°C to +45°C ambient, +65°C direct solar surface temp).
   - Thermal gradient (ΔT) and unrestrained expansion/contraction ΔL = α × L × ΔT.
   - Moisture, freeze-thaw cycles, river scour / water flow velocity, humidity, UV radiation, and atmospheric corrosion classification (C1 to C5-M marine).
6. Foreseeable Misuse & Abnormal Scenarios:
   - 1.5x extreme overload or vehicular impact.
   - Scour undermining pier foundation or seismic acceleration.

Respond strictly with a valid JSON object matching this schema:
{
  "environmental_profile": {
    "intended_environment": "string (e.g. River Valley / High Humidity, Coastal Urban, Heavy Industrial)",
    "temperature_range": {
      "min_celsius": "number or string",
      "max_celsius": "number or string",
      "solar_peak_surface_temp": "string",
      "thermal_expansion_gradient": "string"
    },
    "corrosion_category": "string (e.g. ISO 12944 C4 High or C5-M)",
    "humidity_and_weather": "string describing rain, river flow, freeze-thaw, UV exposure"
  },
  "load_cases": [
    {
      "case_id": "LC-1",
      "name": "Normal Operating Load",
      "type": "Dead + Normal Live",
      "primary_load_values": "string",
      "duration_and_cycles": "string",
      "description": "string explaining normal expected operating state"
    },
    {
      "case_id": "LC-2",
      "name": "Maximum Environmental Combined Load",
      "type": "Dead + Live + Wind + Thermal",
      "primary_load_values": "string",
      "duration_and_cycles": "string",
      "description": "string explaining peak environmental storm/temperature combination"
    },
    {
      "case_id": "LC-3",
      "name": "Seismic & Dynamic Hydrodynamic Load",
      "type": "Dead + Live + Seismic / Scour",
      "primary_load_values": "string",
      "duration_and_cycles": "string",
      "description": "string detailing lateral earthquake or water flow resonance shock"
    },
    {
      "case_id": "LC-4",
      "name": "Foreseeable Misuse / Overload Condition",
      "type": "Abnormal Load (1.5x Peak)",
      "primary_load_values": "string",
      "duration_and_cycles": "string",
      "description": "string detailing accidental overload or collision"
    }
  ],
  "governing_design_criteria": [
    "string list of critical criteria"
  ],
  "scenario_summary": "string overview of environmental and load demands"
}`;

  const userPrompt = `Structural Deconstruction data from Agent 1:
System Type: ${systemType || deconstructionData?.system_type || "Mechanical / Civil System"}
Component: ${deconstructionData?.component_name || "Engineering Component"}
Dimensions: ${JSON.stringify(deconstructionData?.overall_dimensions || {})}
Elements Cataloged: ${deconstructionData?.structural_elements?.length || 0} members
Fasteners: ${deconstructionData?.fasteners_and_connections?.length || 0} connections
User Application Notes: ${applicationNotes || "Standard operating conditions"}

Generate the complete real-life load schedule, wind, seismic, thermal gradient, weather factors, and overload scenarios.`;

  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt }
  ];

  return executeAiCall({
    agentIndex: 2,
    agentName: "Real-World Scenario & Environmental Load Agent",
    model: MODELS.REASONING_PRIMARY,
    messages,
    maxTokens: 4096,
    temperature: 0.25,
    responseFormat: { type: "json_object" },
    reasoningEffort: "low",
    requiredKeys: ["environmental_profile", "load_cases"],
    customKeys,
    onProgress
  });
}

module.exports = { runScenarioAgent };