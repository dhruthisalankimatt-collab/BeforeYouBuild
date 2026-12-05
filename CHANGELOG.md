# Changelog — BeforeYouBuild AI

All notable changes, architectural improvements, and bug fixes in this release of BeforeYouBuild AI are documented below.

---

## [2.1.1] - Restored Numbered Pins and Box Rendering
- **Lifting `DrawingViewer` Scope:** Resolved uncaught `ReferenceError: DrawingViewer is not defined` by elevating `DrawingViewer` to the outer client scope and attaching it to `window.DrawingViewer`, ensuring full accessibility across progressive SSE updates, view toggles, image load callbacks, and lightbox synchronization.
- **Robust Pin Centering & Matching:** Restored 28px constant-pixel circular badges with bold white `#N` numbers matching sidebar cards across all views (Annotated Overlay, Damage Simulation, Optimized Design, Before/After, Lightbox, and printed reports).
- **Asynchronous Image Load Binding:** Bound re-sync and re-render triggers (`DrawingViewer.refreshBounds`) to image load events, eliminating zero-dimension race conditions when schematics load asynchronously.
- **Color Adjustment for Printing:** Added `@media print` exact color adjustment preserving severity borders and badge fills in exported/printed reports.

---

## [2.1.0] - Universal Failure-Point Alignment & Vision Grounding Engine

### Root Causes Confirmed & Resolved
1. **Display Frame Geometry (Cause 1):**
   - Eliminated container-level letterbox offset where `.viewport-canvas-wrapper` previously spanned 100% width while portrait drawings were centered with black bars.
   - Built a unified `DrawingViewer` component with CSS shrink-wrapping (`display: inline-block; max-height: 540px; margin: 0 auto; position: relative`) and `syncFrameDimensions` listening to `ResizeObserver` and image `onload`.
   - The overlay layer is pinned strictly to the rendered picture rectangle (`inset: 0`), ensuring zero empty space inside the wrapper and guaranteeing pins can never land in letterbox black bars.
2. **Visual AI Grounding (Cause 2):**
   - Upgraded Agent 4 (`highlightAgent.js`) to ground Agent 3's failure regions against the real image using the Vision AI model (`qwen/qwen3.8-27b`) through `executeAiCall` with key slot 4 and automatic failover.
   - Built zero-dependency binary header parser (`server/utils/imageDimensions.js`) for PNG, JPEG (with EXIF 1-8 rotation awareness), WEBP, GIF, and SVG.
   - Built `server/utils/coordinateNormalizer.js` with square-grid aspect ratio compensation ($H/W$ scaling on portrait), geometric validation (`validateBoundingBox`), and picture clamping (`clampBoundingBox`).
   - Pin badges maintain constant 28px diameter; adjacent pins whose centers are within one diameter are dynamically nudged with dashed leader lines connecting back to the failure zone center.
   - Subterranean foundations, internal flaws, and parts omitted from 2D views are marked with an honest `"Not visible in drawing"` badge in the sidebar without placing misleading markers on the drawing.
   - In `MOCK_AI=1` mode, deterministic grounded boxes match calibrated component windows for testing without network or keys.

---

## [2.0.0] - Upgraded Production Release

### Phase 1: Reliable Multi-Agent AI Pipeline
- **Created `server/utils/aiCall.js`:**
  - Unified AI execution helper supporting dynamic key failover across candidate keys: Agent custom key > Dedicated env key (`GROQ_API_KEY_AGENT_n`) > Key pool (`GROQ_API_KEYS`) > Default key (`GROQ_API_KEY`).
  - Automatic error recovery for HTTP 429 (rate limits), 5xx server errors, 401/403 auth failures, and 90s timeouts.
  - Respects `retry-after` header (capped at 20s) with exponential backoff.
  - Transparent retry progress notifications (`status: "retrying"`) with masked keys.
  - Strict top-level schema validation (`validateSchemaKeys`) with up to 2 automated corrective prompt retries before failing.
  - Generous token allowances (`max_tokens: 4096`) preventing truncated JSON responses.
  - Low reasoning effort setting (`reasoning_effort: "low"`) for `openai/gpt-oss-120b` reasoning models so reasoning tokens do not consume output limits.
  - Offline deterministic test mock mode enabled via `MOCK_AI=1`.
