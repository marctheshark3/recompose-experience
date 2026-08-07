const composeButton = document.querySelector("#compose-button");
const missingButton = document.querySelector("#missing-button");
const stageCards = [...document.querySelectorAll("[data-stage]")];
const answerTitle = document.querySelector("#answer-title");
const answerState = document.querySelector("#answer-state");
const runStatus = document.querySelector("#run-status");
const empty = document.querySelector("#answer-empty");
const answer = document.querySelector("#answer");
const blocked = document.querySelector("#blocked-answer");
const blockedReason = document.querySelector("#blocked-reason");
const missingDetail = document.querySelector("#missing-detail");
let runToken = 0;

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function resetStages() {
  stageCards.forEach((card) => {
    card.classList.remove("active", "done", "failed");
    card.querySelector("b").textContent = "Waiting";
  });
}

function setStage(index, state, label) {
  const card = stageCards[index];
  card.classList.remove("active", "done", "failed");
  card.classList.add(state);
  card.querySelector("b").textContent = label;
}

async function loadFixture() {
  const [queryResponse, packetResponse] = await Promise.all([
    fetch("sample/wiki/query-packet.json"),
    fetch("sample/wiki/evidence-packet.json"),
  ]);
  if (!queryResponse.ok || !packetResponse.ok) throw new Error("Fixture files could not be loaded.");
  return { query: await queryResponse.json(), packet: await packetResponse.json() };
}

function validatePacket(query, packet) {
  const errors = [];
  const contract = query.retrieval_contract;
  const sources = packet.sources || [];
  const ids = new Set(sources.map((source) => source.id));
  const classes = new Set(sources.map((source) => source.evidence_class));
  const asOf = Date.parse(query.as_of);

  if (packet.question !== query.question) errors.push("question mismatch");
  if (sources.length > contract.max_pages) errors.push(`page limit exceeded (${sources.length}/${contract.max_pages})`);
  if (sources.some((source) => source.hop > contract.max_hops)) errors.push(`hop limit exceeded (max ${contract.max_hops})`);

  query.required_pages.forEach((id) => {
    if (!ids.has(id)) errors.push(`missing required page: ${id}`);
  });
  contract.required_evidence_classes.forEach((name) => {
    if (!classes.has(name)) errors.push(`missing evidence class: ${name}`);
  });

  sources.forEach((source) => {
    if (contract.required_tags.some((tag) => !(source.tags || []).includes(tag))) {
      errors.push(`required tags absent: ${source.id}`);
    }
    if (contract.require_provenance && (!source.raw_ref || !/^[0-9a-f]{64}$/.test(source.raw_sha256 || ""))) {
      errors.push(`provenance incomplete: ${source.id}`);
    }
    if (source.hop === 0 && !query.seed_pages.includes(source.id)) errors.push(`undeclared seed: ${source.id}`);
    const ageDays = (asOf - Date.parse(`${source.updated}T00:00:00Z`)) / 86400000;
    if (!Number.isFinite(ageDays) || ageDays > contract.freshness.max_age_days) errors.push(`stale evidence: ${source.id}`);
  });

  (packet.claim_map || []).forEach((claim) => {
    if (!claim.source_ids?.length || claim.source_ids.some((id) => !ids.has(id))) {
      errors.push(`unresolved citations: ${claim.claim_id}`);
    }
  });
  return [...new Set(errors)];
}

async function runComposition(mode = "grounded", instant = false) {
  const token = ++runToken;
  document.body.classList.add("running");
  resetStages();
  empty.hidden = false;
  answer.hidden = true;
  blocked.hidden = true;
  answerTitle.textContent = "Validating bounded evidence";
  answerState.textContent = "Running";
  runStatus.textContent = "Loading the fictional query contract and bounded evidence packet.";
  composeButton.disabled = true;
  missingButton.disabled = true;

  const delay = instant ? 20 : 480;
  let query;
  let packet;
  let errors = [];
  setStage(0, "active", "Loading");
  try {
    ({ query, packet } = await loadFixture());
    if (mode === "missing") packet.sources = packet.sources.filter((source) => source.id !== "meeting-context");
  } catch (error) {
    errors = [error.message];
  }
  await sleep(delay);
  if (token !== runToken) return;

  setStage(0, errors.length ? "failed" : "done", errors.length ? "Failed" : `${packet.sources.length} pages`);
  setStage(1, errors.length ? "failed" : "active", errors.length ? "Blocked" : "Checking");
  runStatus.textContent = errors.length ? "The fixture could not be loaded." : "Evidence loaded. Applying page, hop, freshness, provenance, and coverage rules.";
  await sleep(delay);
  if (token !== runToken) return;

  if (!errors.length) errors = validatePacket(query, packet);
  if (errors.length) {
    setStage(1, "failed", "Incomplete");
    setStage(2, "failed", "Withheld");
    empty.hidden = true;
    blocked.hidden = false;
    answerTitle.textContent = "Evidence contract failed";
    answerState.textContent = "Unavailable";
    blockedReason.textContent = `The local contract check found: ${errors.join("; ")}. The illustrative synthesis remains withheld.`;
    missingDetail.textContent = errors[0];
    runStatus.textContent = `Answer unavailable. ${errors.join(". ")}.`;
  } else {
    setStage(1, "done", "Validated");
    setStage(2, "active", "Revealing");
    runStatus.textContent = "Contract passed. Revealing the prewritten synthesis mapped to the validated citations.";
    await sleep(delay);
    if (token !== runToken) return;
    setStage(2, "done", "Cited example");
    empty.hidden = true;
    answer.hidden = false;
    answerTitle.textContent = "Grounded planning brief";
    answerState.textContent = "Illustrative · review flagged";
    runStatus.textContent = "Illustrative synthesis shown. Two decisions are grounded and one contested claim is withheld for review.";
  }

  document.body.classList.remove("running");
  composeButton.disabled = false;
  missingButton.disabled = false;
  if (!instant) answerTitle.focus();
  document.dispatchEvent(new CustomEvent("recompose:ai-complete", { detail: { mode, errors } }));
}

composeButton.addEventListener("click", () => runComposition("grounded"));
missingButton.addEventListener("click", () => runComposition("missing"));

const params = new URLSearchParams(location.search);
if (params.get("result") === "grounded") runComposition("grounded", true);
if (params.get("result") === "missing") runComposition("missing", true);
