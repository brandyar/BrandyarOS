#!/usr/bin/env node
/**
 * Builds the Brandyar Desktop Node/Bun sidecar server + copies PGlite WASM assets
 * into src-tauri/binaries/brandyar-server-<target-triple>[.exe] for Tauri v2 bundling.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist-desktop');
const tauriBinDir = path.join(rootDir, 'src-tauri', 'binaries');

function detectTargetTriple() {
  if (process.env.TAURI_TARGET_TRIPLE) {
    return process.env.TAURI_TARGET_TRIPLE.trim();
  }
  try {
    const rustcVv = execSync('rustc -vV', { encoding: 'utf-8' });
    const match = rustcVv.match(/^host:\s*(.+)$/m);
    if (match?.[1]) return match[1].trim();
  } catch {
    // Fallback to Node platform/arch mapping when rustc is not installed in web container
  }
  const platform = process.platform;
  const arch = process.arch;
  if (platform === 'win32') {
    return arch === 'arm64'
      ? 'aarch64-pc-windows-msvc'
      : 'x86_64-pc-windows-msvc';
  }
  if (platform === 'darwin') {
    return arch === 'arm64' ? 'aarch64-apple-darwin' : 'x86_64-apple-darwin';
  }
  return arch === 'arm64'
    ? 'aarch64-unknown-linux-gnu'
    : 'x86_64-unknown-linux-gnu';
}

function mapTripleToBunTarget(triple) {
  switch (triple) {
    case 'x86_64-pc-windows-msvc':
      return 'bun-windows-x64';
    case 'aarch64-apple-darwin':
      return 'bun-darwin-arm64';
    case 'x86_64-apple-darwin':
      return 'bun-darwin-x64';
    case 'aarch64-unknown-linux-gnu':
      return 'bun-linux-arm64';
    case 'x86_64-unknown-linux-gnu':
      return 'bun-linux-x64';
    default:
      return null;
  }
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(tauriBinDir, { recursive: true });

  const bakedLicensePublicKey = (process.env.BRANDYAR_LICENSE_PUBLIC_KEY || '').trim();
  if (bakedLicensePublicKey && /PRIVATE\s+KEY/i.test(bakedLicensePublicKey)) {
    throw new Error(
      '[desktop-build] SECURITY ABORT: BRANDYAR_LICENSE_PUBLIC_KEY must contain ONLY a public key, never a private key!',
    );
  }
  if (bakedLicensePublicKey) {
    console.log('[desktop-build] Embedding BRANDYAR_LICENSE_PUBLIC_KEY into desktop sidecar for offline license verification.');
  } else {
    console.warn('[desktop-build] WARNING: BRANDYAR_LICENSE_PUBLIC_KEY is not set; desktop build will not verify production BYL1 offline licenses unless provided at runtime.');
  }

  console.log('[desktop-build] Bundling Brandyar server via esbuild...');
  const bundlePath = path.join(outDir, 'brandyar-server.mjs');
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'server.ts')],
    outfile: bundlePath,
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    sourcemap: false,
    define: {
      'process.env.NODE_ENV': '"production"',
      'globalThis.__BRANDYAR_BAKED_LICENSE_PUBLIC_KEY__': JSON.stringify(bakedLicensePublicKey),
    },
    external: ['vite', '@electric-sql/pglite', 'pg-native'],
    banner: {
      js: `import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);`,
    },
  });

  // Copy required PGlite runtime WASM & filesystem data bundle for Tauri resources
  const pgliteDist = path.join(
    rootDir,
    'node_modules',
    '@electric-sql',
    'pglite',
    'dist',
  );
  const pgliteOutDir = path.join(outDir, 'pglite');
  fs.mkdirSync(pgliteOutDir, { recursive: true });
  for (const fileName of ['pglite.wasm', 'initdb.wasm', 'pglite.data']) {
    const srcFile = path.join(pgliteDist, fileName);
    if (fs.existsSync(srcFile)) {
      fs.copyFileSync(srcFile, path.join(pgliteOutDir, fileName));
    }
  }
  console.log('[desktop-build] Copied embedded PGlite WASM/data assets into dist-desktop/pglite');

  // Copy compiled frontend dist/ so Tauri bundles it as an offline resource
  const frontendDist = path.join(rootDir, 'dist');
  const frontendOutDir = path.join(outDir, 'dist');
  fs.rmSync(frontendOutDir, { recursive: true, force: true });
  if (fs.existsSync(frontendDist)) {
    fs.cpSync(frontendDist, frontendOutDir, { recursive: true, force: true });
  } else {
    fs.mkdirSync(frontendOutDir, { recursive: true });
  }

  const triple = detectTargetTriple();
  const isWindows = triple.includes('windows');
  const sidecarPath = path.join(
    tauriBinDir,
    `brandyar-server-${triple}${isWindows ? '.exe' : ''}`,
  );

  // If Bun is available, compile a self-contained native sidecar binary for Tauri
  let hasBun = false;
  try {
    execSync('bun --version', { stdio: 'ignore' });
    hasBun = true;
  } catch {
    hasBun = false;
  }

  const skipBun =
    process.env.BRANDYAR_SKIP_BUN_COMPILE === 'true' ||
    process.env.BRANDYAR_SKIP_BUN_COMPILE === '1';

  if (hasBun && !skipBun) {
    const bunTarget = mapTripleToBunTarget(triple);
    const targetFlag = bunTarget ? `--target=${bunTarget}` : '';
    console.log(
      `[desktop-build] Compiling native sidecar binary for ${triple} (${bunTarget || 'host'}) via bun...`,
    );
    execSync(
      `bun build "${bundlePath}" --compile ${targetFlag} --external vite --external pg-native --outfile "${sidecarPath}"`,
      { stdio: 'inherit', cwd: rootDir },
    );
    if (!isWindows) {
      fs.chmodSync(sidecarPath, 0o755);
    }
    if (process.platform === 'darwin' && triple.includes('apple-darwin')) {
      console.log(`[desktop-build] Re-signing macOS sidecar binary for Apple Silicon compatibility...`);
      try {
        execSync(`codesign --remove-signature "${sidecarPath}"`, {
          stdio: 'ignore',
        });
      } catch {
        // Ignore if no prior signature exists
      }
      const entitlementsPath = path.join(rootDir, 'src-tauri', 'entitlements.plist');
      const entFlag = fs.existsSync(entitlementsPath)
        ? `--entitlements "${entitlementsPath}"`
        : '';
      execSync(`codesign --force --sign - ${entFlag} "${sidecarPath}"`, {
        stdio: 'inherit',
      });
      execSync(`codesign --verify --verbose=2 "${sidecarPath}"`, {
        stdio: 'inherit',
      });
    }
    console.log(`[desktop-build] Ready: ${sidecarPath}`);
  } else {
    const launcher = isWindows
      ? `@echo off\r\nnode "${bundlePath}" %*\r\n`
      : `#!/usr/bin/env bash\nexec node "${bundlePath}" "$@"\n`;
    fs.writeFileSync(sidecarPath, launcher, 'utf-8');
    if (!isWindows) {
      fs.chmodSync(sidecarPath, 0o755);
    }
    console.log(`[desktop-build] Generated Node launcher sidecar: ${sidecarPath}`);
  }
}

main().catch((err) => {
  console.error('[desktop-build] Failed:', err);
  process.exit(1);
});