- **Upgraded `server/utils/groqClient.js`:**
  - Active Groq models configured: `qwen/qwen3.8-27b` (Vision), `openai/gpt-oss-120b` (Reasoning Primary), `openai/gpt-oss-20b` (Fast Reasoning).
  - Environment variable overrides: `GROQ_VISION_MODEL`, `GROQ_REASONING_MODEL`, `GROQ_REASONING_FAST_MODEL`.
  - Added startup model availability check (`checkModelAvailability`) reporting live model health in `/api/status`.
  - Implemented multi-stage JSON parser with sanitization for trailing commas, code fences, and non-printable characters.
  - Secret key masking function strictly protecting API credentials (`gsk_...`).
  - Accurate key pool counting (`getKeyPoolCount`) without leaking secrets.
- **Created `server/utils/runStore.js`:**
  - Persistent run storage saving full assessments to `data/runs/<runId>.json`.
  - Added `saveRun`, `getRun`, `listRuns`, `updateRun`, and `generateRunId`.
  - Added `POST /api/runs/:id/resume` allowing incomplete or failed runs to resume from the exact failed step without repeating earlier steps.
- **Upgraded `server/orchestrator.js`:**
  - Added `runId` generation and return in `start` SSE event.
  - Real-time `partial` SSE events streamed as each agent completes, enabling progressive UI rendering.
  - Emits `agent-failed` SSE events with retry hooks on unexpected failure.
  - Passed full compacted findings (actual failure modes, design gaps, load cases, remediations) to Agent 6 rather than counts alone.
  - Integrated `systemType` across vision and scenario prompts.
  - Server-side image refresh triggered when Agent 5 remediations finish.
- **Upgraded Agents (`server/agents/*.js`):**
  - `visionAgent.js`: Added correct raster MIME detection (`image/png`, `image/jpeg`, `image/webp`, `image/gif`) and friendly error rejection for vector SVGs. Integrated `systemType`.
  - `scenarioAgent.js`: Formulates comprehensive loads with `reasoning_effort: "low"`.
  - `structuralAgent.js`: Validates 4 required top-level keys; provides normalized coordinates.
  - `optimizationAgent.js`: Generates actionable dimensional, reinforcement, and material fixes.
  - `reportAgent.js`: Conducts physical audit over compacted agent findings and outputs executive verdicts.

---

### Phase 2: Server-Side Image Generation
- **Created `server/utils/imageProvider.js`:**
  - Fully eliminated browser hot-linking to third-party pollinations.ai URLs and avoided rate-limit cards.
  - Programmatic zero-dependency SVG renderer (`renderDamageSvg`, `renderOptimizedSvg`) embedding the uploaded drawing as base layer data URI.
  - **Damage Simulation:** Renders translucent severity heat-glow ellipses, jagged crack paths, deflection vectors, numbered pin markers, HUD summary, and the required disclaimer: `"Illustrative simulation, not an engineering analysis"`.
  - **Optimized Design:** Renders dimmed original drawing, green reinforcement markers, crosshairs, and a remediation schedule legend panel with the required disclaimer: `"Schematic of proposed changes, not to scale"`.
  - Header signature and dimension parser extracting raster dimensions from PNG and JPEG files to prevent letterboxing.
  - Server-side generated images saved to `public/generated/<runId>_damage.svg` and `<runId>_optimized.svg`.
  - Added image regeneration endpoint: `POST /api/runs/:id/image`.
  - Background image generation runs asynchronously without blocking report generation.

---

