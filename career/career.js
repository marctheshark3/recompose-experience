const jobList = document.querySelector("#job-list");
const cardContent = document.querySelector("#card-content");
const initialState = document.querySelector("#initial-state");
const blockedState = document.querySelector("#blocked-state");
const queueState = document.querySelector("#queue-state");
const runStatus = document.querySelector("#run-status");
const askAnswer = document.querySelector("#ask-answer");
const askState = document.querySelector("#ask-state");
const resumeStatus = document.querySelector("#resume-status");
const runButton = document.querySelector("#run-search");
const removeButton = document.querySelector("#remove-resume");
let fixture;
let ranked = [];
let selectedId;
let cardMode = "match";
let resumePresent = true;
let operationId = 0;

function setBusy(busy) {
  runButton.disabled = busy;
  removeButton.disabled = busy;
}

function scoreJob(resume, job, contract) {
  const skills = new Set(resume.skills.map((skill) => skill.toLowerCase()));
  const matched = job.required.filter((skill) => skills.has(skill.toLowerCase()));
  const missing = job.required.filter((skill) => !skills.has(skill.toLowerCase()));
  const bonus = job.bonus.filter((skill) => skills.has(skill.toLowerCase()));
  const requiredScore = job.required.length ? (matched.length / job.required.length) * contract.weights.required : 0;
  const bonusScore = job.bonus.length ? (bonus.length / job.bonus.length) * contract.weights.bonus : 0;
  const score = Math.round(requiredScore + bonusScore);
  return { ...job, score, matched, missing, bonus };
}

function validateFixture(data) {
  const errors = [];
  if (!data.fixture) errors.push("fixture marker missing");
  if (data.contract.weights.required + data.contract.weights.bonus !== 100) errors.push("match weights must total 100");
  if (data.contract.resume_required && !data.candidate) errors.push("required resume page missing");
  if (data.jobs.length > data.contract.max_jobs) errors.push(`job limit exceeded (${data.jobs.length}/${data.contract.max_jobs})`);
  if (new Set(data.jobs.map((job) => job.id)).size !== data.jobs.length) errors.push("duplicate job ids");
  const asOf = Date.parse(data.as_of);
  data.jobs.forEach((job) => {
    const ageHours = (asOf - Date.parse(job.posted)) / 3600000;
    if (!Number.isFinite(ageHours) || ageHours > data.contract.freshness_hours) errors.push(`stale opening: ${job.id}`);
  });
  return errors;
}

function selectedJob() {
  return ranked.find((job) => job.id === selectedId);
}

function renderQueue() {
  jobList.innerHTML = ranked.map((job, index) => `
    <button class="job-button ${job.id === selectedId ? "active" : ""}" data-job="${job.id}" aria-pressed="${job.id === selectedId}">
      <span><strong>${index + 1}. ${job.title}</strong><small>${job.company} · ${job.location}</small><small>${job.matched.length}/${job.required.length} requirements evidenced${job.score < fixture.contract.minimum_match ? ` · below ${fixture.contract.minimum_match} threshold` : ""}</small></span>
      <span class="score">${job.score}<small>match</small></span>
    </button>`).join("");
  jobList.querySelectorAll("[data-job]").forEach((button) => button.addEventListener("click", () => {
    selectedId = button.dataset.job;
    askAnswer.hidden = true;
    askState.textContent = "Ready";
    renderQueue();
    renderCard();
  }));
}

function citations(job) {
  return `<div class="citation-row"><a href="sample/wiki/resume.md">[resume]</a><a href="${job.page}">[daily search]</a><a href="sample/wiki/match-report.md">[report fixture]</a><span>computed locally</span></div>`;
}

