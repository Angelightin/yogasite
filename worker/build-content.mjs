import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./build.py', import.meta.url));
const python = process.env.SITE_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const build = spawnSync(python, [script], { stdio: 'inherit', windowsHide: true });
if (build.error) throw build.error;
process.exitCode = build.status ?? 1;
