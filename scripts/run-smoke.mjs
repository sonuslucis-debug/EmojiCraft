import { spawn } from 'node:child_process';
import electron from 'electron';

/**
 * Runs the development smoke test in a real Electron window.
 * The runner is loaded by src/main/main.js only while EMOJICRAFT_SMOKE is set.
 */
const child = spawn(electron, ['.'], {
  stdio: 'inherit',
  env: { ...process.env, EMOJICRAFT_SMOKE: '1' },
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
