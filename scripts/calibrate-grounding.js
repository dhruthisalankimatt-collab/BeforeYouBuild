const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { MODELS } = require("../server/utils/groqClient");
const { executeAiCall } = require("../server/utils/aiCall");

// Pure Node.js PNG encoder
function createPng(width, height, drawFn) {
  const crcTable = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      if (c & 1) c = 0xedb88320 ^ (c >>> 1);
      else c = c >>> 1;
    }
    crcTable[n] = c;
  }
  function crc32(buf) {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function makeChunk(type, data) {
    const typeBuf = Buffer.from(type);
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  }

  const header = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8;
  ihdrData[9] = 2; // RGB
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;
  const ihdrChunk = makeChunk("IHDR", ihdrData);

  const rowBytes = width * 3 + 1;
  const rawData = Buffer.alloc(rowBytes * height);
  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowBytes;
    rawData[rowOffset] = 0;
    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * 3;
      const rgb = drawFn(x, y);
      rawData[pixelOffset] = rgb[0];
      rawData[pixelOffset + 1] = rgb[1];
      rawData[pixelOffset + 2] = rgb[2];
    }
  }

  const compressed = zlib.deflateSync(rawData);
  const idatChunk = makeChunk("IDAT", compressed);
  const iendChunk = makeChunk("IEND", Buffer.alloc(0));

  return Buffer.concat([header, ihdrChunk, idatChunk, iendChunk]);
}

// Draw red square, blue circle, green triangle on white background
function generateCalibrationImage(width, height) {
  // Red square
  const sq = {
    x1: Math.round(width * 0.12),
    y1: Math.round(height * 0.12),
    x2: Math.round(width * 0.32),
    y2: Math.round(height * 0.28)
  };

  // Blue circle
  const circ = {
    cx: Math.round(width * 0.65),
    cy: Math.round(height * 0.45),
    r: Math.round(Math.min(width, height) * 0.12)
  };
  const circBox = {
    x1: circ.cx - circ.r,
    y1: circ.cy - circ.r,
    x2: circ.cx + circ.r,
    y2: circ.cy + circ.r
  };

  // Green triangle (pointing up)
  const tri = {
    x1: Math.round(width * 0.25),
    x2: Math.round(width * 0.65),
    y1: Math.round(height * 0.70),
    y2: Math.round(height * 0.90)
  };

  const buf = createPng(width, height, (x, y) => {
    // Red square
    if (x >= sq.x1 && x <= sq.x2 && y >= sq.y1 && y <= sq.y2) {
      return [235, 45, 45];
    }
    // Blue circle
    const dx = x - circ.cx;
    const dy = y - circ.cy;
    if (dx * dx + dy * dy <= circ.r * circ.r) {
      return [35, 100, 240];
    }
    // Green triangle
    if (y >= tri.y1 && y <= tri.y2) {
      const progress = (y - tri.y1) / (tri.y2 - tri.y1);
      const halfW = (tri.x2 - tri.x1) * 0.5 * progress;
      const midX = (tri.x1 + tri.x2) * 0.5;
      if (x >= midX - halfW && x <= midX + halfW) {
        return [35, 190, 70];
      }
    }
    // White background
    return [255, 255, 255];
  });

  const knownBoxes = {
    "red square": {
      pixels: sq,
      percent: {
        x: (sq.x1 / width) * 100,
        y: (sq.y1 / height) * 100,
        w: ((sq.x2 - sq.x1) / width) * 100,
        h: ((sq.y2 - sq.y1) / height) * 100,
        x1: (sq.x1 / width) * 100,
        y1: (sq.y1 / height) * 100,
        x2: (sq.x2 / width) * 100,
        y2: (sq.y2 / height) * 100
      }
    },
    "blue circle": {
      pixels: circBox,
      percent: {
        x: (circBox.x1 / width) * 100,
        y: (circBox.y1 / height) * 100,
        w: ((circBox.x2 - circBox.x1) / width) * 100,
        h: ((circBox.y2 - circBox.y1) / height) * 100,
        x1: (circBox.x1 / width) * 100,
        y1: (circBox.y1 / height) * 100,
        x2: (circBox.x2 / width) * 100,
        y2: (circBox.y2 / height) * 100
      }
    },
    "green triangle": {
      pixels: tri,
      percent: {
        x: (tri.x1 / width) * 100,
        y: (tri.y1 / height) * 100,
        w: ((tri.x2 - tri.x1) / width) * 100,
        h: ((tri.y2 - tri.y1) / height) * 100,
        x1: (tri.x1 / width) * 100,
        y1: (tri.y1 / height) * 100,
        x2: (tri.x2 / width) * 100,
        y2: (tri.y2 / height) * 100
      }
    }
  };

  return { buffer: buf, width, height, knownBoxes };
}

