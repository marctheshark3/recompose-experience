const sourceList = document.querySelector("#source-list");
const slideContent = document.querySelector("#slide-content");
const stageEmpty = document.querySelector("#stage-empty");
const stageBlocked = document.querySelector("#stage-blocked");
const deckState = document.querySelector("#deck-state");
const packetState = document.querySelector("#packet-state");
const frameState = document.querySelector("#frame-state");
const runStatus = document.querySelector("#run-status");
const commandResult = document.querySelector("#command-result");
const questionInput = document.querySelector("#page-question");
const composeButton = document.querySelector("#compose-brief");
const staleButton = document.querySelector("#stale-metrics");
let fixture;
let currentSlide = "outcome";
let currentFrame = "executive";
let composed = false;
let outcomeStale = false;
let operationId = 0;

function setBusy(busy) {
  composeButton.disabled = busy;
  staleButton.disabled = busy;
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

function validatePacket() {
  const ids = new Set(fixture.pages.map((item) => item.id));
  const errors = [];
  if (!fixture.fixture) errors.push("fixture marker missing");
  if (fixture.pages.length > fixture.contract.max_pages) errors.push("page limit exceeded");
  fixture.contract.required_pages.forEach((id) => { if (!ids.has(id)) errors.push(`missing ${id}`); });
  const asOf = Date.parse(fixture.as_of);
  fixture.pages.forEach((item) => {
    const ageHours = (asOf - Date.parse(item.updated)) / 3600000;
    if (!Number.isFinite(ageHours) || ageHours > fixture.contract.freshness_hours) errors.push(`stale ${item.id}`);
  });
  if (outcomeStale) errors.push("stale outcomes");
  return [...new Set(errors)];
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

function outcomeSlide() {
  const variants = {
    executive: {
      eyebrow: "Executive frame · card 01",
      title: "Expansion is earned. One ownership decision remains.",
      lede: "The pilot improved resolution speed and sustained operator use without a severity-one incident. Approve the 30-day expansion only after support ownership is named.",
    },
    customer: {
      eyebrow: "Customer frame · card 01",
      title: "Faster handoffs worked. Exception ownership did not.",
      lede: "Supervisors saw the operational gain. Operators were equally clear about the unresolved friction: exceptions crossing teams need one accountable owner.",
    },
    technical: {
      eyebrow: "Technical frame · card 01",
      title: "The evidence chain is healthy; the operating model is not settled.",
      lede: "Fresh outcome and adoption pages support expansion. The risk register preserves two conflicting support models, so architecture cannot silently choose one.",
    }
  };
  const copy = variants[currentFrame];
  return `<span>${copy.eyebrow}</span><h2 tabindex="-1">${copy.title}</h2><p class="lede">${copy.lede}</p>
    <div class="proof-grid"><article><b>22%</b><span>faster case resolution</span></article><article><b>14/16</b><span>operators active weekly</span></article><article><b>0</b><span>severity-one incidents</span></article></div>
    <div class="decision-box"><strong>Human decision still required</strong><p>Central operations ownership vs. team-retained ownership remains contested.</p></div>
    ${citations(["outcomes", "customer-voice", "risk-register"])}`;
}

function evidenceSlide() {
  return `<span>Inspectable packet · card 02</span><h2 tabindex="-1">Every presentation claim keeps its source state.</h2><p class="lede">Four pages entered this horizon. Freshness, confidence, and contradictions stay attached when the card changes audience.</p>
    <div class="proof-grid"><article><b>4</b><span>bounded Wiki pages</span></article><article><b>3</b><span>required pages present</span></article><article><b>1</b><span>contested decision</span></article></div>
    <div class="decision-box"><strong>No silent flattening</strong><p>The expansion plan and risk register disagree about support ownership; both remain visible.</p></div>
    ${citations(["outcomes", "customer-voice", "risk-register", "expansion-plan"])}`;
}

function decisionSlide() {
  return `<span>Decision close · card 03</span><h2 tabindex="-1">Approve 30 days—conditional on an accountable support owner.</h2><p class="lede">Add two teams, review evidence weekly, and block phase two until the steering group resolves support ownership.</p>
    <div class="next-list"><h3>Decision record</h3><ol><li>Approve the bounded expansion.</li><li>Name the support owner before kickoff.</li><li>Recompose this briefing from fresh evidence each week.</li></ol></div>
    <div class="decision-box"><strong>decision_safe: conditional</strong><p>Outcome evidence is usable. The ownership claim remains withheld pending human resolution.</p></div>
    ${citations(["expansion-plan", "risk-register", "outcomes"])}`;
}

function renderSlide({ focus = false } = {}) {
  document.querySelectorAll("[data-slide]").forEach((button) => {
    const active = button.dataset.slide === currentSlide;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll("[data-frame]").forEach((button) => {
    const active = button.dataset.frame === currentFrame;
    button.classList.toggle("primary", active);
    button.setAttribute("aria-pressed", String(active));
    button.disabled = !composed || currentSlide !== "outcome";
  });
  frameState.textContent = currentSlide === "outcome" ? currentFrame[0].toUpperCase() + currentFrame.slice(1) : "Outcome card only";
  if (!composed) return;
  const errors = validatePacket();
  const affected = errors.some((error) => error.includes("outcomes")) && currentSlide !== "evidence";
  stageEmpty.hidden = true;
  if (affected) {
    slideContent.hidden = true;
    stageBlocked.hidden = false;
    deckState.textContent = "Affected card withheld";
    if (focus) stageBlocked.querySelector("h2").focus();
    return;
  }
  stageBlocked.hidden = true;
  slideContent.hidden = false;
  slideContent.innerHTML = currentSlide === "outcome" ? outcomeSlide() : currentSlide === "evidence" ? evidenceSlide() : decisionSlide();
  deckState.textContent = currentSlide === "outcome" ? `${currentSlide} · ${currentFrame}` : currentSlide;
  if (focus) slideContent.querySelector("h2").focus();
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
    if (errors.length) throw new Error(`Composition blocked: ${errors.join("; ")}`);
    composed = true;
    renderSources();
    packetState.textContent = "required pages present · under 24h";
    packetState.className = "ok";
    currentSlide = "outcome";
    currentFrame = "executive";
    commandResult.hidden = true;
    renderSlide({ focus });
    runStatus.textContent = "Briefing composed from four fresh pages. One contested ownership decision is preserved.";
  } catch (error) {
    if (operation !== operationId) return;
    composed = false;
    slideContent.hidden = true;
    stageBlocked.hidden = true;
    stageEmpty.hidden = false;
    deckState.textContent = "Unavailable";
    packetState.textContent = "contract validation failed";
    packetState.className = "warn";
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
    if (errors.length) throw new Error(`Expiration simulation blocked: ${errors.join("; ")}`);
    composed = true;
    outcomeStale = true;
    currentSlide = "outcome";
    renderSources();
    packetState.textContent = "outcome page expired · affected cards withheld";
    packetState.className = "warn";
    commandResult.hidden = true;
    renderSlide({ focus });
    runStatus.textContent = "Outcome evidence expired. Outcome and decision cards are unavailable; the evidence card remains inspectable.";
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
  if (focus) commandResult.setAttribute("tabindex", "-1"), commandResult.focus();
}

function classifyQuestion(text) {
  const normalized = text.toLowerCase();
  if (normalized.includes("22") || normalized.includes("source") || normalized.includes("where")) return "source";
  if (normalized.includes("invalid") || normalized.includes("change") || normalized.includes("stale")) return "change";
  if (normalized.includes("block") || normalized.includes("approval")) return "block";
  return null;
}

composeButton.addEventListener("click", () => composeBrief());
staleButton.addEventListener("click", () => expireOutcomes());
document.querySelectorAll("[data-slide]").forEach((button) => button.addEventListener("click", () => {
  currentSlide = button.dataset.slide;
  commandResult.hidden = true;
  renderSlide({ focus: true });
  runStatus.textContent = `Presentation moved to the ${currentSlide} card.`;
}));
document.querySelectorAll("[data-frame]").forEach((button) => button.addEventListener("click", () => {
  if (!composed || currentSlide !== "outcome") return;
  currentFrame = button.dataset.frame;
  renderSlide({ focus: true });
  runStatus.textContent = `Current card reframed for the ${currentFrame} audience without changing its evidence packet.`;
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
  if (state === "customer") {
    currentFrame = "customer";
    renderSlide();
  }
  if (state === "decision") {
    currentSlide = "decision";
    renderSlide();
  }
  if (state === "stale") expireOutcomes({ focus: false });
});