function renderCard() {
  const job = selectedJob();
  if (!job) return;
  document.querySelectorAll("[data-mode]").forEach((button) => {
    const active = button.dataset.mode === cardMode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  let body = "";
  if (cardMode === "match") {
    body = `<div class="metric-line"><b>${job.score}</b><span>weighted match · ${job.matched.length} required skills evidenced · ${job.bonus.length} bonus signal</span></div>
      <div class="evidence-columns"><div><h3>Evidence aligned</h3><div class="tag-list">${job.matched.map((skill) => `<span>${skill}</span>`).join("")}</div></div><div><h3>Evidence missing</h3><div class="tag-list">${job.missing.length ? job.missing.map((skill) => `<span class="missing">${skill}</span>`).join("") : "<span>none required</span>"}</div></div></div>`;
  } else if (cardMode === "actions") {
    body = `<div class="next-list"><h3>Next move · generated from the bounded match</h3><ol>${job.next.map((step) => `<li>${step}</li>`).join("")}</ol></div>`;
  } else {
    const missing = [...job.missing, ...job.bonus.filter((skill) => !fixture.candidate.skills.some((owned) => owned.toLowerCase() === skill.toLowerCase()))];
    body = `<div class="next-list"><h3>Evidence gaps before application</h3>${missing.length ? `<ol>${missing.map((gap) => `<li><strong>${gap}</strong> · no supporting resume evidence found</li>`).join("")}</ol>` : "<p>No material evidence gaps in the bounded requirement set.</p>"}</div>`;
  }
  cardContent.innerHTML = `<p class="eyebrow">${job.company} · selected opportunity</p><h2 id="detail-title" tabindex="-1">${job.title}</h2><p class="subline">${job.location} · ${job.source} · fresh</p>${body}${citations(job)}`;
}

async function loadFixture() {
  if (fixture) return fixture;
  const response = await fetch("sample/data.json");
  if (!response.ok) throw new Error("Career fixture could not be loaded.");
  fixture = await response.json();
  return fixture;
}

async function runMatch({ focus = true } = {}) {
  const operation = ++operationId;
  setBusy(true);
  runStatus.textContent = "Loading the fictional resume and daily job-search page.";
  queueState.textContent = "Loading";
  try {
    await loadFixture();
    if (operation !== operationId) return;
    const errors = validateFixture(fixture);
    if (errors.length) throw new Error(errors.join("; "));
    resumePresent = true;
    ranked = fixture.jobs.map((job) => scoreJob(fixture.candidate, job, fixture.contract)).sort((a, b) => b.score - a.score);
    const promoted = ranked.find((job) => job.score >= fixture.contract.minimum_match);
    if (!promoted) throw new Error(`no opening meets the ${fixture.contract.minimum_match}-point promotion threshold`);
    selectedId = promoted.id;
    cardMode = "match";
    initialState.hidden = true;
    blockedState.hidden = true;
    cardContent.hidden = false;
    resumeStatus.textContent = "fresh · required · 8 skills";
    resumeStatus.className = "ok";
    queueState.textContent = `${ranked.length} compared`;
    askState.textContent = "Ready";
    askAnswer.hidden = true;
    renderQueue();
    renderCard();
    runStatus.textContent = "Daily match complete. Three openings ranked; Avenwick Compute selected at ninety percent. The prebuilt report fixture shows the production filing shape.";
    if (focus) cardContent.querySelector("h2").focus();
  } catch (error) {
    if (operation !== operationId) return;
    queueState.textContent = "Unavailable";
    runStatus.textContent = error.message;
  } finally {
    if (operation === operationId) setBusy(false);
  }
}

function removeResume({ focus = true } = {}) {
  operationId += 1;
  setBusy(false);
  resumePresent = false;
  ranked = [];
  jobList.innerHTML = "";
  initialState.hidden = true;
  cardContent.hidden = true;
  blockedState.hidden = false;
  queueState.textContent = "Withheld";
  resumeStatus.textContent = "missing · required evidence";
  resumeStatus.className = "warn";
  askState.textContent = "Unavailable";
  askAnswer.hidden = true;
  runStatus.textContent = "Career report unavailable because the required resume page is missing.";
  if (focus) blockedState.querySelector("h2").setAttribute("tabindex", "-1"), blockedState.querySelector("h2").focus();
}

function ask(question, { focus = true } = {}) {
  let answered = false;
  if (!resumePresent || !selectedJob()) {
    askAnswer.innerHTML = "<strong>Unavailable.</strong> Restore the required resume evidence before asking this page.";
  } else {
    answered = true;
    const job = selectedJob();
    const answers = {
      why: `<strong>Why this ranks first:</strong> ${job.matched.length} of ${job.required.length} required skills are evidenced, plus ${job.bonus.length} bonus signal. The strongest proof is the cited RAG evaluation harness. <a href="sample/wiki/resume.md">[resume]</a> <a href="${job.page}">[opening]</a>`,
      gaps: `<strong>Missing evidence:</strong> ${job.missing.length ? job.missing.join(", ") : "no required skills"}. Bonus gaps do not block the match, but should not be implied in a tailored resume. <a href="${job.page}">[requirements]</a>`,
      next: `<strong>Next action:</strong> ${job.next[0]}. The report fixture demonstrates how the remaining steps would be preserved. <a href="sample/wiki/match-report.md">[report]</a>`
    };
    askAnswer.innerHTML = answers[question];
  }
  askAnswer.hidden = false;
  askState.textContent = answered ? "Answered from this card" : "Unavailable";
  runStatus.textContent = answered ? "The selected match was answered from the bounded resume, opening, and prebuilt report fixture." : "Question unavailable because required resume evidence is missing.";
  if (focus) askAnswer.setAttribute("tabindex", "-1"), askAnswer.focus();
}

runButton.addEventListener("click", () => runMatch());
removeButton.addEventListener("click", () => removeResume());
document.querySelectorAll("[data-mode]").forEach((button) => button.addEventListener("click", () => {
  if (!selectedJob()) return;
  cardMode = button.dataset.mode;
  renderCard();
  runStatus.textContent = `Selected opportunity card changed to ${button.textContent}.`;
  cardContent.querySelector("h2").focus();
}));
document.querySelectorAll("[data-question]").forEach((button) => button.addEventListener("click", () => ask(button.dataset.question)));

const state = new URLSearchParams(location.search).get("state");
if (state) runMatch({ focus: false }).then(() => {
  if (state === "ask") ask("why", { focus: false });
  if (state === "actions") {
    cardMode = "actions";
    renderCard();
  }
  if (state === "blocked") removeResume({ focus: false });
});
