const fs = require("fs");
const path = require("path");
const { MODELS } = require("../server/utils/groqClient");
const { executeAiCall } = require("../server/utils/aiCall");

async function testRobotGrounding() {
  const imagePath = path.resolve(__dirname, "../tests/fixtures/robot-arm.jpg");
  const buf = fs.readFileSync(imagePath);
  const base64Img = "data:image/jpeg;base64," + buf.toString("base64");

  const prompt = `This engineering diagram has width = 452 pixels and height = 678 pixels.
Locate the following 4 components visible in the image:
1. "end effector (gripper)"
2. "controller cabinet"
3. "base frame"
4. "wrist assembly"

For each component, provide its exact bounding box.
If a component is clearly visible, set "located": true and provide the bounding box coordinates as percentages (0.0 to 100.0) from the top-left of the image:
- "x": percentage from left edge (0 to 100)
- "y": percentage from top edge (0 to 100)
- "width": percentage width of box (0 to 100)
- "height": percentage height of box (0 to 100)
If the component cannot be seen or is not in the drawing, set "located": false.

Return strict JSON:
{
  "regions": [
    {
      "name": "end effector (gripper)" | "controller cabinet" | "base frame" | "wrist assembly",
      "located": true | false,
      "x": float,
      "y": float,
      "width": float,
      "height": float
    }
  ]
}`;

  const res = await executeAiCall({
    agentIndex: 4,
    agentName: "GroundingTest",
    model: MODELS.VISION_PRIMARY,
    messages: [
      { role: "system", content: "You are an expert engineering computer vision assistant. Locate components in the engineering schematic with high accuracy. Return strict JSON." },
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: base64Img } }
        ]
      }
    ],
    maxTokens: 1024,
    temperature: 0.1,
    responseFormat: { type: "json_object" },
    requiredKeys: ["regions"]
  });

  console.log("Grounding result on Robot Arm (452x678):");
  console.log(JSON.stringify(res.data, null, 2));

  // Acceptance windows from user specification:
  // - end effector/gripper: x 80-100, y 33-48
  // - controller cabinet: x 65-98, y 62-95
  // - base frame: x 12-70, y 78-95
  // - wrist assembly: x 70-92, y 17-32
  const expectedWindows = {
    "end effector (gripper)": { xMin: 80, xMax: 100, yMin: 33, yMax: 48 },
    "controller cabinet": { xMin: 65, xMax: 98, yMin: 62, yMax: 95 },
    "base frame": { xMin: 12, xMax: 70, yMin: 78, yMax: 95 },
    "wrist assembly": { xMin: 70, xMax: 92, yMin: 17, yMax: 32 }
  };

  let passed = 0;
  for (const r of res.data.regions || []) {
    const key = Object.keys(expectedWindows).find(k => r.name.toLowerCase().includes(k) || k.includes(r.name.toLowerCase()));
    if (!key) continue;
    const win = expectedWindows[key];
    const cx = r.x + r.width * 0.5;
    const cy = r.y + r.height * 0.5;
    const inX = cx >= win.xMin && cx <= win.xMax;
    const inY = cy >= win.yMin && cy <= win.yMax;
    const isHit = inX && inY;
    if (isHit) passed++;
    console.log(`\nComponent "${r.name}":`);
    console.log(`  Center: (${cx.toFixed(1)}%, ${cy.toFixed(1)}%)`);
    console.log(`  Expected Window: x [${win.xMin}, ${win.xMax}], y [${win.yMin}, ${win.yMax}]`);
    console.log(`  Match: ${isHit ? "PASS" : "OUTSIDE WINDOW"}`);
  }

  console.log(`\nTotal Passed: ${passed} / 4 (Criterion: >= 3 of 4)`);
}

testRobotGrounding().catch(console.error);
