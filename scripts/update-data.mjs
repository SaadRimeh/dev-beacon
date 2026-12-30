import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const rootDirectory = path.resolve(scriptDirectory, "..");
const dataDirectory = path.join(rootDirectory, "data");
const badgesDirectory = path.join(rootDirectory, "badges");
const indexPath = path.join(dataDirectory, "index.json");
const datasetPath = path.join(dataDirectory, "global.json");
const token = process.env.GITHUB_TOKEN;
const badgeOnly = process.argv.includes("--badges-only");
const usersPerCountry = Number.parseInt(process.env.USERS_PER_COUNTRY || "3", 10);
const repositoriesPerUser = Number.parseInt(process.env.REPOS_PER_USER || "2", 10);
const apiRoot = "https://api.github.com";

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function xmlEscape(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function normalizeLanguage(language) {
  return language || "Other";
}

function calculateRepoImpact(repository) {
  const updated = new Date(repository.lastCommitAt || repository.pushed_at || repository.updated_at).getTime();
  const ageInDays = Math.max(0, (Date.now() - updated) / 86_400_000);
  const freshness = Math.max(0, 20 - Math.log10(ageInDays + 1) * 8);
  const reach = Math.log10((repository.stargazers_count || 0) + 1) * 15;
  const collaboration = Math.log10((repository.forks_count || 0) + 1) * 10;
  const issueActivity = Math.log10((repository.open_issues_count || 0) + 1) * 4;
  return Math.round(clamp(20 + reach + collaboration + issueActivity + freshness, 1, 100));
}

function profileLocationIsPlausible(profile, country) {
  const location = String(profile.location || "").toLocaleLowerCase();
  const exclusions = country.excludeLocationPatterns || [];
  return !exclusions.some((pattern) => location.includes(String(pattern).toLocaleLowerCase()));
}

async function latestCommitDate(repository) {
  try {
    const branch = encodeURIComponent(repository.default_branch || "HEAD");
    const commits = await github(`/repos/${repository.full_name}/commits?sha=${branch}&per_page=1`);
    return commits[0]?.commit?.committer?.date
      || commits[0]?.commit?.author?.date
      || repository.pushed_at
      || repository.updated_at;
  } catch (error) {
    console.warn(`Could not read the latest commit for ${repository.full_name}: ${error.message}`);
    return repository.pushed_at || repository.updated_at;
  }
}

function calculateMaintainerImpact(profile, repositories) {
  const followers = Math.log10((profile.followers || 0) + 1) * 18;
  const portfolio = Math.log10((profile.public_repos || 0) + 1) * 11;
  const repoSignal = repositories.length
    ? repositories.reduce((sum, repository) => sum + calculateRepoImpact(repository), 0) / repositories.length * 0.45
    : 0;
  return Math.round(clamp(15 + followers + portfolio + repoSignal, 1, 100));
}

function issueRelevance(issue) {
  const labelBonus = issue.labels.some((label) => String(label.name || label).toLowerCase() === "good first issue") ? 12 : 6;
  const engagement = Math.log10((issue.comments || 0) + 1) * 8;
  const created = new Date(issue.created_at).getTime();
  const ageInDays = Math.max(0, (Date.now() - created) / 86_400_000);
  const freshness = Math.max(0, 20 - Math.log10(ageInDays + 1) * 7);
  return Math.round(clamp(55 + labelBonus + engagement + freshness, 1, 100));
}

async function github(endpoint, { search = false } = {}) {
  const response = await fetch(`${apiRoot}${endpoint}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "dev-beacon-data-radar",
    },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub API ${response.status} for ${endpoint}: ${body.slice(0, 300)}`);
  }

  const remaining = response.headers.get("x-ratelimit-remaining");
  if (remaining === "0") {
    const resetAt = Number(response.headers.get("x-ratelimit-reset")) * 1000;
    throw new Error(`GitHub API rate limit exhausted. It resets at ${new Date(resetAt).toISOString()}.`);
  }

  if (search) await new Promise((resolve) => setTimeout(resolve, 1200));
  return response.json();
}

