/**
 * Zero-dependency binary parser for PNG, JPEG (with EXIF rotation 1-8),
 * WEBP, GIF, and SVG dimensions.
 */
function parseImageDimensions(buffer, ext = "") {
  if (!buffer || buffer.length < 24) return { width: 1200, height: 800, orientation: "landscape" };

  let width = 0;
  let height = 0;
  let exifOrientation = 1;

  // 1. PNG
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) {
    try {
      width = buffer.readUInt32BE(16);
      height = buffer.readUInt32BE(20);
    } catch (_) {}
  }

  // 2. GIF
  else if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) {
    try {
      width = buffer.readUInt16LE(6);
      height = buffer.readUInt16LE(8);
    } catch (_) {}
  }

  // 3. WEBP
  else if (buffer.slice(0, 4).toString("ascii") === "RIFF" && buffer.slice(8, 12).toString("ascii") === "WEBP") {
    try {
      const type = buffer.slice(12, 16).toString("ascii");
      if (type === "VP8 ") {
        width = buffer.readUInt16LE(26) & 0x3fff;
        height = buffer.readUInt16LE(28) & 0x3fff;
      } else if (type === "VP8L") {
        const b1 = buffer[21], b2 = buffer[22], b3 = buffer[23], b4 = buffer[24];
        width = 1 + (((b2 & 0x3f) << 8) | b1);
        height = 1 + (((b4 & 0xf) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6));
      } else if (type === "VP8X") {
        width = 1 + buffer.readUIntLE(24, 3);
        height = 1 + buffer.readUIntLE(27, 3);
      }
    } catch (_) {}
  }

  // 4. JPEG with EXIF orientation detection
  else if (buffer[0] === 0xFF && buffer[1] === 0xD8) {
    let offset = 2;
    while (offset < buffer.length - 4) {
      if (buffer[offset] !== 0xFF) {
        offset++;
        continue;
      }
      const marker = buffer[offset + 1];

      // APP1 / EXIF marker
      if (marker === 0xE1) {
        try {
          if (buffer.slice(offset + 4, offset + 10).toString("ascii") === "Exif\0\0") {
            const tiff = offset + 10;
            const isLittle = buffer.slice(tiff, tiff + 2).toString("ascii") === "II";
            const read16 = (o) => (isLittle ? buffer.readUInt16LE(o) : buffer.readUInt16BE(o));
            const read32 = (o) => (isLittle ? buffer.readUInt32LE(o) : buffer.readUInt32BE(o));
            const firstIfd = read32(tiff + 4);
            const ifdStart = tiff + firstIfd;
            const numEntries = read16(ifdStart);
            for (let i = 0; i < numEntries; i++) {
              const entry = ifdStart + 2 + i * 12;
              const tag = read16(entry);
              if (tag === 0x0112) {
                // EXIF Orientation Tag
                exifOrientation = read16(entry + 8);
                break;
              }
            }
          }
        } catch (_) {}
      }

      // SOF0..SOF3 (Start of Frame)
      if (marker >= 0xC0 && marker <= 0xC3) {
        try {
          height = buffer.readUInt16BE(offset + 5);
          width = buffer.readUInt16BE(offset + 7);
          break;
        } catch (_) {}
      }

      const length = buffer.readUInt16BE(offset + 2);
      offset += length + 2;
    }

    // EXIF orientation 5, 6, 7, 8 require swapping width and height
    if (width > 0 && height > 0) {
      if (exifOrientation >= 5 && exifOrientation <= 8) {
        const tmp = width;
        width = height;
        height = tmp;
      }
    }
  }

  // 5. SVG
  else if (ext.toLowerCase() === ".svg" || buffer.slice(0, 100).toString("utf-8").includes("<svg")) {
    try {
      const text = buffer.toString("utf-8", 0, Math.min(buffer.length, 4096));
      const vb = text.match(/viewBox=["']\s*([\d\.-]+)\s+([\d\.-]+)\s+([\d\.-]+)\s+([\d\.-]+)\s*["']/i);
      if (vb) {
        width = parseFloat(vb[3]);
        height = parseFloat(vb[4]);
      } else {
        const wMatch = text.match(/width=["']([\d\.]+)p?x?["']/i);
        const hMatch = text.match(/height=["']([\d\.]+)p?x?["']/i);
        if (wMatch && hMatch) {
          width = parseFloat(wMatch[1]);
          height = parseFloat(hMatch[1]);
        }
      }
    } catch (_) {}
  }

  if (width <= 0 || height <= 0 || isNaN(width) || isNaN(height)) {
    width = 1200;
    height = 800;
  }

  return {
    width: Math.round(width),
    height: Math.round(height),
    aspectRatio: +(width / height).toFixed(4),
    orientation: width >= height ? "landscape" : "portrait",
    exifOrientation
  };
}

module.exports = { parseImageDimensions };
