const { Groq } = require("groq-sdk");
require("dotenv").config();

// Active Groq Models with Environment Overrides
const MODELS = {
  get VISION_PRIMARY() {
    return process.env.GROQ_VISION_MODEL || "qwen/qwen3.8-27b";
  },
  get VISION_FALLBACK() {
    return process.env.GROQ_VISION_FALLBACK_MODEL || process.env.GROQ_VISION_MODEL || "qwen/qwen3.8-27b";
  },
  get REASONING_PRIMARY() {
    return process.env.GROQ_REASONING_MODEL || "openai/gpt-oss-120b";
  },
  get REASONING_FAST() {
    return process.env.GROQ_REASONING_FAST_MODEL || "openai/gpt-oss-20b";
  },
  get DEEP_REASONING() {
    return process.env.GROQ_REASONING_MODEL || "openai/gpt-oss-120b";
  }
};

let cachedModelStatus = {
  checked: false,
  timestamp: null,
  available: [],
  warnings: [],
  visionModelFound: true,
  reasoningModelFound: true
};

/**
 * Checks model availability against Groq API and logs warnings if configured models are missing.
 */
async function checkModelAvailability(customApiKey = null) {
  const apiKey = customApiKey || process.env.GROQ_API_KEY || (process.env.GROQ_API_KEYS ? process.env.GROQ_API_KEYS.split(/[\r\n,]+/)[0].trim() : null);
  if (!apiKey || process.env.MOCK_AI === "1") {
    cachedModelStatus = {
      checked: true,
      timestamp: new Date().toISOString(),
      available: ["mock-model"],
      warnings: [],
      visionModelFound: true,
      reasoningModelFound: true,
      mock: true
    };
    return cachedModelStatus;
  }

  try {
    const client = new Groq({ apiKey });
    const res = await client.models.list();
    const availableIds = (res.data || []).map(m => m.id);
    const warnings = [];

    const visionModel = MODELS.VISION_PRIMARY;
    const reasoningModel = MODELS.REASONING_PRIMARY;
    const fastModel = MODELS.REASONING_FAST;

    const visionFound = availableIds.includes(visionModel);
    const reasoningFound = availableIds.includes(reasoningModel);
    const fastFound = availableIds.includes(fastModel);

    if (!visionFound) {
      warnings.push(`Configured vision model "${visionModel}" was not found in available Groq models.`);
      console.warn(`[Groq Warning] Configured vision model "${visionModel}" is not available on this account.`);
    }

    if (!reasoningFound) {
      warnings.push(`Configured reasoning model "${reasoningModel}" was not found in available Groq models.`);
      console.warn(`[Groq Warning] Configured reasoning model "${reasoningModel}" is not available on this account.`);
    }

    if (!fastFound) {
      warnings.push(`Configured fast reasoning model "${fastModel}" was not found in available Groq models.`);
    }

    cachedModelStatus = {
      checked: true,
      timestamp: new Date().toISOString(),
      available: availableIds,
      warnings,
      visionModelFound: visionFound,
      reasoningModelFound: reasoningFound,
      fastModelFound: fastFound,
      configured: {
        vision: visionModel,
        reasoning: reasoningModel,
        reasoningFast: fastModel
      }
    };

    return cachedModelStatus;
  } catch (err) {
    console.warn("[Groq Warning] Failed to query available models:", err.message);
    cachedModelStatus = {
      checked: false,
      timestamp: new Date().toISOString(),
      available: [],
      warnings: [`Unable to query Groq model list: ${err.message}`],
      visionModelFound: true,
      reasoningModelFound: true
    };
    return cachedModelStatus;
  }
}

/**
 * Returns count and items in the key pool without exposing keys
 */
function getKeyPoolCount() {
  const envPool = process.env.GROQ_API_KEYS;
  if (!envPool || !envPool.trim()) return 0;
  return envPool.split(/[\r\n,]+/).map(k => k.trim()).filter(Boolean).length;
}