async function collectCountry(country, continentId) {
  console.log(`Scanning ${country.name}…`);
  const query = encodeURIComponent(`location:"${country.query || country.name}" type:user repos:>1`);
  const candidatePoolSize = Math.min(Math.max(usersPerCountry * 4, usersPerCountry), 100);
  const search = await github(`/search/users?q=${query}&sort=followers&order=desc&per_page=${candidatePoolSize}`, { search: true });
  const maintainers = [];
  const repositories = [];
  const repositoryNames = new Set();

  for (const candidate of search.items || []) {
    if (maintainers.length >= usersPerCountry) break;
    const [profile, userRepositories] = await Promise.all([
      github(`/users/${encodeURIComponent(candidate.login)}`),
      github(`/users/${encodeURIComponent(candidate.login)}/repos?sort=updated&direction=desc&per_page=30&type=owner`),
    ]);

    if (!profileLocationIsPlausible(profile, country)) {
      console.log(`Skipping ${profile.login}: location "${profile.location || "unknown"}" does not match ${country.name}.`);
      continue;
    }

    const candidateRepositories = userRepositories
      .filter((repository) => !repository.fork && !repository.archived && repository.size > 0)
      .sort((left, right) => new Date(right.pushed_at || right.updated_at).getTime() - new Date(left.pushed_at || left.updated_at).getTime())
      .slice(0, Math.max(repositoriesPerUser * 4, 8));
    const eligibleRepositories = await Promise.all(candidateRepositories
      .map(async (repository) => ({
        ...repository,
        lastCommitAt: await latestCommitDate(repository),
      })));
    eligibleRepositories.sort((left, right) => {
        const leftScore = calculateRepoImpact(left);
        const rightScore = calculateRepoImpact(right);
        return rightScore - leftScore;
      });
    const rankedRepositories = eligibleRepositories
      .slice(0, repositoriesPerUser);

    const languages = [...new Set(rankedRepositories.map((repository) => normalizeLanguage(repository.language)))].slice(0, 4);
    maintainers.push({
      login: profile.login,
      name: profile.name || profile.login,
      avatar: profile.avatar_url,
      profileUrl: profile.html_url,
      bio: profile.bio || "Open-source maintainer",
      followers: profile.followers || 0,
      publicRepos: profile.public_repos || 0,
      impactScore: calculateMaintainerImpact(profile, rankedRepositories),
      languages,
      continentId,
      countryId: country.id,
      countryName: country.name,
      badgePath: `badges/${country.id}/${profile.login}.svg`,
    });

    for (const repository of rankedRepositories) {
      if (repositoryNames.has(repository.full_name)) continue;
      repositoryNames.add(repository.full_name);
      repositories.push({
        name: repository.name,
        fullName: repository.full_name,
        owner: repository.owner.login,
        ownerAvatar: repository.owner.avatar_url,
        description: repository.description || "No description provided.",
        url: repository.html_url,
        stars: repository.stargazers_count || 0,
        forks: repository.forks_count || 0,
        language: normalizeLanguage(repository.language),
        topics: repository.topics || [],
        updatedAt: repository.lastCommitAt || repository.pushed_at || repository.updated_at,
        impactScore: calculateRepoImpact(repository),
        continentId,
        countryId: country.id,
        countryName: country.name,
      });
    }
  }

  const issues = [];
  for (const repository of repositories.slice(0, 8)) {
    // GitHub REST paths require the owner/repository slash to remain a path separator.
    const openIssues = await github(`/repos/${repository.fullName}/issues?state=open&sort=created&direction=desc&per_page=30`);
    for (const issue of openIssues || []) {
      if (issue.pull_request) continue;
      const labels = (issue.labels || []).map((label) => label.name || String(label));
      const normalizedLabels = labels.map((label) => label.toLowerCase());
      if (!normalizedLabels.includes("good first issue") && !normalizedLabels.includes("help wanted")) continue;
      issues.push({
        repository: repository.fullName,
        title: issue.title,
        url: issue.html_url,
        labels,
        language: repository.language,
        comments: issue.comments || 0,
        createdAt: issue.created_at,
        relevanceScore: issueRelevance({ ...issue, labels }),
        continentId,
        countryId: country.id,
        countryName: country.name,
      });
    }
  }

  return { maintainers, repositories, issues };
}

