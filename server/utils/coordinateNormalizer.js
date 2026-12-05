/**
 * Coordinate Normalizer and Validator for Visual Failure Grounding.
 * Converts model coordinates (0-1, 0-1000, pixel, or percentage)
 * to clamped 0-100 percentage bounding boxes with aspect ratio awareness.
 */

const GROUNDING_COORD_MODE = process.env.GROUNDING_COORD_MODE || "auto";

/**
 * Normalizes any bounding box structure into percentage { x, y, width, height } (0 to 100).
 *
 * @param {Object|Array} rawBox Raw box from model
 * @param {Object} imageDims { width, height } of the target image
 * @returns {Object} { x, y, width, height, x1, y1, x2, y2 } in 0-100 percentage
 */
function normalizeCoordinates(rawBox, imageDims = { width: 1200, height: 800 }) {
  if (!rawBox) return null;

  const W = Math.max(1, imageDims.width || 1200);
  const H = Math.max(1, imageDims.height || 800);

  let x1 = 0, y1 = 0, x2 = 0, y2 = 0;

  // 1. Array format: [ymin, xmin, ymax, xmax] or [xmin, ymin, xmax, ymax]
  if (Array.isArray(rawBox)) {
    if (rawBox.length < 4) return null;
    // Standard Qwen-VL / Detection format is [ymin, xmin, ymax, xmax]
    // If rawBox[0] is ymin and rawBox[1] is xmin
    y1 = Number(rawBox[0]) || 0;
    x1 = Number(rawBox[1]) || 0;
    y2 = Number(rawBox[2]) || 0;
    x2 = Number(rawBox[3]) || 0;
  }
  // 2. Object with x_min / y_min / x_max / y_max
  else if (rawBox.x_min !== undefined || rawBox.xmin !== undefined) {
    x1 = Number(rawBox.x_min !== undefined ? rawBox.x_min : rawBox.xmin) || 0;
    y1 = Number(rawBox.y_min !== undefined ? rawBox.y_min : rawBox.ymin) || 0;
    x2 = Number(rawBox.x_max !== undefined ? rawBox.x_max : rawBox.xmax) || 0;
    y2 = Number(rawBox.y_max !== undefined ? rawBox.y_max : rawBox.ymax) || 0;
  }
  // 3. Object with x / y / width / height
  else if (rawBox.x !== undefined && rawBox.y !== undefined) {
    x1 = Number(rawBox.x) || 0;
    y1 = Number(rawBox.y) || 0;
    const w = Number(rawBox.width !== undefined ? rawBox.width : rawBox.w) || 0;
    const h = Number(rawBox.height !== undefined ? rawBox.height : rawBox.h) || 0;
    x2 = x1 + w;
    y2 = y1 + h;
  }
  // 4. Object with box_2d
  else if (rawBox.box_2d && Array.isArray(rawBox.box_2d)) {
    return normalizeCoordinates(rawBox.box_2d, imageDims);
  } else {
    return null;
  }

  // Detect scale
  const maxVal = Math.max(x1, y1, x2, y2);

  // Case A: Normalized floats in [0, 1.05]
  if (maxVal <= 1.05) {
    x1 *= 100;
    y1 *= 100;
    x2 *= 100;
    y2 *= 100;
  }
  // Case B: Normalized in [0, 1000]
  else if (maxVal > 105 && maxVal <= 1005) {
    x1 /= 10;
    y1 /= 10;
    x2 /= 10;
    y2 /= 10;
  }
  // Case C: Absolute pixel values (> 1000 or exceeding image width/height)
  else if (maxVal > 100 && (maxVal <= Math.max(W, H) * 1.05 || maxVal > 1005)) {
    x1 = (x1 / W) * 100;
    y1 = (y1 / H) * 100;
    x2 = (x2 / W) * 100;
    y2 = (y2 / H) * 100;
  }

  // Vision model aspect ratio compensation:
  // Qwen-VL models normalize against square max(W, H) grid.
  // In portrait (W < H), horizontal coordinates returned within the image column are compressed by W/H.
  if (GROUNDING_COORD_MODE === "auto" || GROUNDING_COORD_MODE === "square_normalized") {
    if (W < H) {
      const maxSquareRatio = (W / H) * 100;
      // If horizontal coordinates fall within the square image column (with noise margin)
      if (x1 <= maxSquareRatio * 1.05 && x2 <= Math.min(100, maxSquareRatio * 1.25)) {
        const scaleX = H / W;
        x1 *= scaleX;
        x2 *= scaleX;
      }
    }
  }

  // Ensure x1 < x2 and y1 < y2
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  const width = Math.max(0, +(maxX - minX).toFixed(2));
  const height = Math.max(0, +(maxY - minY).toFixed(2));
  const x = +(minX).toFixed(2);
  const y = +(minY).toFixed(2);

  return {
    x,
    y,
    width,
    height,
    x1: x,
    y1: y,
    x2: +(x + width).toFixed(2),
    y2: +(y + height).toFixed(2)
  };
}

