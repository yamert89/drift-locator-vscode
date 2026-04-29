import { defineConfig } from '@vscode/test-cli';

export default defineConfig({
  files: 'out/test/**/*.test.js',
  workspaceFolder: 'src/test/workspace',
  useInstallation: {
    fromPath: '/usr/bin/code',
  },
  launchArgs: ['--disable-gpu'],
});
