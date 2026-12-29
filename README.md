# DevBeacon

DevBeacon is a zero-build, GitHub Pages–ready radar for exploring open-source activity by geography. It surfaces high-impact repositories, beginner-friendly contribution opportunities, and maintainers who are moving regional open source forward.

![DevBeacon status](https://img.shields.io/badge/GitHub%20Pages-ready-b8f34a?style=flat-square&labelColor=10211a)

## Features

- Global, continent, and searchable country scopes.
- Language filtering populated directly from the loaded dataset.
- Instant keyword search across repositories, issues, and maintainers.
- Ranked repository cards with stars, forks, freshness, and Impact Score.
- Contribution board for open `good first issue` and `help wanted` tasks.
- Maintainer leaderboard with generated SVG profile badges.
- Shareable URL hash state, such as `#scope=country&id=syria&tab=repos`.
- Responsive, keyboard-accessible interface with reduced-motion support.
- Scheduled and manual GitHub Actions data refreshes.

## Run locally

The page fetches local JSON files, so serve the repository instead of opening `index.html` directly from the filesystem.

```bash
npm run serve
```

Then open the URL printed by the server, normally `http://localhost:3000`.

No production build is required. GitHub Pages serves `index.html`, `style.css`, `app.js`, `data/`, and `badges/` directly from the repository root.

## Data model

- `data/index.json` defines the available continents, countries, and public site URL.
- `data/global.json` contains repositories, issues, and maintainers.
- `scripts/update-data.mjs` queries the GitHub public API and regenerates the dataset and SVG badges.
- `scripts/validate-data.mjs` validates geographic references and verifies that every maintainer badge exists.

The committed dataset is intentionally marked with `"isSample": true`, so the UI works immediately after cloning. The first successful workflow run replaces it with live API results and sets `"isSample": false`.

To validate the committed files:

```bash
npm run check-js
npm run validate
```

To regenerate only the SVG badges from the current JSON without calling GitHub:

```bash
npm run generate-badges
```

To refresh all data locally, provide a GitHub token through the environment rather than placing it in a file:

```bash
GITHUB_TOKEN=your_token npm run update-data
```

PowerShell equivalent:

```powershell
$env:GITHUB_TOKEN = "your_token"
npm run update-data
Remove-Item Env:GITHUB_TOKEN
```

## Push, publish, and run the first update

### 1. Push the repository

From the repository root:

```bash
git add .
git commit -m "feat: launch DevBeacon OSS radar"
git push -u origin main
```

The configured remote should be:

```text
https://github.com/SaadRimeh/dev-beacon.git
```

### 2. Enable GitHub Actions write access

This is required because the update workflow commits refreshed JSON and badges back to `main`.

1. Open `https://github.com/SaadRimeh/dev-beacon/settings/actions`.
2. Scroll to **Workflow permissions**.
3. Select **Read and write permissions**.
4. Click **Save**.

The workflow also declares the least-privilege repository permission explicitly:

```yaml
permissions:
  contents: write
```

If `main` has branch protection, allow GitHub Actions to push to the branch or change the workflow to open a pull request instead.

### 3. Enable GitHub Pages

1. Open `https://github.com/SaadRimeh/dev-beacon/settings/pages`.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select the `main` branch and the `/(root)` folder.
4. Click **Save**.
5. Wait for the Pages deployment to finish, then open `https://saadrimeh.github.io/dev-beacon/`.

### 4. Trigger the first data update manually

1. Open `https://github.com/SaadRimeh/dev-beacon/actions/workflows/update-data.yml`.
2. Click **Run workflow**.
3. Keep `main` selected and confirm with **Run workflow**.
4. Open the new workflow run and wait for all steps to turn green.
5. Confirm that the run committed updated `data/global.json` and `badges/` files. The header should then say **Radar updated** instead of **Sample radar**.

After the first run, the workflow refreshes automatically every day at 03:17 UTC. GitHub may delay scheduled workflows during periods of high load; the manual trigger remains available at any time.

## Impact Score

Impact Score is a transparent discovery heuristic, not a statement of developer worth. Repository scores combine stars, forks, open activity, and update freshness. Maintainer scores combine public portfolio size, followers, and the strength of their active repositories. The formula is implemented in `scripts/update-data.mjs` and capped at 100.

## Privacy and API limits

DevBeacon uses only public GitHub profile and repository data. Geographic classification comes from the free-text location field that users choose to publish on GitHub, so it can be incomplete or ambiguous. The updater uses the automatic repository `GITHUB_TOKEN`; no custom secret is required for GitHub Actions.