/**
 * Mask key to first 4 chars + '...' + last 4 chars (safe logging)
 */
function maskKey(key) {
  if (!key || typeof key !== "string") return "None";
  const trimmed = key.trim();
  if (trimmed.length < 8) return trimmed.slice(0, 4) + "...";
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

/**
 * Legacy compatibility: get a Groq client for agentIndex
 */
function getGroqClientForAgent(agentIndex = 1, customKeys = {}) {
  // 1. UI custom key
  if (customKeys && customKeys[`agent_${agentIndex}`] && customKeys[`agent_${agentIndex}`].trim()) {
    const k = customKeys[`agent_${agentIndex}`].trim();
    return {
      client: new Groq({ apiKey: k }),
      keyPrefix: maskKey(k),
      keySource: `Custom Key for Agent ${agentIndex}`
    };
  }

  // 2. UI Key pool
  if (customKeys && Array.isArray(customKeys.pool) && customKeys.pool.length > 0) {
    const poolKey = customKeys.pool[(agentIndex - 1) % customKeys.pool.length].trim();
    if (poolKey) {
      return {
        client: new Groq({ apiKey: poolKey }),
        keyPrefix: maskKey(poolKey),
        keySource: `Custom Key Pool #${((agentIndex - 1) % customKeys.pool.length) + 1}`
      };
    }
  }

  // 3. Env dedicated key
  const envAgentKey = process.env[`GROQ_API_KEY_AGENT_${agentIndex}`];
  if (envAgentKey && envAgentKey.trim()) {
    const k = envAgentKey.trim();
    return {
      client: new Groq({ apiKey: k }),
      keyPrefix: maskKey(k),
      keySource: `GROQ_API_KEY_AGENT_${agentIndex}`
    };
  }

  // 4. Env key pool
  const envPool = process.env.GROQ_API_KEYS;
  if (envPool && envPool.trim()) {
    const keys = envPool.split(/[\r\n,]+/).map(k => k.trim()).filter(Boolean);
    if (keys.length > 0) {
      const selectedKey = keys[(agentIndex - 1) % keys.length];
      return {
        client: new Groq({ apiKey: selectedKey }),
        keyPrefix: maskKey(selectedKey),
        keySource: `Key Pool #${((agentIndex - 1) % keys.length) + 1}`
      };
    }
  }

  // 5. Default key
  const defaultKey = (customKeys && customKeys.default) || process.env.GROQ_API_KEY;
  if (defaultKey && defaultKey.trim()) {
    const k = defaultKey.trim();
    return {
      client: new Groq({ apiKey: k }),
      keyPrefix: maskKey(k),
      keySource: "Default GROQ_API_KEY"
    };
  }

  return {
    client: null,
    keyPrefix: "None",
    keySource: "Missing"
  };
}

/**
 * Safely parse JSON returned by LLM with multi-stage sanitization
 */
function cleanAndParseJSON(rawText) {
  if (!rawText) return null;
  let text = String(rawText).trim();

  // Strip Markdown code fencing (```json ... ```)
  if (text.startsWith("```")) {
    text = text.replace(/^```[a-zA-Z]*\n?/, "").replace(/```$/, "").trim();
  }

  // Locate the outermost curly braces { ... }
  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    text = text.substring(firstBrace, lastBrace + 1);
  }

  try {
    return JSON.parse(text);
  } catch (err) {
    try {
      // Clean trailing commas and non-printable control characters
      const sanitized = text
        .replace(/,\s*([\]}])/g, "$1")
        .replace(/[\u0000-\u001F\u007F-\u009F]/g, " ");
      return JSON.parse(sanitized);
    } catch (e2) {
      return { raw: rawText, parseError: err.message };
    }
  }
}

module.exports = {
  MODELS,
  getGroqClientForAgent,
  cleanAndParseJSON,
  maskKey,
  getKeyPoolCount,
  checkModelAvailability,
  getCachedModelStatus: () => cachedModelStatus
};