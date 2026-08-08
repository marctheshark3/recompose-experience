const sourceList = document.querySelector("#source-list");
const slideContent = document.querySelector("#slide-content");
const stageEmpty = document.querySelector("#stage-empty");
const stageBlocked = document.querySelector("#stage-blocked");
const compositionStage = document.querySelector("#composition-stage");
const deckState = document.querySelector("#deck-state");
const packetState = document.querySelector("#packet-state");
const frameState = document.querySelector("#frame-state");
const formatState = document.querySelector("#format-state");
const formatResult = document.querySelector("#format-result");
const formatPrompt = document.querySelector("#format-prompt");
const runStatus = document.querySelector("#run-status");
const commandResult = document.querySelector("#command-result");
const questionInput = document.querySelector("#page-question");
const composeButton = document.querySelector("#compose-brief");
const staleButton = document.querySelector("#stale-metrics");
const recomposeButton = document.querySelector("#recompose-page");
const formatButtons = [...document.querySelectorAll("[data-format]")];
const frameButtons = [...document.querySelectorAll("[data-frame]")];
const slideTabs = [...document.querySelectorAll("[data-slide]")];
let fixture;
let currentSlide = "outcome";
let currentFrame = "executive";
let pageFormat = "deck";
let composed = false;
let outcomeStale = false;
let operationId = 0;

function setBusy(busy) {
  composeButton.disabled = busy;
  staleButton.disabled = busy;
  recomposeButton.disabled = busy || !composed;
}

function setCompositionControls(enabled) {
  formatButtons.forEach((button) => { button.disabled = !enabled; });
  formatPrompt.disabled = !enabled;
}

async function loadFixture() {
  if (fixture) return fixture;
  const response = await fetch("sample/data.json");
  if (!response.ok) throw new Error("Briefing fixture could not be loaded.");
  fixture = await response.json();
  return fixture;
}

function page(id) {
  return fixture.pages.find((item) => item.id === id);
}

function formatDefinition(id) {
  return fixture.composition.formats.find((format) => format.id === id);
}

function validatePacket() {
  const ids = new Set(fixture.pages.map((item) => item.id));
  const formatIds = fixture.composition?.formats?.map((format) => format.id) || [];
  const errors = [];
  if (!fixture.fixture) errors.push({ code: "fixture", message: "fixture marker missing" });
  if (fixture.pages.length > fixture.contract.max_pages) errors.push({ code: "page-budget", message: "page limit exceeded" });
  if (ids.size !== fixture.pages.length) errors.push({ code: "source-ids", message: "source page IDs must be unique" });
  fixture.contract.required_pages.forEach((id) => {
    if (!ids.has(id)) errors.push({ code: "missing", pageId: id, message: `missing ${id}` });
  });
  if (!formatIds.length || new Set(formatIds).size !== formatIds.length) errors.push({ code: "formats", message: "invalid composition formats" });
  if (!formatIds.includes(fixture.composition?.default_format)) errors.push({ code: "default-format", message: "default format unavailable" });
  for (const required of ["source_ids", "freshness", "confidence", "contested_state"]) {
    if (!fixture.composition?.preserve?.includes(required)) errors.push({ code: "preservation", pageId: required, message: `preservation rule missing: ${required}` });
  }
  const asOf = Date.parse(fixture.as_of);
  fixture.pages.forEach((item) => {
    if (!item.id || !item.title) errors.push({ code: "source-identity", pageId: item.id, message: "source page identity missing" });
    if (!["high", "medium", "low"].includes(item.confidence)) errors.push({ code: "confidence", pageId: item.id, message: `invalid confidence for ${item.id}` });
    if (typeof item.contested !== "boolean") errors.push({ code: "contested", pageId: item.id, message: `invalid contested state for ${item.id}` });
    if (typeof item.page !== "string" || !/^sample\/wiki\/[a-z0-9-]+\.md$/.test(item.page)) {
      errors.push({ code: "source-reference", pageId: item.id, message: `invalid page reference for ${item.id}` });
    }
    const ageHours = (asOf - Date.parse(item.updated)) / 3600000;
    if (!Number.isFinite(ageHours) || ageHours > fixture.contract.freshness_hours) {
      errors.push({ code: "stale", pageId: item.id, message: `stale ${item.id}` });
    }
  });
  if (outcomeStale) errors.push({ code: "stale", pageId: "outcomes", message: "stale outcomes" });
  return errors.filter((error, index) => errors.findIndex((candidate) => candidate.code === error.code && candidate.pageId === error.pageId && candidate.message === error.message) === index);
}

