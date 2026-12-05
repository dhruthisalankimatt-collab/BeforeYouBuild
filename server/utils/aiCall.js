const { Groq } = require("groq-sdk");
const fs = require("fs");
const path = require("path");
const { cleanAndParseJSON, maskKey, MODELS } = require("./groqClient");

/**
 * Extracts and deduplicates candidate Groq API keys in priority order for a specific agent index (1 to 6).
 */
function getKeyCandidatesForAgent(agentIndex = 1, customKeys = {}) {
  const candidates = [];
  const seenKeys = new Set();

  function addCandidate(rawKey, source) {
    if (!rawKey) return;
    const key = String(rawKey).trim();
    if (!key || seenKeys.has(key)) return;
    seenKeys.add(key);
    candidates.push({
      key,
      masked: maskKey(key),
      source
    });
  }

  // 1. Explicit UI custom key for this agent
  if (customKeys && customKeys[`agent_${agentIndex}`]) {
    addCandidate(customKeys[`agent_${agentIndex}`], `Custom Key for Agent ${agentIndex}`);
  }

  // 2. Dedicated environment key for this agent
  const envAgentKey = process.env[`GROQ_API_KEY_AGENT_${agentIndex}`];
  if (envAgentKey) {
    addCandidate(envAgentKey, `GROQ_API_KEY_AGENT_${agentIndex}`);
  }

  // 3. UI Key Pool (round-robin starting at this agent's index)
  if (customKeys && Array.isArray(customKeys.pool) && customKeys.pool.length > 0) {
    const pool = customKeys.pool;
    const startIndex = (agentIndex - 1) % pool.length;
    for (let i = 0; i < pool.length; i++) {
      const idx = (startIndex + i) % pool.length;
      addCandidate(pool[idx], `Custom Key Pool #${idx + 1}`);
    }
  }

  // 4. Environment Key Pool: GROQ_API_KEYS (comma or newline separated)
  const envPool = process.env.GROQ_API_KEYS;
  if (envPool && envPool.trim()) {
    const pool = envPool.split(/[\r\n,]+/).map(k => k.trim()).filter(Boolean);
    if (pool.length > 0) {
      const startIndex = (agentIndex - 1) % pool.length;
      for (let i = 0; i < pool.length; i++) {
        const idx = (startIndex + i) % pool.length;
        addCandidate(pool[idx], `Env Key Pool #${idx + 1}`);
      }
    }
  }

  // 5. UI Default Key
  if (customKeys && customKeys.default) {
    addCandidate(customKeys.default, "Custom Default Key");
  }

  // 6. Environment Default Key
  if (process.env.GROQ_API_KEY) {
    addCandidate(process.env.GROQ_API_KEY, "Default GROQ_API_KEY");
  }

  return candidates;
}

/**
 * Extracts retry-after delay in milliseconds from an error object or headers, capped at maxCapMs.
 */
function getRetryAfterMs(err, maxCapMs = 20000) {
  let delayMs = 1500;
  try {
    if (err && err.headers) {
      const retryHeader = err.headers["retry-after"] || (typeof err.headers.get === "function" ? err.headers.get("retry-after") : null);
      if (retryHeader) {
        const parsed = parseFloat(retryHeader);
        if (!isNaN(parsed) && parsed > 0) {
          delayMs = parsed > 1000 ? parsed : parsed * 1000;
        }
      }
    }
    // Also check for "Please try again in X.Xs" or similar in error message
    if (err && err.message) {
      const match = err.message.match(/try again in ([0-9.]+)\s*s/i);
      if (match && match[1]) {
        const sec = parseFloat(match[1]);
        if (!isNaN(sec) && sec > 0) {
          delayMs = sec * 1000;
        }
      }
    }
  } catch (_) {}
  return Math.min(Math.max(500, delayMs), maxCapMs);
}

/**
 * Sleep helper using Promise
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Validates parsed JSON against required top-level keys
 */
function validateSchemaKeys(data, requiredKeys = []) {
  if (!data || typeof data !== "object" || data.parseError) {
    return { valid: false, missing: requiredKeys, reason: data?.parseError || "Not a valid JSON object" };
  }
  const missing = [];
  for (const k of requiredKeys) {
    if (data[k] === undefined || data[k] === null) {
      missing.push(k);
    }
  }
  return {
    valid: missing.length === 0,
    missing,
    reason: missing.length ? `Missing required top-level keys: ${missing.join(", ")}` : null
  };
}

/**
 * Executes a robust AI completion call with:
 * - Dynamic key failover across candidate keys
 * - Backoff and retry on 429/5xx/timeout/auth errors
 * - JSON syntax & schema key validation with corrective retries
 * - Mock mode support when MOCK_AI=1
 * - Support for client injection for testing
 */
