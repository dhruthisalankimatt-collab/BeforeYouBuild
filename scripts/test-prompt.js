const { generateCalibrationImage, computeIoU } = require("./calibrate-grounding");
const { MODELS } = require("../server/utils/groqClient");
const { executeAiCall } = require("../server/utils/aiCall");

async function main() {
  const calib = generateCalibrationImage(452, 678);
  const base64Img = "data:image/png;base64," + calib.buffer.toString("base64");

  const prompt = `This image has width = 452 pixels and height = 678 pixels.
Locate the 3 shapes:
1. "red square"
2. "blue circle"
3. "green triangle"

For each shape, identify its bounding box coordinates as percentages (0 to 100) of the full image:
- x: horizontal position of left edge (0 = left border, 100 = right border)
- y: vertical position of top edge (0 = top border, 100 = bottom border)
- width: horizontal width of the box (0 to 100)
- height: vertical height of the box (0 to 100)

Return strict JSON:
{
  "shapes": [
    {
      "name": "red square" | "blue circle" | "green triangle",
      "x": number (0-100),
      "y": number (0-100),
      "width": number (0-100),
      "height": number (0-100)
    }
  ]
}`;

  const res = await executeAiCall({
    agentIndex: 4,
    agentName: "PromptTest",
    model: MODELS.VISION_PRIMARY,
    messages: [
      { role: "system", content: "You are an expert computer vision model that localizes objects and outputs percentage coordinates (0-100)." },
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
    requiredKeys: ["shapes"]
  });

  console.log("Raw output:", JSON.stringify(res.data, null, 2));

  for (const s of res.data.shapes || []) {
    const known = calib.knownBoxes[s.name.toLowerCase()];
    if (!known) continue;
    const boxPercent = {
      x1: s.x,
      y1: s.y,
      x2: s.x + s.width,
      y2: s.y + s.height
    };
    const iou = computeIoU(boxPercent, known.percent);
    console.log(`Shape "${s.name}": IoU = ${iou.toFixed(3)} | Box%: [x1: ${boxPercent.x1.toFixed(1)}, y1: ${boxPercent.y1.toFixed(1)}, x2: ${boxPercent.x2.toFixed(1)}, y2: ${boxPercent.y2.toFixed(1)}] vs Known%: [${known.percent.x1.toFixed(1)}, ${known.percent.y1.toFixed(1)}, ${known.percent.x2.toFixed(1)}, ${known.percent.y2.toFixed(1)}]`);
  }
}

main().catch(console.error);