// Compute IoU between two bounding boxes in [x1, y1, x2, y2]
function computeIoU(b1, b2) {
  const ix1 = Math.max(b1.x1, b2.x1);
  const iy1 = Math.max(b1.y1, b2.y1);
  const ix2 = Math.min(b1.x2, b2.x2);
  const iy2 = Math.min(b1.y2, b2.y2);

  const iw = Math.max(0, ix2 - ix1);
  const ih = Math.max(0, iy2 - iy1);
  const interArea = iw * ih;

  const a1 = Math.max(0, b1.x2 - b1.x1) * Math.max(0, b1.y2 - b1.y1);
  const a2 = Math.max(0, b2.x2 - b2.x1) * Math.max(0, b2.y2 - b2.y1);
  const unionArea = a1 + a2 - interArea;

  if (unionArea <= 0) return 0;
  return interArea / unionArea;
}

async function calibrate() {
  console.log("=================================================");
  console.log("BeforeYouBuild AI — Vision Grounding Calibration");
  console.log("=================================================");

  const testCases = [
    { name: "Portrait (400x800, AR 0.5)", width: 400, height: 800 },
    { name: "Landscape (800x400, AR 2.0)", width: 800, height: 400 },
    { name: "Square (500x500, AR 1.0)", width: 500, height: 500 }
  ];

  for (const tc of testCases) {
    console.log(`\nEvaluating ${tc.name}...`);
    const calib = generateCalibrationImage(tc.width, tc.height);
    const base64Img = `data:image/png;base64,${calib.buffer.toString("base64")}`;

    const prompt = `Locate the 3 shapes in this image:
1. "red square"
2. "blue circle"
3. "green triangle"

Return a JSON object with a "shapes" array. For each shape provide:
{
  "name": "red square" | "blue circle" | "green triangle",
  "box": [ymin, xmin, ymax, xmax] OR { "x_min": ..., "y_min": ..., "x_max": ..., "y_max": ... } OR { "x": ..., "y": ..., "width": ..., "height": ... }
}`;

    try {
      const res = await executeAiCall({
        agentIndex: 4,
        agentName: "Grounding Calibration",
        model: MODELS.VISION_PRIMARY,
        messages: [
          { role: "system", content: "You are a visual grounding specialist. Return bounding box coordinates for requested objects in strict JSON format." },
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

      console.log("Raw Vision Response for " + tc.name + ":");
      console.log(JSON.stringify(res.data, null, 2));

      // Test multiple interpretation modes
      // Mode 1: 0-1000 normalized [ymin, xmin, ymax, xmax]
      // Mode 2: 0-1000 normalized [xmin, ymin, xmax, ymax]
      // Mode 3: 0-100 percentages
      // Mode 4: 0-1 floats
      // Mode 5: Pixels
      const shapes = res.data.shapes || [];
      for (const s of shapes) {
        const name = (s.name || "").toLowerCase();
        const known = calib.knownBoxes[name];
        if (!known) continue;
        console.log(`\n  Target: "${name}"`);
        console.log(`    Known percent box: [x1: ${known.percent.x1.toFixed(1)}%, y1: ${known.percent.y1.toFixed(1)}%, x2: ${known.percent.x2.toFixed(1)}%, y2: ${known.percent.y2.toFixed(1)}%]`);
        console.log(`    Model returned:`, s.box || s);
      }
    } catch (err) {
      console.error(`✕ Calibration failed for ${tc.name}:`, err.message);
    }
  }
}

if (require.main === module) {
  calibrate();
}

module.exports = { generateCalibrationImage, computeIoU, createPng };