function errorMessages(errors) {
  return errors.map((error) => error.message);
}

function hasStaleOutcome(errors) {
  return errors.some((error) => error.code === "stale" && error.pageId === "outcomes");
}

function renderSources() {
  sourceList.innerHTML = fixture.pages.map((item) => `
    <a class="source-item ${item.contested ? "contested" : ""}" href="${item.page}">
      <span>${item.contested ? "contested page" : "compiled page"}</span>
      <strong>${item.title}</strong>
      <small>${item.confidence} confidence · ${outcomeStale && item.id === "outcomes" ? "expired" : "fresh"} · inspect ↗</small>
    </a>`).join("");
}

function citations(ids) {
  return `<div class="citation-row">${ids.map((id) => `<a href="${page(id).page}">[${id}]</a>`).join("")}<span>fictional Wiki packet</span></div>`;
}

function outcomeCopy() {
  const variants = {
    executive: {
      eyebrow: "Executive frame · outcome",
      title: "Expansion is earned. One ownership decision remains.",
      lede: "The pilot improved resolution speed and sustained operator use without a severity-one incident. Approve the 30-day expansion only after support ownership is named.",
    },
    customer: {
      eyebrow: "Customer frame · outcome",
      title: "Faster handoffs worked. Exception ownership did not.",
      lede: "Supervisors saw the operational gain. Operators were equally clear about the unresolved friction: exceptions crossing teams need one accountable owner.",
    },
    technical: {
      eyebrow: "Technical frame · outcome",
      title: "The evidence chain is healthy; the operating model is not settled.",
      lede: "Fresh outcome and adoption pages support expansion. The risk register preserves two conflicting support models, so architecture cannot silently choose one.",
    }
  };
  return variants[currentFrame];
}

function outcomeSlide() {
  const copy = outcomeCopy();
  return `<span>${copy.eyebrow}</span><h2 tabindex="-1">${copy.title}</h2><p class="lede">${copy.lede}</p>
    <div class="proof-grid"><article><b>22%</b><span>faster case resolution</span></article><article><b>14/16</b><span>operators active weekly</span></article><article><b>0</b><span>severity-one incidents</span></article></div>
    <div class="decision-box"><strong>Human decision still required</strong><p>Central operations ownership vs. team-retained ownership remains contested.</p></div>
    ${citations(["outcomes", "customer-voice", "risk-register"])}`;
}

function evidenceSlide() {
  return `<span>Inspectable packet · evidence</span><h2 tabindex="-1">Every presentation claim keeps its source state.</h2><p class="lede">Four pages entered this horizon. Freshness, confidence, and contradictions stay attached when the page or one card changes.</p>
    <div class="proof-grid"><article><b>4</b><span>bounded Wiki pages</span></article><article><b>3</b><span>required pages present</span></article><article><b>1</b><span>contested decision</span></article></div>
    <div class="decision-box"><strong>No silent flattening</strong><p>The expansion plan and risk register disagree about support ownership; both remain visible.</p></div>
    ${citations(["outcomes", "customer-voice", "risk-register", "expansion-plan"])}`;
}

function decisionSlide() {
  return `<span>Decision close</span><h2 tabindex="-1">Approve 30 days—conditional on an accountable support owner.</h2><p class="lede">Add two teams, review evidence weekly, and block phase two until the steering group resolves support ownership.</p>
    <div class="next-list"><h3>Decision record</h3><ol><li>Approve the bounded expansion.</li><li>Name the support owner before kickoff.</li><li>Recompose this briefing from fresh evidence each week.</li></ol></div>
    <div class="decision-box"><strong>decision_safe: conditional</strong><p>Outcome evidence is usable. The ownership claim remains withheld pending human resolution.</p></div>
    ${citations(["expansion-plan", "risk-register", "outcomes"])}`;
}

