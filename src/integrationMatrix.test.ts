import * as fs from 'fs';
import * as path from 'path';
import * as vm from 'vm';

const script = fs.readFileSync(
  path.resolve(__dirname, '../scripts/run-integration-matrix.js'),
  'utf8'
);

function runMatrix(target: string, env: Record<string, string> = {}, failure?: number) {
  const spawnSync = jest.fn().mockReturnValue({ status: failure ?? 0 });
  const exit = jest.fn((status: number) => {
    throw new Error(`Exit ${status}`);
  });
  const execute = () =>
    vm.runInNewContext(script, {
      require: () => ({ spawnSync }),
      process: { argv: ['node', 'run-integration-matrix.js', target], env, exit },
      console: { log: jest.fn(), error: jest.fn() },
    });
  return { spawnSync, execute };
}

describe('integration version matrix', () => {
  it('tests both the installed SQLite runtime and SQLite 3.54.1 by default', () => {
    const { spawnSync, execute } = runMatrix('sqlite');
    execute();

    expect(spawnSync.mock.calls.map((call) => call[2].env.SQLITE_VERSION)).toEqual([
      'bundled',
      '3.54.1',
    ]);
    expect(spawnSync).toHaveBeenCalledWith(
      'npm',
      ['run', 'test:integration:sqlite'],
      expect.objectContaining({ env: { SQLITE_VERSION: '3.54.1' } })
    );
  });

  it('allows selecting SQLite versions without changing the defaults', () => {
    const { spawnSync, execute } = runMatrix('sqlite', {
      SQLITE_VERSIONS: '3.54.1, bundled\n3.54.1',
      KEEP_ENV: 'preserved',
    });
    execute();

    expect(spawnSync.mock.calls.map((call) => call[2].env.SQLITE_VERSION)).toEqual([
      '3.54.1',
      'bundled',
      '3.54.1',
    ]);
    expect(spawnSync.mock.calls.every((call) => call[2].env.KEEP_ENV === 'preserved')).toBe(true);
  });

  it('uses the default SQLite matrix for an empty version list', () => {
    const { spawnSync, execute } = runMatrix('sqlite', { SQLITE_VERSIONS: ' , ' });
    execute();

    expect(spawnSync.mock.calls.map((call) => call[2].env.SQLITE_VERSION)).toEqual([
      'bundled',
      '3.54.1',
    ]);
  });

  it('includes the SQLite version matrix in the full database matrix', () => {
    const { spawnSync, execute } = runMatrix('all', {
      POSTGRES_VERSIONS: '18',
      MYSQL_VERSIONS: '9.7',
    });
    execute();

    expect(spawnSync.mock.calls.map((call) => [call[1][1], call[2].env.SQLITE_VERSION])).toEqual([
      ['test:integration:postgres', undefined],
      ['test:integration:mysql', undefined],
      ['test:integration:sqlite', 'bundled'],
      ['test:integration:sqlite', '3.54.1'],
    ]);
  });

  it('stops and propagates a failing test exit status', () => {
    const { spawnSync, execute } = runMatrix('sqlite', {}, 7);

    expect(execute).toThrow('Exit 7');
    expect(spawnSync).toHaveBeenCalledTimes(1);
  });
});
