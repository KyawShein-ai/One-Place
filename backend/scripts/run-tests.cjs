const { spawnSync } = require('node:child_process');

const args = process.argv.slice(2).filter((arg) => arg !== '--runInBand');
const result = spawnSync(
  process.execPath,
  [require.resolve('vitest/vitest.mjs'), 'run', ...args],
  {
    stdio: 'inherit',
    env: process.env,
  },
);

if (result.error) {
  throw result.error;
}

process.exit(result.status ?? 1);
