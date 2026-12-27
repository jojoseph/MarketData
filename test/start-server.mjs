// Runs the real backend, serving the built frontend, on E2E_PORT (default 8014) with an empty database.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';

const testDir = import.meta.dirname;
const root = path.dirname(testDir);
const staticDir = path.join(root, 'frontend', 'out');
const port = process.env.E2E_PORT ?? '8014';
const dbDir = path.join(testDir, '.tmp', port);

if (!existsSync(path.join(staticDir, 'index.html'))) {
  console.error(`No frontend build in ${staticDir}. Run "npm ci && npm run build" in frontend/ first.`);
  process.exit(1);
}

rmSync(dbDir, { recursive: true, force: true });
mkdirSync(dbDir, { recursive: true });

const server = spawn(
  'uv',
  ['run', '--frozen', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', port, '--log-level', 'warning'],
  {
    cwd: path.join(root, 'backend'),
    stdio: 'inherit',
    env: {
      ...process.env,
      DB_PATH: path.join(dbDir, 'e2e.db'),
      STATIC_DIR: staticDir,
      LLM_MOCK: 'true',
      OPENROUTER_API_KEY: '', // a real key in .env must never be used by tests
    },
  },
);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
server.on('error', (error) => {
  console.error(`Could not start uv: ${error.message}`);
  process.exit(1);
});
server.on('exit', (code) => process.exit(code ?? 0));
