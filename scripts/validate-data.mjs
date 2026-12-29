import { access, readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const index = JSON.parse(await readFile(path.join(root, "data", "index.json"), "utf8"));
const data = JSON.parse(await readFile(path.join(root, "data", "global.json"), "utf8"));
const countryIds = new Set(index.countries.map((country) => country.id));
const continentIds = new Set(index.continents.map((continent) => continent.id));
const errors = [];

for (const key of ["repositories", "issues", "maintainers"]) {
  if (!Array.isArray(data[key])) errors.push(`${key} must be an array.`);
}

for (const [collectionName, collection] of Object.entries({
  repositories: data.repositories || [],
  issues: data.issues || [],
  maintainers: data.maintainers || [],
})) {
  collection.forEach((item, indexNumber) => {
    if (!countryIds.has(item.countryId)) errors.push(`${collectionName}[${indexNumber}] has unknown countryId: ${item.countryId}`);
    if (!continentIds.has(item.continentId)) errors.push(`${collectionName}[${indexNumber}] has unknown continentId: ${item.continentId}`);
  });
}

for (const person of data.maintainers || []) {
  try {
    await access(path.join(root, person.badgePath));
  } catch {
    errors.push(`Missing badge for ${person.login}: ${person.badgePath}`);
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log(`Valid dataset: ${data.repositories.length} repositories, ${data.issues.length} issues, ${data.maintainers.length} maintainers.`);