function withheldBlock(label) {
  return `<div class="inline-withheld"><span>${label}</span><h2>Withheld: outcome evidence expired.</h2><p>The page structure can still change, but Recompose will not carry stale metrics or a dependent decision into the new format.</p>${citations(["outcomes"])}</div>`;
}

function onePageBrief(errors) {
  const stale = hasStaleOutcome(errors);
  return `<div class="one-page-format">
    <header class="format-hero"><span>One-page brief · recomposed live</span><h2 tabindex="-1">Harborline expansion decision</h2><p>One scrollable argument for readers who need the full decision context at once.</p></header>
    <article class="format-section selected-card" data-card="outcome">${stale ? withheldBlock("Outcome section") : outcomeSlide()}</article>
    <article class="format-section" data-card="evidence">${evidenceSlide()}</article>
    <article class="format-section" data-card="decision">${stale ? withheldBlock("Decision section") : decisionSlide()}</article>
  </div>`;
}

function warRoomOutcomeContent(errors) {
  const stale = hasStaleOutcome(errors);
  const copy = outcomeCopy();
  return `<span>${copy.eyebrow}</span><h3 tabindex="-1">${stale ? "Outcome card withheld" : copy.title}</h3><p>${stale ? "Refresh pilot outcomes before operating from this card." : copy.lede}</p>${stale ? citations(["outcomes"]) : citations(["outcomes", "customer-voice", "risk-register"])}`;
}

function warRoomPage(errors) {
  const stale = hasStaleOutcome(errors);
  return `<div class="war-room-format">
    <header class="war-header"><div><span>Delivery war room · recomposed live</span><h2 tabindex="-1">30-day expansion control room</h2></div><b class="${stale ? "blocked-state" : "conditional-state"}">${stale ? "EVIDENCE BLOCKED" : "CONDITIONAL GO"}</b></header>
    <div class="war-grid">
      <article class="war-card selected-card" data-card="outcome">${warRoomOutcomeContent(errors)}</article>
      <article class="war-card metrics"><span>Live proof</span>${stale ? "<strong>—</strong><p>Metrics withheld</p>" : "<strong>22% · 14/16 · 0</strong><p>resolution gain · active operators · severity-one incidents</p>"}</article>
      <article class="war-card gate"><span>Unresolved gate</span><h3>Name one support owner</h3><p>Central operations and team-retained ownership remain competing proposals.</p>${citations(["risk-register", "expansion-plan"])}</article>
      <article class="war-card actions"><span>Delivery sequence</span>${stale ? `<h3>Expansion plan withheld</h3><p>Refresh pilot outcomes before carrying the 30-day expansion sequence into this format.</p>${citations(["outcomes"])}` : `<ol><li>Add two teams over 30 days</li><li>Review evidence weekly</li><li>Gate phase two on ownership</li></ol>${citations(["expansion-plan"])}`}</article>
    </div>
  </div>`;
}

