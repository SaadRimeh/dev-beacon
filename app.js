const DATA_INDEX_URL = "data/index.json";
const DATASET_URL = "data/global.json";

const state = {
  scope: "global",
  id: "",
  tab: "repos",
  language: "all",
  query: "",
  geoQuery: "",
};

const store = {
  index: null,
  dataset: null,
};

const elements = {
  dataStatus: document.querySelector("#data-status"),
  scopeControl: document.querySelector("#scope-control"),
  scopeButtons: [...document.querySelectorAll(".scope-button")],
  geoField: document.querySelector("#geo-field"),
  geoLabel: document.querySelector("#geo-label"),
  geoInput: document.querySelector("#geo-input"),
  geoOptions: document.querySelector("#geo-options"),
  geoFeedback: document.querySelector("#geo-feedback"),
  languageFilter: document.querySelector("#language-filter"),
  searchInput: document.querySelector("#search-input"),
  tabs: [...document.querySelectorAll(".tab-button")],
  panels: [...document.querySelectorAll(".tab-panel")],
  repoList: document.querySelector("#repo-list"),
  issueList: document.querySelector("#issue-list"),
  maintainerList: document.querySelector("#maintainer-list"),
  reposCount: document.querySelector("#repos-count"),
  issuesCount: document.querySelector("#issues-count"),
  maintainersCount: document.querySelector("#maintainers-count"),
  resultCount: document.querySelector("#result-count"),
  radarCount: document.querySelector("#radar-count"),
  viewHeading: document.querySelector("#view-heading"),
  viewSummary: document.querySelector("#view-summary"),
  emptyState: document.querySelector("#empty-state"),
  clearFilters: document.querySelector("#clear-filters"),
  footerUpdated: document.querySelector("#footer-updated"),
  badgeModal: document.querySelector("#badge-modal"),
  modalClose: document.querySelector("#modal-close"),
  modalTitle: document.querySelector("#modal-title"),
  badgeImage: document.querySelector("#badge-image"),
  badgeSnippet: document.querySelector("#badge-snippet"),
  copyBadge: document.querySelector("#copy-badge"),
  copyStatus: document.querySelector("#copy-status"),
};

const languageColors = {
  JavaScript: "#f1e05a",
  TypeScript: "#68a6f0",
  Python: "#6ec8ff",
  Dart: "#46d1c5",
  Go: "#55d7e8",
  Rust: "#ff9a6a",
  Java: "#ff7f72",
  Kotlin: "#a78bfa",
  Ruby: "#ff6f7d",
  "C++": "#f38bb8",
  C: "#b5b9d5",
  PHP: "#9b9fe8",
  Shell: "#89e051",
  Vue: "#62dca0",
};

