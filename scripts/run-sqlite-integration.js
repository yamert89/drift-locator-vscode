#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');

function runNode(script, args, options = {}) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: root,
    stdio: 'inherit',
    ...options,
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(
      `${path.basename(script)} exited with status ${result.status ?? result.signal}`
    );
  }
}

async function main() {
  const version = process.env.SQLITE_VERSION || 'bundled';
  let directory;
  const env = { ...process.env };
  // A direct run must use the installed driver unless a version is requested here.
  delete env.SQLITE3_TEST_MODULE;
  delete env.SQLITE_EXPECTED_VERSION;

  try {
    if (version !== 'bundled') {
      if (!/^3\.\d{1,2}\.\d{1,2}$/.test(version)) {
        throw new Error(`Invalid SQLite version: ${version}. Use bundled or 3.x.y.`);
      }

      const [, minor, patch] = version.split('.').map(Number);
      const archiveVersion = String(3000000 + minor * 10000 + patch * 100);
      // SQLite 3.54.1 was released in 2026. Add release years here for future entries.
      const releaseYears = { '3.54.1': 2026 };
      const year = releaseYears[version];
      if (!year) {
        throw new Error(`Add the release year for SQLite ${version} before running it.`);
      }

      const cache = path.join(root, 'node_modules', '.cache');
      fs.mkdirSync(cache, { recursive: true });
      directory = fs.mkdtempSync(path.join(cache, 'drift-sqlite-'));
      const installed = path.dirname(require.resolve('sqlite3/package.json'));
      for (const entry of ['package.json', 'binding.gyp', 'lib', 'src', 'deps']) {
        fs.cpSync(path.join(installed, entry), path.join(directory, entry), { recursive: true });
      }

      const url = `https://www.sqlite.org/${year}/sqlite-autoconf-${archiveVersion}.tar.gz`;
      console.log(`Building the test driver with SQLite ${version} from ${url}`);
      const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
      if (!response.ok) {
        throw new Error(`SQLite download failed: ${response.status} ${response.statusText}`);
      }
      fs.writeFileSync(
        path.join(directory, 'deps', `sqlite-autoconf-${archiveVersion}.tar.gz`),
        Buffer.from(await response.arrayBuffer())
      );

      const args = ['rebuild', `--sqlite_version=${archiveVersion}`, '--napi_build_version=6'];
      // Reuse local headers when available; otherwise node-gyp downloads matching headers.
      if (process.env.npm_config_nodedir) {
        args.push(`--nodedir=${process.env.npm_config_nodedir}`);
      } else if (process.platform === 'linux' && fs.existsSync('/usr/include/node/node.h')) {
        args.push('--nodedir=/usr');
      }
      runNode(require.resolve('node-gyp/bin/node-gyp.js'), args, { cwd: directory });
      env.SQLITE3_TEST_MODULE = path.join(directory, 'lib', 'sqlite3.js');
      env.SQLITE_EXPECTED_VERSION = version;
    }

    runNode(
      require.resolve('jest/bin/jest'),
      ['--runInBand', 'src/db/sqlite/sqliteSchemaProvider.test.ts'],
      { env }
    );
  } finally {
    if (directory) {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