### Phase 3: Frontend Fixes & Polish
- **Inspector Viewport Alignment (`public/css/style.css`, `public/js/app.js`):**
  - Replaced stretched `preserveAspectRatio="none"` overlay with a relative canvas wrapper preserving natural image aspect ratio.
  - Bounding boxes positioned via percentages; circular pin markers rendered with constant 28px dimensions regardless of diagram aspect ratio.
  - Interactive callout-to-pin hover & click synchronization with smooth scroll and pulsing indicators.
- **4-View Inspector & Before/After Comparison:**
  - 4 distinct inspector modes: Annotated Overlay, Original Drawing, Damage Simulation, and Optimized Design.
  - Added interactive Before / After split comparison slider (`#beforeAfterContainer`) between original drawing and optimized design.
  - Loading skeleton indicators during image generation.
  - Provider badge displaying rendering engine.
  - Download view button and Lightbox modal for high-resolution inspection.
- **Populated Missing Deep-Dive Fields:**
  - Tab 1: Added Assembly Hierarchy and Detected Blueprint Annotations tables.
  - Tab 2: Added Governing Design Criteria list.
  - Tab 3: Added Consequence if Unfilled on design gaps, and Durability & Life-Cycle recommendations.
  - Tab 4: Added Predicted Performance After Optimization metrics (Projected FoS, deflection reduction, fatigue life, compliance status).
  - Tab 5: Added Ranked Critical Risks table, Actionable Next Steps, and Independent Verification checklist.
- **Severity Filtering:**
  - Highlighted CRITICAL, HIGH, and MODERATE failure modes upfront.
  - Cleanly organized LOW severity items in a collapsed "Checked: Acceptable" section.
- **UI Architecture & UX Polish:**
  - Replaced all blocking browser `alert()` dialogs with animated, non-blocking toast notifications.
  - One-time event listener registration preventing memory leaks and duplicate handler bindings.
  - Pipeline timer with live elapsed clock and progressive progress bar (0% to 100%).
  - Added "Try Demo" button loading pre-recorded River Crossing Bridge benchmark (`demoFixture.json`) with clear visual banner.
  - Slide-out Run History drawer allowing instant review and reloading of past analyses.
  - Added "Test Configured Keys" button in Settings modal with live key probe and status indicators.
  - Added "How BeforeYouBuild AI Works & Limits" collapsible panel.
  - Responsive design verified at 1440px, 1024px, 768px, and 390px.
  - Download JSON and Print/Save PDF support.

---

### Phase 4: Hardening & Documentation
- **Security & Integrity:**
  - Restricted CORS to same-origin / local development loopback.
  - Guarded `/api/save-keys` and `/api/save-key` with loopback IP checks, blocking remote modifications unless `ALLOW_REMOTE_KEY_SAVE=1`.
  - Applied `X-Content-Type-Options: nosniff` and restrictive Content Security Policy (`sandbox; default-src 'none'`) on `/uploads` and `/generated` to prevent malicious SVG script execution.
  - File upload validator checking both extension whitelist and magic byte headers.
  - Input field sanitization and character length caps on metadata.
  - Optional upload retention cleanup via `UPLOAD_TTL_HOURS`.
- **Created `.gitignore`:**
  - Correctly ignores `node_modules/`, `.env`, `data/`, `public/generated/`, and `public/uploads/`.
- **Updated `.env.example`:**
  - Fully documented all configuration keys, model overrides, and provider options.
- **Testing & Verification Suite:**
  - Built 19 comprehensive unit & E2E tests using native `node:test`.
  - Created `scripts/verify.js` (`npm run verify`) running syntax checks, unit tests, E2E mock runs, and asset integrity validation.
  - Created `scripts/realRun.js` benchmarking real execution against Groq API and verifying zero empty fields.
  - Created `scripts/browserTest.js` using Chrome DevTools Protocol to verify UI rendering, 4 views, mobile viewports, and confirm zero console errors.
  - Verified clean fresh installation from scratch (`npm install` -> `npm start`).