async function executeAiCall({
  agentIndex = 1,
  agentName = "Agent",
  model,
  messages,
  maxTokens = 4096,
  temperature = 0.2,
  responseFormat = { type: "json_object" },
  reasoningEffort = null,
  requiredKeys = [],
  customKeys = {},
  onProgress = null,
  timeoutMs = 90000,
  clientFactory = null,
  mockFixture = null
}) {
  // Check MOCK_AI mode (unless clientFactory is explicitly provided for custom test mocking)
  if (process.env.MOCK_AI === "1" && !clientFactory) {
    if (onProgress) {
      onProgress({
        step: agentIndex,
        agentName,
        status: "mock",
        details: { message: `Using deterministic mock data for ${agentName} (MOCK_AI=1)` }
      });
    }

    let fixtureData = mockFixture;
    if (!fixtureData) {
      const fixturePath = path.join(__dirname, "../fixtures/mockPipelineResult.json");
      if (fs.existsSync(fixturePath)) {
        try {
          const allFixtures = JSON.parse(fs.readFileSync(fixturePath, "utf-8"));
          const agentKeyMap = {
            1: "vision",
            2: "scenarios",
            3: "structural",
            4: "highlight",
            5: "optimization",
            6: "report"
          };
          fixtureData = allFixtures.agents?.[agentKeyMap[agentIndex]];
        } catch (_) {}
      }
    }

    if (!fixtureData) {
      throw new Error(`MOCK_AI=1 was set, but no fixture data found for ${agentName} (index ${agentIndex}).`);
    }

    return {
      success: true,
      keyUsed: "gsk_mock...",
      keySource: "Mock Fixture Engine",
      data: fixtureData,
      raw: JSON.stringify(fixtureData)
    };
  }

  // Collect candidate keys
  const candidates = getKeyCandidatesForAgent(agentIndex, customKeys);
  if (candidates.length === 0) {
    throw new Error(`No Groq API keys available for Agent ${agentIndex} (${agentName}). Please configure your key in .env or the Settings modal.`);
  }

  const defaultClientFactory = (apiKey) => new Groq({ apiKey, timeout: timeoutMs });
  const getClient = clientFactory || defaultClientFactory;

  let lastError = null;
  const targetModel = model || (agentIndex === 1 ? MODELS.VISION_PRIMARY : MODELS.REASONING_PRIMARY);

  // Outer loop: Try candidate keys
  for (let keyIdx = 0; keyIdx < candidates.length; keyIdx++) {
    const candidate = candidates[keyIdx];
    const client = getClient(candidate.key);

    // Inner loop: Try with current key, up to 2 schema-correction attempts if JSON is invalid
    const workingMessages = [...messages];
    const maxSchemaAttempts = 2;

    for (let schemaAttempt = 0; schemaAttempt <= maxSchemaAttempts; schemaAttempt++) {
      try {
        const createParams = {
          model: targetModel,
          messages: workingMessages,
          temperature,
          max_tokens: maxTokens
        };

        if (responseFormat) {
          createParams.response_format = responseFormat;
        }

        // Apply low reasoning effort or hidden reasoning format if model supports it
        if (reasoningEffort) {
          createParams.reasoning_effort = reasoningEffort;
        }

        const completion = await client.chat.completions.create(createParams);
        const rawContent = completion?.choices?.[0]?.message?.content || "";

        // Parse JSON
        const parsed = cleanAndParseJSON(rawContent);
        const validation = validateSchemaKeys(parsed, requiredKeys);

        if (validation.valid) {
          return {
            success: true,
            keyUsed: candidate.masked,
            keySource: candidate.source,
            data: parsed,
            raw: rawContent
          };
        }

        // JSON was malformed or missing required keys -> attempt corrective prompt
        console.warn(`[${agentName}] Invalid JSON or missing keys: ${validation.reason}. Attempting corrective prompt (${schemaAttempt + 1}/${maxSchemaAttempts})...`);
        if (onProgress) {
          onProgress({
            step: agentIndex,
            agentName,
            status: "retrying",
            details: {
              message: `Output format invalid (${validation.reason}). Requesting schema correction from model...`,
              keyUsed: candidate.masked,
              keySource: candidate.source
            }
          });
        }

        // Add corrective message to conversation history for next attempt
        workingMessages.push({ role: "assistant", content: rawContent || "{}" });
        workingMessages.push({
          role: "user",
          content: `CRITICAL ERROR: Your previous response was invalid or missing required keys: [${validation.missing.join(", ")}]. ` +
            `You must return ONLY a single strictly valid JSON object matching the requested schema. ` +
            `Ensure all required top-level keys are present: ${requiredKeys.join(", ")}. Do not include any text, thoughts, or markdown formatting outside the JSON.`
        });

      } catch (err) {
        lastError = err;
        const status = err.status || err.statusCode || (err.response && err.response.status);
        const isRateLimit = status === 429 || (err.message && err.message.includes("429"));
        const isAuthError = status === 401 || status === 403 || (err.message && (err.message.includes("401") || err.message.includes("403")));
        const isServerError = status >= 500 && status < 600;
        const isTimeout = err.name === "AbortError" || (err.message && err.message.toLowerCase().includes("timeout"));

        console.warn(`[${agentName}] Attempt with key ${candidate.masked} (${candidate.source}) failed: ${err.message}`);

        if (keyIdx < candidates.length - 1) {
          const nextCandidate = candidates[keyIdx + 1];
          const delayMs = isRateLimit ? getRetryAfterMs(err, 20000) : 1000;

          if (onProgress) {
            const reason = isRateLimit ? "Rate limited (429)" : isAuthError ? "Auth failure" : isTimeout ? "Timeout" : "Server error";
            onProgress({
              step: agentIndex,
              agentName,
              status: "retrying",
              details: {
                message: `${reason} with key ${candidate.masked}. Switching to ${nextCandidate.masked} (${nextCandidate.source}) in ${(delayMs / 1000).toFixed(1)}s...`,
                keyUsed: nextCandidate.masked,
                keySource: nextCandidate.source
              }
            });
          }

          await sleep(delayMs);
          // Break out of inner schema loop and proceed to next key candidate
          break;
        } else {
          // Last key candidate failed
          throw new Error(`${agentName} failed on all available API keys. Last error: ${err.message}`);
        }
      }
    }
  }

  throw new Error(`${agentName} failed to produce valid output after key failover. Last error: ${lastError ? lastError.message : "Schema validation failed"}`);
}

module.exports = {
  executeAiCall,
  getKeyCandidatesForAgent,
  validateSchemaKeys,
  getRetryAfterMs
};