function escapeHTML(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function safeURL(value, fallback = "#") {
  try {
    const url = new URL(value, window.location.href);
    if (["http:", "https:"].includes(url.protocol)) return url.href;
  } catch {
    return fallback;
  }
  return fallback;
}

function formatNumber(value = 0) {
  return new Intl.NumberFormat("en", {
    notation: value >= 1000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(value);
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function timeAgo(value) {
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return "recently";
  const days = Math.max(0, Math.round((Date.now() - timestamp) / 86_400_000));
  if (days === 0) return "today";
  if (days === 1) return "1 day ago";
  if (days < 30) return `${days} days ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months} month${months === 1 ? "" : "s"} ago`;
  const years = Math.round(months / 12);
  return `${years} year${years === 1 ? "" : "s"} ago`;
}

function parseHash() {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const requestedScope = params.get("scope");
  const requestedTab = params.get("tab");
  state.scope = ["global", "continent", "country"].includes(requestedScope) ? requestedScope : "global";
  state.id = params.get("id") || "";
  state.tab = ["repos", "issues", "maintainers"].includes(requestedTab) ? requestedTab : "repos";
  state.language = params.get("lang") || "all";
  state.query = params.get("q") || "";
  state.geoQuery = "";
}

function writeHash({ replace = true } = {}) {
  const params = new URLSearchParams();
  params.set("scope", state.scope);
  if (state.scope !== "global" && state.id) params.set("id", state.id);
  params.set("tab", state.tab);
  if (state.language !== "all") params.set("lang", state.language);
  if (state.query) params.set("q", state.query);
  const hash = `#${params.toString()}`;
  if (window.location.hash === hash) return;
  const url = `${window.location.pathname}${window.location.search}${hash}`;
  window.history[replace ? "replaceState" : "pushState"](null, "", url);
}

function currentGeoCollection() {
  if (!store.index || state.scope === "global") return [];
  return state.scope === "continent" ? store.index.continents : store.index.countries;
}

function defaultGeoId() {
  const collection = currentGeoCollection();
  return collection[0]?.id || "";
}

function validateState() {
  if (state.scope === "global") {
    state.id = "";
  } else {
    const collection = currentGeoCollection();
    if (state.geoQuery) {
      state.id = "";
    } else if (!collection.some((item) => item.id === state.id)) {
      state.id = defaultGeoId();
    }
  }

  const languages = availableLanguages();
  if (state.language !== "all" && !languages.includes(state.language)) state.language = "all";
}

function itemInScope(item) {
  if (state.scope === "global") return true;
  if (state.scope === "continent") return item.continentId === state.id;
  return item.countryId === state.id;
}

function availableLanguages() {
  if (!store.dataset) return [];
  const languages = new Set();
  store.dataset.repositories.filter(itemInScope).forEach((repo) => repo.language && languages.add(repo.language));
  store.dataset.issues.filter(itemInScope).forEach((issue) => issue.language && languages.add(issue.language));
  store.dataset.maintainers.filter(itemInScope).forEach((person) => {
    (person.languages || []).forEach((language) => languages.add(language));
  });
  return [...languages].sort((a, b) => a.localeCompare(b));
}

function matchesLanguage(item) {
  if (state.language === "all") return true;
  if (Array.isArray(item.languages)) return item.languages.includes(state.language);
  return item.language === state.language;
}

function matchesQuery(item, fields) {
  const needle = String(state.query || "").trim().toLocaleLowerCase();
  if (!needle) return true;
  return fields.some((field) => {
    const value = item[field];
    if (Array.isArray(value)) return value.join(" ").toLocaleLowerCase().includes(needle);
    return String(value || "").toLocaleLowerCase().includes(needle);
  });
}

function filteredData() {
  if (!store.dataset) return { repositories: [], issues: [], maintainers: [] };

  const repositories = store.dataset.repositories
    .filter(itemInScope)
    .filter(matchesLanguage)
    .filter((repo) => matchesQuery(repo, ["name", "fullName", "description", "owner", "language", "topics", "countryName"]))
    .sort((a, b) => b.impactScore - a.impactScore);

  const issues = store.dataset.issues
    .filter(itemInScope)
    .filter(matchesLanguage)
    .filter((issue) => matchesQuery(issue, ["title", "repository", "language", "labels", "countryName"]))
    .sort((a, b) => b.relevanceScore - a.relevanceScore);

  const maintainers = store.dataset.maintainers
    .filter(itemInScope)
    .filter(matchesLanguage)
    .filter((person) => matchesQuery(person, ["name", "login", "bio", "languages", "countryName"]))
    .sort((a, b) => b.impactScore - a.impactScore);

  return { repositories, issues, maintainers };
}

function currentLocation() {
  if (state.scope === "global") return { id: "global", name: "Global" };
  if (state.geoQuery && !state.id) return { id: "unavailable", name: state.geoQuery };
  return currentGeoCollection().find((item) => item.id === state.id) || { id: "global", name: "Global" };
}

function renderLanguageOptions() {
  const languages = availableLanguages();
  const options = ["<option value=\"all\">All languages</option>"];
  languages.forEach((language) => {
    options.push(`<option value="${escapeHTML(language)}">${escapeHTML(language)}</option>`);
  });
  elements.languageFilter.innerHTML = options.join("");
  elements.languageFilter.value = languages.includes(state.language) ? state.language : "all";
}

function renderControls() {
  elements.scopeButtons.forEach((button) => {
    const active = button.dataset.scope === state.scope;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });

  const hasGeo = state.scope !== "global";
  elements.geoField.classList.toggle("is-hidden", !hasGeo);
  if (hasGeo) {
    const collection = currentGeoCollection();
    const selected = currentLocation();
    const hasUnavailableGeo = Boolean(state.geoQuery && !state.id);
    elements.geoLabel.textContent = state.scope === "continent" ? "Choose continent" : "Choose country";
    elements.geoInput.placeholder = state.scope === "continent" ? "Search continents…" : "Search countries…";
    elements.geoInput.value = hasUnavailableGeo ? state.geoQuery : selected.name;
    elements.geoInput.setAttribute("aria-invalid", String(hasUnavailableGeo));
    elements.geoFeedback.classList.toggle("is-warning", hasUnavailableGeo);
    elements.geoFeedback.textContent = hasUnavailableGeo
      ? `${state.geoQuery} isn't tracked yet. Available: ${collection.map((item) => item.name).join(", ")}.`
      : "";
    elements.geoOptions.innerHTML = collection
      .map((item) => `<option value="${escapeHTML(item.name)}" data-id="${escapeHTML(item.id)}"></option>`)
      .join("");
  }

  elements.searchInput.value = state.query;
  renderLanguageOptions();
}

function repoCard(repo, index) {
  const color = languageColors[repo.language] || "#62dca0";
  return `
    <article class="repo-card">
      <span class="repo-rank" aria-label="Rank ${index + 1}">${String(index + 1).padStart(2, "0")}</span>
      <div class="repo-owner">
        <img class="avatar" src="${safeURL(repo.ownerAvatar)}" alt="" loading="lazy" />
        <span>${escapeHTML(repo.owner)}</span>
      </div>
      <h3><a href="${safeURL(repo.url)}" target="_blank" rel="noreferrer">${escapeHTML(repo.name)}</a></h3>
      <div class="impact-score"><strong>${escapeHTML(repo.impactScore)}</strong><span>impact</span></div>
      <p class="repo-description">${escapeHTML(repo.description || "No description provided.")}</p>
      <div class="repo-footer">
        <span class="language-badge" style="--language-color: ${color}">${escapeHTML(repo.language || "Other")}</span>
        <div class="repo-stats" aria-label="Repository statistics">
          <span title="Stars">★ ${formatNumber(repo.stars)}</span>
          <span title="Forks">⑂ ${formatNumber(repo.forks)}</span>
        </div>
        <span class="repo-updated" title="${formatDate(repo.updatedAt)}">Updated ${timeAgo(repo.updatedAt)}</span>
      </div>
    </article>`;
}

function issueCard(issue) {
  const labels = (issue.labels || []).slice(0, 3).map((label) => `<span class="label-chip">${escapeHTML(label)}</span>`).join("");
  return `
    <article class="issue-card">
      <div>
        <p class="issue-repo">${escapeHTML(issue.repository)}</p>
        <h3>${escapeHTML(issue.title)}</h3>
        <div class="issue-meta">
          ${labels}
          <span class="issue-detail">${escapeHTML(issue.language || "Any language")}</span>
          <span class="issue-detail">${formatNumber(issue.comments)} comments</span>
          <span class="issue-detail">opened ${timeAgo(issue.createdAt)}</span>
        </div>
      </div>
      <a class="contribute-link" href="${safeURL(issue.url)}" target="_blank" rel="noreferrer">View issue</a>
    </article>`;
}

function maintainerCard(person, index) {
  return `
    <article class="maintainer-card">
      <span class="maintainer-rank" aria-label="Rank ${index + 1}">#${index + 1}</span>
      <div class="maintainer-identity">
        <img class="avatar" src="${safeURL(person.avatar)}" alt="" loading="lazy" />
        <div>
          <h3><a href="${safeURL(person.profileUrl)}" target="_blank" rel="noreferrer">${escapeHTML(person.name || person.login)}</a></h3>
          <p>@${escapeHTML(person.login)} · ${escapeHTML((person.languages || []).slice(0, 2).join(" / "))}</p>
        </div>
      </div>
      <div class="maintainer-stats" aria-label="Maintainer statistics">
        <div><strong>${formatNumber(person.followers)}</strong><span>followers</span></div>
        <div><strong>${formatNumber(person.publicRepos)}</strong><span>repos</span></div>
        <div><strong>${person.impactScore}</strong><span>impact</span></div>
      </div>
      <button class="badge-button" type="button" data-badge-login="${escapeHTML(person.login)}">Get Profile Badge</button>
    </article>`;
}

function renderTabs() {
  elements.tabs.forEach((tab) => {
    const active = tab.dataset.tab === state.tab;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
  });

  elements.panels.forEach((panel) => {
    panel.hidden = panel.id !== `panel-${state.tab}`;
  });
}

function render({ replaceHash = true } = {}) {
  if (!store.dataset || !store.index) return;
  validateState();
  renderControls();
  renderTabs();

  const data = filteredData();
  elements.repoList.innerHTML = data.repositories.map(repoCard).join("");
  elements.issueList.innerHTML = data.issues.map(issueCard).join("");
  elements.maintainerList.innerHTML = data.maintainers.map(maintainerCard).join("");

  elements.reposCount.textContent = data.repositories.length;
  elements.issuesCount.textContent = data.issues.length;
  elements.maintainersCount.textContent = data.maintainers.length;

  const selected = data[state.tab === "repos" ? "repositories" : state.tab];
  const activePanel = document.querySelector(`#panel-${state.tab}`);
  const isEmpty = selected.length === 0;
  activePanel.hidden = isEmpty;
  elements.emptyState.classList.toggle("is-hidden", !isEmpty);
  if (state.scope !== "global" && state.geoQuery && !state.id) {
    elements.emptyState.querySelector("h3").textContent = `${state.geoQuery} isn't tracked yet`;
    elements.emptyState.querySelector("p").textContent = `Currently tracking: ${currentGeoCollection().map((item) => item.name).join(", ")}.`;
  } else {
    elements.emptyState.querySelector("h3").textContent = "No signals found";
    elements.emptyState.querySelector("p").textContent = "Try another region, language, or search phrase.";
  }
  elements.resultCount.textContent = `${selected.length} result${selected.length === 1 ? "" : "s"}`;

  const location = currentLocation();
  const scopeText = state.scope === "global" ? "Global" : location.name;
  elements.viewHeading.textContent = `${scopeText} open-source pulse`;
  const summaries = {
    repos: "Repositories ranked by community reach, freshness, and contribution activity.",
    issues: "Open good first issues and help wanted tasks ready for a new contributor.",
    maintainers: "Maintainers ranked by public work, reach, and regional open-source impact.",
  };
  elements.viewSummary.textContent = summaries[state.tab];

  const scopeSignals = store.dataset.repositories.filter(itemInScope).length
    + store.dataset.issues.filter(itemInScope).length
    + store.dataset.maintainers.filter(itemInScope).length;
  elements.radarCount.textContent = formatNumber(scopeSignals);
  writeHash({ replace: replaceHash });
}

function setScope(scope) {
  state.scope = scope;
  state.id = "";
  state.geoQuery = "";
  state.language = "all";
  validateState();
  render();
}

function setTab(tab, { addHistory = true } = {}) {
  state.tab = tab;
  render({ replaceHash: !addHistory });
}

function selectGeoFromInput() {
  const rawValue = elements.geoInput.value;
  const typed = rawValue.trim().toLocaleLowerCase();
  const match = currentGeoCollection().find((item) => item.name.toLocaleLowerCase() === typed || item.id === typed);
  if (match) {
    if (match.id === state.id && !state.geoQuery) return;
    state.id = match.id;
    state.geoQuery = "";
    state.language = "all";
  } else {
    state.id = "";
    state.geoQuery = rawValue;
  }
  render();
}

function openBadgeModal(login) {
  const person = store.dataset.maintainers.find((item) => item.login === login);
  if (!person) return;
  const badgePath = person.badgePath || `badges/${person.countryId}/${person.login}.svg`;
  const siteUrl = String(store.index.siteUrl || "https://saadrimeh.github.io/dev-beacon").replace(/\/$/, "");
  const badgeUrl = `${siteUrl}/${badgePath}`;
  const profileUrl = safeURL(person.profileUrl, `https://github.com/${encodeURIComponent(person.login)}`);
  elements.modalTitle.textContent = `${person.name || person.login}'s DevBeacon badge`;
  elements.badgeImage.src = badgePath;
  elements.badgeImage.alt = `DevBeacon badge for ${person.login}`;
  elements.badgeSnippet.value = `[![OSS Radar Badge](${badgeUrl})](${profileUrl})`;
  elements.copyStatus.textContent = "";
  elements.badgeModal.hidden = false;
  document.body.classList.add("modal-open");
  elements.modalClose.focus();
}

function closeBadgeModal() {
  elements.badgeModal.hidden = true;
  document.body.classList.remove("modal-open");
}

async function copyBadgeSnippet() {
  const text = elements.badgeSnippet.value;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    elements.badgeSnippet.focus();
    elements.badgeSnippet.select();
    document.execCommand("copy");
  }
  elements.copyStatus.textContent = "Markdown copied to your clipboard.";
  elements.copyBadge.querySelector("span").textContent = "Copied";
  window.setTimeout(() => {
    elements.copyBadge.querySelector("span").textContent = "Copy";
  }, 1800);
}

function showLoadingState() {
  const template = document.querySelector("#loading-template");
  elements.repoList.innerHTML = "";
  for (let index = 0; index < 4; index += 1) {
    elements.repoList.append(template.content.cloneNode(true));
  }
}

function bindEvents() {
  elements.scopeControl.addEventListener("click", (event) => {
    const button = event.target.closest("[data-scope]");
    if (!button) return;
    setScope(button.dataset.scope);
  });

  elements.geoInput.addEventListener("input", selectGeoFromInput);
  elements.geoInput.addEventListener("change", selectGeoFromInput);

  elements.languageFilter.addEventListener("change", () => {
    state.language = elements.languageFilter.value;
    render();
  });

  let searchTimer;
  elements.searchInput.addEventListener("input", () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      state.query = elements.searchInput.value;
      render();
    }, 80);
  });

  elements.tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => setTab(tab.dataset.tab));
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      let next = index;
      if (event.key === "ArrowLeft") next = (index - 1 + elements.tabs.length) % elements.tabs.length;
      if (event.key === "ArrowRight") next = (index + 1) % elements.tabs.length;
      if (event.key === "Home") next = 0;
      if (event.key === "End") next = elements.tabs.length - 1;
      elements.tabs[next].focus();
      setTab(elements.tabs[next].dataset.tab);
    });
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const isTyping = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
    if (event.key === "/" && !isTyping) {
      event.preventDefault();
      elements.searchInput.focus();
    }
    if (event.key === "Escape" && !elements.badgeModal.hidden) closeBadgeModal();
  });

  elements.maintainerList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-badge-login]");
    if (button) openBadgeModal(button.dataset.badgeLogin);
  });

  elements.modalClose.addEventListener("click", closeBadgeModal);
  elements.badgeModal.addEventListener("click", (event) => {
    if (event.target === elements.badgeModal) closeBadgeModal();
  });
  elements.copyBadge.addEventListener("click", copyBadgeSnippet);

  elements.clearFilters.addEventListener("click", () => {
    state.language = "all";
    state.query = "";
    render();
  });

  window.addEventListener("hashchange", () => {
    parseHash();
    validateState();
    render();
  });
}

