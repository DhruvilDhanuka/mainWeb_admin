// Development: the API (restarts on change) and the Vite dev server for the UI (proxies /api and /uploads to the API).
import { spawn } from 'node:child_process';
const run = (script) => spawn('npm', ['run', script], { stdio: 'inherit', shell: true });
const kids = [run('dev:server'), run('dev:client')];
const stop = () => { kids.forEach((k) => k.kill()); process.exit(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
