import fs from 'node:fs';
import path from 'node:path';

const token = process.env.GITHUB_TOKEN?.trim();
const repo = process.env.GITHUB_REPOSITORY?.trim();
const downloadBaseUrl = (
  process.env.DOWNLOAD_BASE_URL?.trim() || 'https://dl.brandyar.com'
).replace(/\/+$/, '');

if (!token) {
  throw new Error('GITHUB_TOKEN environment variable is required.');
}
if (!repo || !repo.includes('/')) {
  throw new Error('GITHUB_REPOSITORY (owner/repo) environment variable is required.');
}

const tauriConfPath = path.resolve(process.cwd(), 'src-tauri/tauri.conf.json');
const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf-8'));
const cleanVersion = String(tauriConf.version || '1.0.0').trim().replace(/^v/i, '');
const targetTag = `v${cleanVersion}`;

const apiHeaders = {
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'brandyar-desktop-release',
};

async function githubJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      ...apiHeaders,
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`GitHub API ${options.method || 'GET'} ${url} failed (${res.status}): ${body}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

async function downloadAssetText(assetUrl) {
  const first = await fetch(assetUrl, {
    headers: {
      ...apiHeaders,
      Accept: 'application/octet-stream',
    },
    redirect: 'manual',
  });

  if (first.status >= 300 && first.status < 400) {
    const location = first.headers.get('location');
    if (!location) {
      throw new Error(`Asset download redirect missing Location header (${first.status}).`);
    }
    const redirected = await fetch(location, {
      headers: { 'User-Agent': 'brandyar-desktop-release' },
    });
    if (!redirected.ok) {
      const body = await redirected.text().catch(() => '');
      throw new Error(`Asset download redirect failed (${redirected.status}): ${body}`);
    }
    return redirected.text();
  }

  if (!first.ok) {
    const body = await first.text().catch(() => '');
    throw new Error(`Asset download failed (${first.status}): ${body}`);
  }
  return first.text();
}

async function main() {
  const releases = await githubJson(
    `https://api.github.com/repos/${repo}/releases?per_page=25`,
  );

  const release =
    releases.find((r) => r.tag_name === targetTag) ||
    releases.find(
      (r) =>
        typeof r.name === 'string' &&
        r.name.includes(cleanVersion) &&
        Array.isArray(r.assets) &&
        r.assets.some((a) => a.name === 'latest.json'),
    );

  if (!release) {
    throw new Error(
      `Could not find GitHub release for tag ${targetTag} (version ${cleanVersion}).`,
    );
  }

  const latestAsset = (release.assets || []).find((a) => a.name === 'latest.json');
  if (!latestAsset) {
    throw new Error(
      `Release ${release.tag_name || release.id} does not contain a latest.json asset yet.`,
    );
  }

  const rawManifest = await downloadAssetText(latestAsset.url);
  const manifest = JSON.parse(rawManifest);

  const manifestVersion = String(manifest.version || cleanVersion)
    .trim()
    .replace(/^v/i, '');

  if (!manifest.platforms || typeof manifest.platforms !== 'object') {
    throw new Error('Downloaded latest.json is missing the platforms object.');
  }

  for (const [platformKey, entry] of Object.entries(manifest.platforms)) {
    if (!entry || typeof entry !== 'object' || typeof entry.url !== 'string') {
      continue;
    }
    const parsedUrl = new URL(entry.url);
    const filename = parsedUrl.pathname.split('/').filter(Boolean).pop();
    if (!filename) {
      throw new Error(`Unable to extract filename from URL for ${platformKey}: ${entry.url}`);
    }
    entry.url = `${downloadBaseUrl}/${manifestVersion}/${filename}`;
  }

  const rewrittenJson = `${JSON.stringify(manifest, null, 2)}\n`;
  fs.writeFileSync(path.resolve(process.cwd(), 'latest.json'), rewrittenJson, 'utf-8');

  // Replace latest.json asset on the GitHub Release
  await githubJson(
    `https://api.github.com/repos/${repo}/releases/assets/${latestAsset.id}`,
    { method: 'DELETE' },
  );

  const uploadBase = String(release.upload_url || '').replace(/\{.*$/, '');
  if (!uploadBase) {
    throw new Error('Release upload_url is missing.');
  }

  const uploadRes = await fetch(`${uploadBase}?name=latest.json`, {
    method: 'POST',
    headers: {
      ...apiHeaders,
      'Content-Type': 'application/json',
    },
    body: rewrittenJson,
  });

  if (!uploadRes.ok) {
    const body = await uploadRes.text().catch(() => '');
    throw new Error(`Failed to upload rewritten latest.json (${uploadRes.status}): ${body}`);
  }

  console.log(`Updated latest.json for release ${release.tag_name || release.id}:`);
  console.log(rewrittenJson);
}

main().catch((err) => {
  console.error('[rewrite-updater-manifest]', err);
  process.exit(1);
});