function updateFormatControls() {
  formatButtons.forEach((button) => {
    const active = button.dataset.format === pageFormat;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  const definition = formatDefinition(pageFormat);
  formatState.textContent = definition.label;
  compositionStage.className = `stage format-${pageFormat}`;
}

function updateFrameControls(errors = []) {
  const outcomeAffected = hasStaleOutcome(errors);
  const available = composed && !outcomeAffected && (pageFormat !== "deck" || currentSlide === "outcome");
  frameButtons.forEach((button) => {
    const active = button.dataset.frame === currentFrame;
    button.classList.toggle("primary", active);
    button.setAttribute("aria-pressed", String(active));
    button.disabled = !available;
  });
  frameState.textContent = outcomeAffected ? "Outcome card withheld" : available ? currentFrame[0].toUpperCase() + currentFrame.slice(1) : "Outcome card only";
}

function focusRenderedTarget(target = "content") {
  let selector = "h2";
  if (target === "card") selector = '[data-card="outcome"] h2, [data-card="outcome"] h3';
  else if (pageFormat === "brief") selector = ".format-hero h2";
  else if (pageFormat === "war-room") selector = ".war-header h2";
  slideContent.querySelector(selector)?.focus();
}

function renderComposition({ focus = false, focusTarget = "content" } = {}) {
  slideTabs.forEach((button) => {
    const active = button.dataset.slide === currentSlide;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  const errors = composed ? validatePacket() : [];
  const outcomeAffected = hasStaleOutcome(errors);
  updateFrameControls(errors);
  if (!composed) return;

  stageEmpty.hidden = true;
  stageBlocked.hidden = true;
  slideContent.hidden = false;

  if (pageFormat === "brief") {
    slideContent.innerHTML = onePageBrief(errors);
    deckState.textContent = outcomeAffected ? "One-page brief · 2 sections withheld" : "One-page brief · 3 sections";
  } else if (pageFormat === "war-room") {
    slideContent.innerHTML = warRoomPage(errors);
    deckState.textContent = outcomeAffected ? "War room · evidence blocked" : "War room · conditional go";
  } else {
    const affected = outcomeAffected && currentSlide !== "evidence";
    if (affected) {
      slideContent.hidden = true;
      stageBlocked.hidden = false;
      deckState.textContent = "Affected card withheld";
      if (focus) stageBlocked.querySelector("h2").focus();
      return;
    }
    slideContent.innerHTML = currentSlide === "outcome" ? outcomeSlide() : currentSlide === "evidence" ? evidenceSlide() : decisionSlide();
    deckState.textContent = currentSlide === "outcome" ? `${currentSlide} · ${currentFrame}` : currentSlide;
  }
  if (focus) focusRenderedTarget(focusTarget);
}

function recomposePage(format, { focus = true, source = "preset" } = {}) {
  if (!composed) {
    formatResult.textContent = "Unavailable: compose the briefing before changing its page format.";
    return false;
  }
  const definition = formatDefinition(format);
  if (!definition) {
    formatResult.textContent = "Unsupported format in this deterministic fixture. Try decision deck, one-page brief, or delivery war room; no live model is connected for arbitrary layout generation.";
    runStatus.textContent = "Page recomposition refused because the requested format is outside the fixture contract.";
    return false;
  }
  const formatChanged = format !== pageFormat;
  if (formatChanged) {
    pageFormat = format;
    if (pageFormat !== "deck") currentSlide = "outcome";
    updateFormatControls();
    renderComposition({ focus, focusTarget: "format" });
  } else if (focus) {
    focusRenderedTarget("format");
  }
  commandResult.hidden = true;
  formatResult.innerHTML = formatChanged
    ? `<strong>Whole page recomposed:</strong> ${definition.label}. Layout and hierarchy changed; all four source IDs, freshness states, confidence labels, and the contested ownership claim were preserved.`
    : `<strong>Page format confirmed:</strong> ${definition.label}. No rebuild was needed; evidence state and the current selected-card frame remain unchanged.`;
  runStatus.textContent = formatChanged
    ? `The whole briefing page was recomposed as ${definition.label} from the same bounded packet${source === "prompt" ? " using the format prompt" : ""}.`
    : `The briefing already uses ${definition.label}; the existing composition was preserved.`;
  return true;
}

function classifyFormat(text) {
  const normalized = text.toLowerCase();
  const explicitFormats = [
    ["war-room", ["war room", "war-room", "control room"]],
    ["brief", ["one-page", "one page", "brief", "memo"]],
    ["deck", ["decision deck", "slide deck", "deck", "presentation"]],
  ];
  const explicit = explicitFormats.find(([, keywords]) => keywords.some((keyword) => normalized.includes(keyword)));
  if (explicit) return explicit[0];
  const fallbackFormats = [
    ["war-room", ["delivery", "implementation", "operate", "control"]],
    ["brief", ["scan"]],
    ["deck", ["slide"]],
  ];
  return fallbackFormats.find(([, keywords]) => keywords.some((keyword) => normalized.includes(keyword)))?.[0] || null;
}

async function composeBrief({ focus = true } = {}) {
  const operation = ++operationId;
  setBusy(true);
  runStatus.textContent = "Loading and validating four fictional Wiki pages.";
  deckState.textContent = "Validating";
  try {
    await loadFixture();
    if (operation !== operationId) return;
    outcomeStale = false;
    composed = false;
    const errors = validatePacket();
    if (errors.length) throw new Error(`Composition blocked: ${errorMessages(errors).join("; ")}`);
    composed = true;
    pageFormat = fixture.composition.default_format;
    renderSources();
    packetState.textContent = "required pages present · under 24h";
    packetState.className = "ok";
    currentSlide = "outcome";
    currentFrame = "executive";
    commandResult.hidden = true;
    setCompositionControls(true);
    updateFormatControls();
    renderComposition({ focus });
    formatResult.innerHTML = "<strong>Page format ready.</strong> Choose a whole-page structure or describe one with the deterministic prompt.";
    runStatus.textContent = "Briefing composed from four fresh pages. Whole-page and selected-card recomposition are ready; one contested ownership decision is preserved.";
  } catch (error) {
    if (operation !== operationId) return;
    composed = false;
    slideContent.hidden = true;
    stageBlocked.hidden = true;
    stageEmpty.hidden = false;
    deckState.textContent = "Unavailable";
    packetState.textContent = "contract validation failed";
    packetState.className = "warn";
    setCompositionControls(false);
    runStatus.textContent = error.message;
  } finally {
    if (operation === operationId) setBusy(false);
  }
}

async function expireOutcomes({ focus = true } = {}) {
  const operation = ++operationId;
  setBusy(true);
  try {
    await loadFixture();
    if (operation !== operationId) return;
    outcomeStale = false;
    const errors = validatePacket();
    if (errors.length) throw new Error(`Expiration simulation blocked: ${errorMessages(errors).join("; ")}`);
    composed = true;
    outcomeStale = true;
    currentSlide = "outcome";
    setCompositionControls(true);
    updateFormatControls();
    renderSources();
    packetState.textContent = "outcome page expired · dependent content withheld";
    packetState.className = "warn";
    commandResult.hidden = true;
    renderComposition({ focus });
    runStatus.textContent = "Outcome evidence expired. The current page format remains, but outcome metrics and dependent decisions are withheld.";
  } catch (error) {
    if (operation !== operationId) return;
    composed = false;
    deckState.textContent = "Unavailable";
    runStatus.textContent = error.message;
  } finally {
    if (operation === operationId) setBusy(false);
  }
}

function answerPage(kind, { focus = true } = {}) {
  let answered = false;
  if (!composed) {
    commandResult.innerHTML = "<strong>Unavailable.</strong> Compose the briefing before asking the page.";
  } else if (!kind) {
    commandResult.innerHTML = "<strong>Unsupported in this deterministic fixture.</strong> Use one of the three supplied questions; no live model is connected to answer arbitrary prompts.";
  } else if (outcomeStale && kind === "source") {
    commandResult.innerHTML = `<strong>Claim withheld.</strong> The outcomes page has exceeded the 24-hour freshness contract, so the 22% claim is unavailable until that source is refreshed. <a href="${page("outcomes").page}">[expired source]</a>`;
  } else {
    answered = true;
    const answers = {
      block: `<strong>What blocks approval:</strong> expansion staffing is unresolved, and support ownership has two competing proposals. <a href="${page("risk-register").page}">[risk register]</a>`,
      source: `<strong>Source of 22%:</strong> the fresh pilot-outcomes page records the case-resolution delta. The card does not repeat raw data beyond that cited fixture. <a href="${page("outcomes").page}">[pilot outcomes]</a>`,
      change: `<strong>Invalidation rule:</strong> if pilot outcomes exceed 24 hours old, this card is withheld. Expiring the source demonstrates that state locally. <a href="${page("outcomes").page}">[freshness source]</a>`
    };
    commandResult.innerHTML = answers[kind];
  }
  commandResult.hidden = false;
  runStatus.textContent = answered ? "The current presentation page was answered from the bounded Wiki packet." : kind ? "Answer withheld because the required composition or fresh evidence is unavailable." : "Question unsupported by this deterministic fixture.";
  if (focus) {
    commandResult.setAttribute("tabindex", "-1");
    commandResult.focus();
  }
}

function classifyQuestion(text) {
  const normalized = text.toLowerCase();
  if (normalized.includes("22") || normalized.includes("source") || normalized.includes("where")) return "source";
  if (normalized.includes("invalid") || normalized.includes("change") || normalized.includes("stale")) return "change";
  if (normalized.includes("block") || normalized.includes("approval")) return "block";
  return null;
}

function reframeOutcome(frame, { focus = true } = {}) {
  if (!composed || outcomeStale || !fixture.composition.card_frames.includes(frame) || (pageFormat === "deck" && currentSlide !== "outcome")) return false;
  currentFrame = frame;
  const errors = validatePacket();
  updateFrameControls(errors);
  const outcomeCard = slideContent.querySelector('[data-card="outcome"]');
  if (pageFormat === "brief" && outcomeCard) outcomeCard.innerHTML = outcomeSlide();
  else if (pageFormat === "war-room" && outcomeCard) outcomeCard.innerHTML = warRoomOutcomeContent(errors);
  else {
    renderComposition({ focus });
    return true;
  }
  if (focus) focusRenderedTarget("card");
  return true;
}

composeButton.addEventListener("click", () => composeBrief());
staleButton.addEventListener("click", () => expireOutcomes());
recomposeButton.addEventListener("click", () => recomposePage(classifyFormat(formatPrompt.value), { source: "prompt" }));
formatPrompt.addEventListener("keydown", (event) => { if (event.key === "Enter") recomposeButton.click(); });
formatButtons.forEach((button) => button.addEventListener("click", () => recomposePage(button.dataset.format)));
slideTabs.forEach((button) => button.addEventListener("click", () => {
  currentSlide = button.dataset.slide;
  commandResult.hidden = true;
  renderComposition({ focus: true });
  runStatus.textContent = `Presentation moved to the ${currentSlide} card.`;
}));
frameButtons.forEach((button) => button.addEventListener("click", () => {
  if (!reframeOutcome(button.dataset.frame)) return;
  runStatus.textContent = `Only the selected outcome card was reframed for the ${currentFrame} audience; the page format and evidence packet did not change.`;
}));
document.querySelector("#ask-page").addEventListener("click", () => answerPage(classifyQuestion(questionInput.value)));
document.querySelectorAll("[data-query]").forEach((button) => button.addEventListener("click", () => {
  const prompts = { block: "What still blocks approval?", source: "Where did 22% come from?", change: "What would invalidate this card?" };
  questionInput.value = prompts[button.dataset.query];
  answerPage(button.dataset.query);
}));

const state = new URLSearchParams(location.search).get("state");
if (state) composeBrief({ focus: false }).then(() => {
  if (state === "ask") answerPage("block", { focus: false });
  if (state === "customer" || state === "card-customer") {
    reframeOutcome("customer", { focus: false });
  }
  if (state === "decision") {
    currentSlide = "decision";
    renderComposition();
  }
  if (state === "format-brief" || state === "format-one-page") recomposePage("brief", { focus: false });
  if (state === "format-war-room") recomposePage("war-room", { focus: false });
  if (state === "brief-customer") {
    recomposePage("brief", { focus: false });
    reframeOutcome("customer", { focus: false });
  }
  if (state === "war-room-technical") {
    recomposePage("war-room", { focus: false });
    reframeOutcome("technical", { focus: false });
  }
  if (state === "stale") expireOutcomes({ focus: false });
  if (state === "stale-brief") {
    recomposePage("brief", { focus: false });
    expireOutcomes({ focus: false });
  }
  if (state === "stale-war-room") {
    recomposePage("war-room", { focus: false });
    expireOutcomes({ focus: false });
  }
});