function badgeSVG(person) {
  const name = xmlEscape(person.login);
  const country = xmlEscape(person.countryName);
  const score = xmlEscape(person.impactScore);
  const nameWidth = clamp(name.length * 7 + 92, 168, 250);
  const totalWidth = nameWidth + 126;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="34" role="img" aria-label="${name}: DevBeacon impact ${score}">
  <title>${name}: DevBeacon impact ${score}</title>
  <defs>
    <linearGradient id="bg" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#12251d"/>
      <stop offset="1" stop-color="#09140f"/>
    </linearGradient>
    <clipPath id="clip"><rect width="${totalWidth}" height="34" rx="7"/></clipPath>
  </defs>
  <g clip-path="url(#clip)">
    <rect width="${totalWidth}" height="34" fill="url(#bg)"/>
    <rect x="${nameWidth}" width="126" height="34" fill="#b8f34a"/>
    <rect width="${totalWidth}" height="34" fill="none" stroke="#315544"/>
  </g>
  <g fill="#b8f34a">
    <rect x="11" y="11" width="3" height="12" rx="1.5" opacity=".55"/>
    <rect x="17" y="8" width="3" height="15" rx="1.5" opacity=".8"/>
    <rect x="23" y="5" width="3" height="18" rx="1.5"/>
  </g>
  <text x="34" y="15" fill="#eef7f2" font-family="Verdana,DejaVu Sans,sans-serif" font-size="10" font-weight="700">${name}</text>
  <text x="34" y="26" fill="#91a79c" font-family="Verdana,DejaVu Sans,sans-serif" font-size="8">${country} · DevBeacon</text>
  <text x="${nameWidth + 12}" y="14" fill="#13200f" font-family="Verdana,DejaVu Sans,sans-serif" font-size="8" font-weight="700">IMPACT SCORE</text>
  <text x="${nameWidth + 93}" y="24" fill="#13200f" font-family="Verdana,DejaVu Sans,sans-serif" font-size="17" font-weight="700">${score}</text>
</svg>
`;
}

async function generateBadges(maintainers) {
  for (const person of maintainers) {
    const countryDirectory = path.join(badgesDirectory, person.countryId);
    await mkdir(countryDirectory, { recursive: true });
    await writeFile(path.join(countryDirectory, `${person.login}.svg`), badgeSVG(person), "utf8");
  }
}

async function main() {
  if (badgeOnly) {
    const dataset = JSON.parse(await readFile(datasetPath, "utf8"));
    await generateBadges(dataset.maintainers || []);
    console.log(`Generated ${dataset.maintainers?.length || 0} badges from the existing dataset.`);
    return;
  }

  if (!token) throw new Error("GITHUB_TOKEN is required. Use --badges-only to regenerate badges without API access.");
  const index = JSON.parse(await readFile(indexPath, "utf8"));
  const continentByCountry = new Map(index.countries.map((country) => [country.id, country.continentId]));
  const combined = { maintainers: [], repositories: [], issues: [] };

  for (const country of index.countries) {
    const result = await collectCountry(country, continentByCountry.get(country.id));
    combined.maintainers.push(...result.maintainers);
    combined.repositories.push(...result.repositories);
    combined.issues.push(...result.issues);
  }

  combined.repositories.sort((left, right) => right.impactScore - left.impactScore);
  combined.issues.sort((left, right) => right.relevanceScore - left.relevanceScore);
  combined.maintainers.sort((left, right) => right.impactScore - left.impactScore);

  const dataset = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    isSample: false,
    repositories: combined.repositories,
    issues: combined.issues,
    maintainers: combined.maintainers,
  };

  await writeFile(datasetPath, `${JSON.stringify(dataset, null, 2)}\n`, "utf8");
  await generateBadges(dataset.maintainers);
  console.log(`Updated ${dataset.repositories.length} repositories, ${dataset.issues.length} issues, and ${dataset.maintainers.length} maintainers.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