/**
 * Validates whether a normalized bounding box is plausible for a failure zone:
 * 1. x2 > x1 and y2 > y1
 * 2. Contained within image bounds (with slight tolerance)
 * 3. Area between 0.3% and 40.0% of the image (rejects tiny noise or full-image boxes)
 *
 * @param {Object} box { x, y, width, height }
 * @returns {Object} { valid: boolean, reason?: string }
 */
function validateBoundingBox(box) {
  if (!box || typeof box !== "object") {
    return { valid: false, reason: "Box is null or not an object" };
  }

  const { x, y, width, height } = box;

  if (isNaN(x) || isNaN(y) || isNaN(width) || isNaN(height)) {
    return { valid: false, reason: "NaN coordinates" };
  }

  if (width <= 0 || height <= 0) {
    return { valid: false, reason: `Invalid dimensions: width=${width}, height=${height}` };
  }

  // Out of bounds check: origin must be on the canvas with tolerance, and extent not wildly exceeding image
  if (x < -5 || y < -5 || x > 98 || y > 98) {
    return { valid: false, reason: `Box origin out of image bounds: [x: ${x}, y: ${y}]` };
  }

  if ((x + width) < 2 || (y + height) < 2 || (x + width) > 115 || (y + height) > 115) {
    return { valid: false, reason: `Box bounds out of image range: [x: ${x}, y: ${y}, w: ${width}, h: ${height}]` };
  }

  // Area check: area as percentage of image
  const areaPercent = (width * height) / 100;

  if (areaPercent < 0.3) {
    return { valid: false, reason: `Box area too tiny (${areaPercent.toFixed(2)}% < 0.3% threshold)` };
  }

  if (areaPercent > 40.0) {
    return { valid: false, reason: `Box area too large (${areaPercent.toFixed(2)}% > 40.0% threshold)` };
  }

  return { valid: true };
}

/**
 * Clamps bounding box strictly within [0, 100] percentage bounds.
 */
function clampBoundingBox(box) {
  if (!box) return { x: 10, y: 10, width: 20, height: 20, w: 20, h: 20 };

  let x = Math.max(0, Math.min(98, Number(box.x) || 0));
  let y = Math.max(0, Math.min(98, Number(box.y) || 0));
  let width = Math.max(2, Math.min(100 - x, Number(box.width !== undefined ? box.width : box.w) || 15));
  let height = Math.max(2, Math.min(100 - y, Number(box.height !== undefined ? box.height : box.h) || 15));

  // Round to 2 decimal places
  x = +x.toFixed(2);
  y = +y.toFixed(2);
  width = +width.toFixed(2);
  height = +height.toFixed(2);

  return {
    x,
    y,
    width,
    height,
    w: width,
    h: height
  };
}

module.exports = {
  normalizeCoordinates,
  validateBoundingBox,
  clampBoundingBox,
  GROUNDING_COORD_MODE
};
