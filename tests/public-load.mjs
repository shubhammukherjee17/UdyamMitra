import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

// Only exercise a local production build. Never follow redirects to external services.
const origin = 'http://127.0.0.1:3217';
const routes = ['/', '/login', '/signup', '/forgot-password', '/api-docs', '/community',
  '/gst-guide', '/help-center', '/integrations', '/privacy-policy', '/refund-policy',
  '/security', '/terms-of-service'];
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start',
  '--hostname', '127.0.0.1', '--port', '3217'], { stdio: 'inherit', windowsHide: true });

async function visit(path, timeout = 10000) {
  const response = await fetch(origin + path, { redirect: 'manual', signal: AbortSignal.timeout(timeout) });
  assert.equal(response.status, 200, path);
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.match(await response.text(), /<title>[^<]+<\/title>/i, path);
}

try {
  for (let attempt = 0; attempt < 60; attempt++) {
    assert.equal(server.exitCode, null, 'Local production server exited');
    try {
      await visit('/', 60000);
      break;
    } catch (error) {
      if (error.cause?.code !== 'ECONNREFUSED' || attempt === 59) throw error;
      await delay(250);
    }
  }
  for (const path of routes) {
    const start = performance.now();
    await visit(path, 60000);
    console.log('Warmup', path, Math.round(performance.now() - start), 'ms');
  }
  for (const concurrency of [1, 10, 25]) {
    const elapsed = [];
    const start = performance.now();
    await Promise.all(Array.from({ length: concurrency }, async (_, i) => {
      for (let index = i; index < 250; index += concurrency) {
        const t = performance.now();
        await visit(routes[index % routes.length]);
        elapsed.push(performance.now() - t);
      }
    }));
    const seconds = (performance.now() - start) / 1000;
    elapsed.sort((a, b) => a - b);
    console.log({ concurrency, requests: elapsed.length, requestsPerSecond: Math.round(elapsed.length / seconds),
      p95ms: Math.round(elapsed[Math.ceil(elapsed.length * 0.95) - 1]) });
  }
} finally {
  server.kill();
}