async function initialize() {
  parseHash();
  bindEvents();
  showLoadingState();

  try {
    const [indexResponse, datasetResponse] = await Promise.all([
      fetch(DATA_INDEX_URL),
      fetch(DATASET_URL),
    ]);
    if (!indexResponse.ok || !datasetResponse.ok) throw new Error("The data files could not be loaded.");
    [store.index, store.dataset] = await Promise.all([indexResponse.json(), datasetResponse.json()]);
    validateState();
    const dataLabel = store.dataset.isSample ? "Sample radar" : "Radar updated";
    elements.dataStatus.innerHTML = `<span class="status-dot" aria-hidden="true"></span> ${dataLabel} · ${formatDate(store.dataset.generatedAt)}`;
    elements.footerUpdated.textContent = `${store.dataset.isSample ? "Sample data" : "Updated"} · ${formatDate(store.dataset.generatedAt)}`;
    render();
  } catch (error) {
    console.error(error);
    elements.dataStatus.classList.add("is-error");
    elements.dataStatus.innerHTML = '<span class="status-dot" aria-hidden="true"></span> Data unavailable';
    elements.repoList.innerHTML = "";
    elements.emptyState.classList.remove("is-hidden");
    elements.emptyState.querySelector("h3").textContent = "The radar is temporarily offline";
    elements.emptyState.querySelector("p").textContent = "Serve this folder through a local web server or try again shortly.";
  }
}

initialize();
