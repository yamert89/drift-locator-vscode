#!/usr/bin/env node

const { spawnSync } = require('child_process');

const CONFIG = {
  postgres: {
    envName: 'POSTGRES_VERSION',
    listEnvName: 'POSTGRES_VERSIONS',
    defaultVersions: ['13', '14', '15', '16', '17', '18'],
    scriptName: 'test:integration:postgres',
  },
  mysql: {
    envName: 'MYSQL_VERSION',
    listEnvName: 'MYSQL_VERSIONS',
    defaultVersions: ['8.0', '8.4', '9.7'],
    scriptName: 'test:integration:mysql',
  },
  sqlite: {
    envName: 'SQLITE_VERSION',
    listEnvName: 'SQLITE_VERSIONS',
    defaultVersions: ['bundled', '3.54.1'],
    scriptName: 'test:integration:sqlite',
  },
};

function parseVersions(config) {
  const configured = process.env[config.listEnvName];
  if (!configured) {
    return config.defaultVersions;
  }

  const versions = configured
    .split(/[,\s]+/)
    .map((version) => version.trim())
    .filter(Boolean);

  return versions.length > 0 ? versions : config.defaultVersions;
}

function runScript(scriptName, env = {}) {
  const result = spawnSync('npm', ['run', scriptName], {
    stdio: 'inherit',
    env: {
      ...process.env,
      ...env,
    },
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function runEngine(engine) {
  const config = CONFIG[engine];
  for (const version of parseVersions(config)) {
    console.log(`\nRunning ${engine} integration tests against ${engine}:${version}`);
    runScript(config.scriptName, { [config.envName]: version });
  }
}

const target = process.argv[2];

if (target === 'all') {
  runEngine('postgres');
  runEngine('mysql');
  runEngine('sqlite');
} else if (target && CONFIG[target]) {
  runEngine(target);
} else {
  console.error('Usage: node scripts/run-integration-matrix.js <postgres|mysql|sqlite|all>');
  process.exit(1);
}
