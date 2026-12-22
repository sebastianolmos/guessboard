import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import process from 'node:process';

const root = resolve(import.meta.dirname, '..');
const logsDir = join(root, 'logs', 'verify');

const checks = {
  format: { script: 'format:check' },
  lint: { script: 'lint' },
  typecheck: { script: 'typecheck' },
  unit: { script: 'test:unit' },
  build: { script: 'build' },
  browser: { script: 'test:e2e', dependsOn: ['build'] },
};

const levels = {
  quick: ['format', 'lint', 'typecheck', 'unit'],
  targeted: ['format', 'lint', 'typecheck', 'unit'],
  full: ['format', 'lint', 'typecheck', 'unit', 'build', 'browser'],
};

const level = process.argv[2] ?? 'quick';

if (!Object.hasOwn(levels, level)) {
  console.error(
    `Unknown verification level "${level}". Use quick, targeted or full.`,
  );
  process.exit(2);
}

const skips = parseSkips(process.env.GUESSBOARD_SKIP ?? '');

rmSync(logsDir, { recursive: true, force: true });
mkdirSync(logsDir, { recursive: true });

const results = new Map();

for (const id of levels[level]) {
  const check = checks[id];
  const started = performance.now();
  const blockedBy = (check.dependsOn ?? []).find(
    (dependency) => results.get(dependency)?.status !== 'pass',
  );

  if (blockedBy) {
    const dependencyStatus = results.get(blockedBy).status;
    const reason = `blocked by ${blockedBy} (${dependencyStatus})`;
    const logPath = writeSkipLog(id, reason);
    results.set(id, {
      status: 'skip',
      durationMs: performance.now() - started,
      logPath,
      reason,
    });
    continue;
  }

  if (skips.has(id)) {
    const reason = skips.get(id);
    const logPath = writeSkipLog(id, reason);
    results.set(id, {
      status: 'skip',
      durationMs: performance.now() - started,
      logPath,
      reason,
    });
    continue;
  }

  results.set(id, await runCheck(id, check.script));
}

const totals = { pass: 0, fail: 0, error: 0, skip: 0 };

for (const [id, result] of results) {
  totals[result.status] += 1;
  const reason = result.reason ? `  reason: ${result.reason}` : '';
  console.log(
    `${result.status.padEnd(5)} ${id.padEnd(9)} ${formatDuration(result.durationMs).padStart(6)}  ${result.logPath}${reason}`,
  );
}

console.log(
  `Totals (${level}): ${totals.pass} pass, ${totals.fail} fail, ${totals.error} error, ${totals.skip} skip`,
);

process.exitCode = totals.pass === results.size ? 0 : 1;

function parseSkips(raw) {
  const parsed = new Map();

  for (const entry of raw.split(';')) {
    const trimmed = entry.trim();
    if (!trimmed) {
      continue;
    }

    const separator = trimmed.indexOf(':');
    if (separator <= 0 || separator === trimmed.length - 1) {
      console.error(
        `Invalid GUESSBOARD_SKIP entry "${trimmed}". Use "check:reason" entries separated by semicolons.`,
      );
      process.exit(2);
    }

    const id = trimmed.slice(0, separator).trim();
    const reason = trimmed.slice(separator + 1).trim();

    if (!Object.hasOwn(checks, id) || !reason) {
      console.error(
        `Invalid GUESSBOARD_SKIP entry "${trimmed}". Use a known check and a non-empty reason.`,
      );
      process.exit(2);
    }

    parsed.set(id, reason);
  }

  return parsed;
}

function writeLog(id, lines) {
  const logPath = join(logsDir, `${id}.log`);
  writeFileSync(logPath, `${lines.join('\n')}\n`, 'utf8');
  return `logs/verify/${id}.log`;
}

function writeSkipLog(id, reason) {
  return writeLog(id, [
    `check: ${id}`,
    `level: ${level}`,
    'status: skip',
    `reason: ${reason}`,
  ]);
}

function formatDuration(durationMs) {
  return `${(durationMs / 1000).toFixed(1)}s`;
}

function classifyEnvironmentError(output) {
  const patterns = [
    [/Executable doesn't exist at/i, 'browser executable missing'],
    [
      /Looks like Playwright Test or Playwright was just installed or updated/i,
      'browser executable missing',
    ],
    [/browserType\.launch/i, 'browser launch failed'],
    [
      /Timed out waiting .* from config\.webServer/i,
      'preview server unavailable',
    ],
    [/\bEADDRINUSE\b/, 'port unavailable'],
    [/\bENOENT\b/, 'required executable or file missing'],
    [/Cannot find module/i, 'required module missing'],
    [
      /is not recognized as an internal or external command/i,
      'required command missing',
    ],
    [/npm: command not found/i, 'required command missing'],
  ];

  for (const [pattern, reason] of patterns) {
    if (pattern.test(output)) {
      return reason;
    }
  }

  return null;
}

function runCheck(id, script) {
  return new Promise((resolveResult) => {
    const started = performance.now();
    const stdout = [];
    const stderr = [];
    let settled = false;

    const child = spawn(`npm run ${script}`, {
      cwd: root,
      env: {
        ...process.env,
        FORCE_COLOR: '0',
      },
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => stdout.push(chunk));
    child.stderr.on('data', (chunk) => stderr.push(chunk));

    child.on('error', (error) => {
      if (settled) {
        return;
      }
      settled = true;
      finish({
        status: 'error',
        exitCode: null,
        signal: null,
        reason: `failed to start command: ${error.message}`,
      });
    });

    child.on('close', (code, signal) => {
      if (settled) {
        return;
      }
      settled = true;
      const output = [...stdout, ...stderr].join('');

      if (code === 0) {
        finish({ status: 'pass', exitCode: code, signal, reason: null });
        return;
      }

      const environmentReason = classifyEnvironmentError(output);
      finish({
        status: environmentReason ? 'error' : 'fail',
        exitCode: code,
        signal,
        reason: environmentReason,
      });
    });

    function finish({ status, exitCode, signal, reason }) {
      const durationMs = performance.now() - started;
      const logPath = writeLog(id, [
        `check: ${id}`,
        `level: ${level}`,
        `command: npm run ${script}`,
        `status: ${status}`,
        `duration: ${formatDuration(durationMs)}`,
        `exit code: ${exitCode ?? 'none'}`,
        `signal: ${signal ?? 'none'}`,
        ...(reason ? [`reason: ${reason}`] : []),
        '',
        '--- stdout ---',
        ...stdout.join('').split(/\r?\n/),
        '--- stderr ---',
        ...stderr.join('').split(/\r?\n/),
      ]);

      resolveResult({ status, durationMs, logPath, reason });
    }
  });
}
