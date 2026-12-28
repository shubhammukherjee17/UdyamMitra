import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';

// Read-only. Use a fresh browser context for each sample.
const url = process.argv.includes('--live') ? 'https://udyammitra.vercel.app/' : 'http://127.0.0.1:3000/';
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
try {
  const timings = [];
  for (let run = 1; run <= 3; run++) {
    const page = await browser.newPage({
      viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true,
    });
    const session = await page.context().newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.emulateNetworkConditions', {
      offline: false, latency: 100, downloadThroughput: 200000, uploadThroughput: 90000,
    });
    await page.addInitScript(() => {
      window.lcp = 0;
      window.shift = 0;
      new PerformanceObserver(list => {
        window.lcp = list.getEntries().at(-1).startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.shift += entry.value;
      }).observe({ type: 'layout-shift', buffered: true });
    });
    const response = await page.goto(url, { timeout: 60000 });
    assert.equal(response.status(), 200);
    await page.waitForTimeout(2400);
    const sample = await page.evaluate(() => ({
      lcpMs: Math.round(window.lcp),
      layoutShiftSum: window.shift,
      actionBottomPx: Math.round([...document.links].find(link => link.innerText.includes('Start for free')).getBoundingClientRect().bottom),
      initialScriptBytes: performance.getEntriesByType('resource')
        .filter(entry => entry.name.split('?')[0].endsWith('.js') && entry.initiatorType === 'script')
        .reduce((sum, entry) => sum + entry.encodedBodySize, 0),
    }));
    console.log(run, sample);
    assert.ok(sample.lcpMs > 0 && sample.initialScriptBytes > 0);
    assert.ok(sample.actionBottomPx > 0 && sample.actionBottomPx <= 780);
    timings.push(sample.lcpMs);
    await page.close();
  }
  console.log('Median LCP (ms)', timings.sort((a, b) => a - b)[1]);
} finally {
  await browser.close();
}
