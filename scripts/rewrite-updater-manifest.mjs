import fs from 'node:fs';
import path from 'node:path';

const token = process.env.GITHUB_TOKEN?.trim();
const repo = process.env.GITHUB_REPOSITORY?.trim();
const downloadBaseUrl = (
  process.env.DOWNLOAD_BASE_URL?.trim() || 'https://dl.brandyar.com'
).replace(/\/+$/, '');
const releaseBodyDefault =
  process.env.RELEASE_NOTES?.trim() ||
  'Signed Brandyar Desktop release with offline PostgreSQL (PGlite), 3-user LAN mode, and automatic updates.';
const isPrepareMode = process.argv.includes('--prepare');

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
const releaseName = `Brandyar Desktop ${targetTag}`;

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

async function findTargetRelease() {
  const releases = await githubJson(
    `https://api.github.com/repos/${repo}/releases?per_page=30`,
  );

  const matching = releases.filter(
    (r) =>
      r.tag_name === targetTag ||
      (typeof r.name === 'string' && r.name.includes(cleanVersion)),
  );

  if (matching.length === 0) return null;

  // Prefer exact tag_name match with the most uploaded assets
  matching.sort((a, b) => {
    const exactDiff =
      Number(b.tag_name === targetTag) - Number(a.tag_name === targetTag);
    if (exactDiff !== 0) return exactDiff;
    return (b.assets?.length || 0) - (a.assets?.length || 0);
  });

  return matching[0];
}

async function prepareRelease() {
  const existing = await findTargetRelease();
  if (existing) {
    console.log(
      `Using existing GitHub release #${existing.id} (${existing.tag_name}, draft=${existing.draft}).`,
    );
    return;
  }

  const created = await githubJson(
    `https://api.github.com/repos/${repo}/releases`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag_name: targetTag,
        name: releaseName,
        body: releaseBodyDefault,
        draft: true,
        prerelease: false,
      }),
    },
  );

  console.log(
    `Created single draft release #${created.id} for ${targetTag} before matrix builds.`,
  );
}

function detectArch(filename) {
  const lower = filename.toLowerCase();
  if (lower.includes('aarch64') || lower.includes('arm64')) {
    return 'aarch64';
  }
  if (lower.includes('universal')) {
    return 'universal';
  }
  if (lower.includes('i686') || lower.includes('x86.') || lower.includes('_x86_')) {
    return 'i686';
  }
  if (
    lower.includes('x86_64') ||
    lower.includes('x64') ||
    lower.includes('amd64')
  ) {
    return 'x86_64';
  }
  return 'x86_64';
}

function resolvePlatformEntries(filename) {
  const lower = filename.toLowerCase();
  const arch = detectArch(filename);

  // macOS updater tarball (.app.tar.gz)
  if (lower.endsWith('.app.tar.gz')) {
    if (arch === 'universal') {
      return [
        { key: 'darwin-aarch64', priority: 1 },
        { key: 'darwin-x86_64', priority: 1 },
      ];
    }
    return [{ key: `darwin-${arch}`, priority: 2 }];
  }

  // Windows NSIS setup (.exe) — preferred default for windows-<arch>
  if (lower.endsWith('.exe')) {
    return [
      { key: `windows-${arch}-nsis`, priority: 2 },
      { key: `windows-${arch}`, priority: 2 },
    ];
  }

  // Windows MSI (.msi) — always exposed under -msi, fallback for windows-<arch>
  if (lower.endsWith('.msi')) {
    return [
      { key: `windows-${arch}-msi`, priority: 2 },
      { key: `windows-${arch}`, priority: 1 },
    ];
  }

  // Linux AppImage (.AppImage or .AppImage.tar.gz)
  if (lower.endsWith('.appimage') || lower.endsWith('.appimage.tar.gz')) {
    return [
      { key: `linux-${arch}`, priority: 2 },
      { key: `linux-${arch}-appimage`, priority: 2 },
    ];
  }

  // Linux Debian (.deb) / RPM (.rpm) if signed
  if (lower.endsWith('.deb')) {
    return [{ key: `linux-${arch}-deb`, priority: 1 }];
  }
  if (lower.endsWith('.rpm')) {
    return [{ key: `linux-${arch}-rpm`, priority: 1 }];
  }

  return [];
}

async function buildAndUploadManifest() {
  const release = await findTargetRelease();
  if (!release) {
    throw new Error(
      `Could not find GitHub release for tag ${targetTag} (version ${cleanVersion}).`,
    );
  }

  // Fetch full asset list (up to 100 assets)
  const assets = await githubJson(
    `https://api.github.com/repos/${repo}/releases/${release.id}/assets?per_page=100`,
  );

  const assetByName = new Map(assets.map((a) => [a.name, a]));
  const sigAssets = assets.filter((a) => a.name.endsWith('.sig'));

  if (sigAssets.length === 0) {
    throw new Error(
      `Release ${release.tag_name || release.id} contains no .sig updater signature assets.`,
    );
  }

  const platformPriorities = new Map();
  const platforms = {};

  for (const sigAsset of sigAssets) {
    const bundleName = sigAsset.name.slice(0, -4);
    const bundleAsset = assetByName.get(bundleName);
    if (!bundleAsset) {
      console.warn(`Skipping orphan signature without matching bundle: ${sigAsset.name}`);
      continue;
    }

    const targets = resolvePlatformEntries(bundleName);
    if (targets.length === 0) {
      console.warn(`Skipping unrecognized signed asset: ${bundleName}`);
      continue;
    }

    const signature = (await downloadAssetText(sigAsset.url)).trim();
    if (!signature) {
      console.warn(`Skipping empty signature file: ${sigAsset.name}`);
      continue;
    }

    const downloadUrl = `${downloadBaseUrl}/${cleanVersion}/${encodeURIComponent(bundleName)}`;

    for (const target of targets) {
      const existingPriority = platformPriorities.get(target.key) ?? -1;
      if (target.priority > existingPriority) {
        platformPriorities.set(target.key, target.priority);
        platforms[target.key] = {
          signature,
          url: downloadUrl,
        };
      }
    }
  }

  const sortedPlatforms = Object.fromEntries(
    Object.entries(platforms).sort(([a], [b]) => a.localeCompare(b)),
  );

  if (Object.keys(sortedPlatforms).length === 0) {
    throw new Error(
      `No valid updater platforms could be assembled from release ${release.tag_name || release.id}.`,
    );
  }

  const manifest = {
    version: cleanVersion,
    notes: (typeof release.body === 'string' && release.body.trim()) || releaseBodyDefault,
    pub_date: new Date().toISOString(),
    platforms: sortedPlatforms,
  };

  const manifestJson = `${JSON.stringify(manifest, null, 2)}\n`;
  fs.writeFileSync(path.resolve(process.cwd(), 'latest.json'), manifestJson, 'utf-8');

  // Remove any pre-existing latest.json on the release before uploading the clean combined manifest
  const existingLatest = assets.find((a) => a.name === 'latest.json');
  if (existingLatest) {
    const delRes = await fetch(
      `https://api.github.com/repos/${repo}/releases/assets/${existingLatest.id}`,
      { method: 'DELETE', headers: apiHeaders },
    );
    if (!delRes.ok && delRes.status !== 404) {
      const body = await delRes.text().catch(() => '');
      throw new Error(`Failed to remove previous latest.json (${delRes.status}): ${body}`);
    }
  }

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
    body: manifestJson,
  });

  if (!uploadRes.ok) {
    const body = await uploadRes.text().catch(() => '');
    throw new Error(`Failed to upload latest.json (${uploadRes.status}): ${body}`);
  }

  console.log(
    `Generated and uploaded latest.json for ${release.tag_name || release.id} with ${Object.keys(sortedPlatforms).length} platform entries:`,
  );
  console.log(manifestJson);
}

async function main() {
  if (isPrepareMode) {
    await prepareRelease();
    return;
  }
  await buildAndUploadManifest();
}

main().catch((err) => {
  console.error('[rewrite-updater-manifest]', err);
  process.exit(1);
});
