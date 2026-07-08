/**
 * Puppeteer QA for PDF viewer
 * Run: node scripts/qa-pdf-viewer.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = 'http://localhost:5000/api';
const APP = 'http://localhost:5173';
const TEST_PDF = path.join(__dirname, '../TEST PDFs/Lecture 1 .pdf');

async function setupTestUser() {
  const email = `puppeteer_${Date.now()}@synthmind.test`;
  const password = 'TestPass123!';

  const reg = await fetch(`${BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Puppeteer QA', email, password }),
  }).then((r) => r.json());

  const token = reg.data.token;
  const user = reg.data.user;

  const buf = fs.readFileSync(TEST_PDF);
  const form = new FormData();
  form.append('pdf', new File([buf], 'Lecture 1 .pdf', { type: 'application/pdf' }));

  const upload = await fetch(`${BASE}/pdfs/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  }).then((r) => r.json());

  const pdfId = upload.data.pdf._id;

  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const s = await fetch(`${BASE}/pdfs/${pdfId}/status`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json());
    if (s.data.status === 'ready') break;
  }

  return { token, user, pdfId, email };
}

async function main() {
  let puppeteer;
  try {
    puppeteer = await import('puppeteer');
  } catch {
    console.error('Puppeteer not installed. Run: npm install --no-save puppeteer');
    process.exit(1);
  }

  const { token, user, pdfId } = await setupTestUser();
  console.log('Test PDF ID:', pdfId);

  const browser = await puppeteer.default.launch({
    headless: true,
    args: ['--no-sandbox'],
  });

  const page = await browser.newPage();
  const errors = [];
  const consoleMessages = [];
  const networkLog = [];

  page.on('response', async (response) => {
    const url = response.url();
    if (url.includes('/file') || url.includes('/fetch') || url.includes('/data')) {
      let size = 0;
      try {
        const buf = await response.buffer();
        size = buf.length;
      } catch {
        size = -1;
      }
      networkLog.push({
        url,
        status: response.status(),
        size,
        contentType: response.headers()['content-type'],
      });
    }
  });

  page.on('pageerror', (err) => errors.push(`PAGE ERROR: ${err.message}`));
  page.on('console', (msg) => {
    const text = msg.text();
    if (msg.type() === 'error') errors.push(`CONSOLE ERROR: ${text}`);
    consoleMessages.push(`[${msg.type()}] ${text}`);
  });

  await page.goto(`${APP}/login`, { waitUntil: 'networkidle0', timeout: 30000 });

  await page.evaluate(
    ({ user, token }) => {
      localStorage.setItem(
        'synthmind-auth',
        JSON.stringify({
          state: { user, token, isAuthenticated: true },
          version: 0,
        })
      );
    },
    { user, token }
  );

  const studyUrl = `${APP}/study/${pdfId}`;
  console.log('Navigating to:', studyUrl);
  await page.goto(studyUrl, { waitUntil: 'networkidle0', timeout: 60000 });

  await new Promise((r) => setTimeout(r, 5000));

  const pageState = await page.evaluate(() => ({
    url: location.href,
    bodyText: document.body.innerText.slice(0, 500),
    hasCanvas: !!document.querySelector('.react-pdf__Page__canvas'),
    hasDocument: !!document.querySelector('.react-pdf__Document'),
    hasError: document.body.innerText.includes('Failed to load PDF'),
    isLoading: document.body.innerText.includes('Loading PDF'),
  }));

  console.log('\n=== Page State (5s after load) ===');
  console.log(JSON.stringify(pageState, null, 2));

  console.log('\n=== Network (/file requests) ===');
  networkLog.forEach((n) => console.log(JSON.stringify(n)));

  if (errors.length) {
    console.log('\n=== Errors so far ===');
    errors.forEach((e) => console.log(e));
  }

  await page.screenshot({ path: path.join(__dirname, '../scripts/qa-screenshot-fail.png') });

  if (!pageState.hasCanvas) {
    console.error('\nPDF canvas did not render. See qa-screenshot-fail.png');
    await browser.close();
    process.exit(1);
  }

  // Wait for PDF canvas to render (already present)
  // await page.waitForSelector('.react-pdf__Page__canvas', { timeout: 60000 });

  const metrics = await page.evaluate(() => {
    const mainArea = document.querySelector('.flex-1.overflow-auto.p-4');
    const canvas = mainArea?.querySelector('.react-pdf__Page__canvas');
    const textLayer = mainArea?.querySelector('.react-pdf__Page__textContent');
    const pageInput = document.querySelector('input[type="number"]');
    return {
      canvasWidth: canvas?.width ?? 0,
      canvasHeight: canvas?.height ?? 0,
      canvasClientWidth: canvas?.clientWidth ?? 0,
      canvasClientHeight: canvas?.clientHeight ?? 0,
      hasTextLayer: !!textLayer,
      textLayerChildCount: textLayer?.childElementCount ?? 0,
      pageValue: pageInput?.value ?? '',
      pageCountLabel: document.body.innerText.match(/\/\s*(\d+)/)?.[1] ?? '',
    };
  });

  console.log('\n=== Render Metrics ===');
  console.log(JSON.stringify(metrics, null, 2));

  const checks = [
    ['Canvas rendered', metrics.canvasWidth > 0 && metrics.canvasHeight > 0],
    ['Canvas visible', metrics.canvasClientWidth > 0 && metrics.canvasClientHeight > 0],
    ['Text layer present', metrics.hasTextLayer],
    ['Text layer has spans', metrics.textLayerChildCount > 0],
    ['Page count parsed', metrics.pageCountLabel === '53'],
    ['Current page is 1', metrics.pageValue === '1'],
    ['No page errors', errors.filter((e) => e.startsWith('PAGE ERROR')).length === 0],
    ['No console errors', errors.filter((e) => e.startsWith('CONSOLE ERROR')).length === 0],
  ];

  console.log('\n=== QA Results ===');
  let passed = 0;
  for (const [name, ok] of checks) {
    console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}`);
    if (ok) passed++;
  }

  // Test page navigation
  await page.focus('div[tabindex="0"]');
  await page.keyboard.press('ArrowRight');
  await new Promise((r) => setTimeout(r, 1500));
  const page2 = await page.evaluate(() => {
    const input = document.querySelector('input[type="number"]');
    return input?.value ?? '';
  });
  console.log(`${page2 === '2' ? 'PASS' : 'FAIL'}: Keyboard navigation (page ${page2})`);
  if (page2 === '2') passed++;

  // Test zoom (default scale is 120%)
  await page.keyboard.press('=');
  await new Promise((r) => setTimeout(r, 1000));
  const zoomLabel = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('span'));
    return els.find((el) => /^\d+%$/.test(el.textContent || ''))?.textContent ?? '';
  });
  console.log(`${zoomLabel === '145%' ? 'PASS' : 'FAIL'}: Zoom in (${zoomLabel})`);
  if (zoomLabel === '145%') passed++;

  await page.screenshot({ path: path.join(__dirname, '../scripts/qa-screenshot.png') });
  console.log('\nScreenshot saved to scripts/qa-screenshot.png');

  if (errors.length) {
    console.log('\n=== Errors ===');
    errors.forEach((e) => console.log(e));
  }

  await browser.close();

  const total = checks.length + 2;
  console.log(`\n${passed}/${total} checks passed`);
  process.exit(passed === total ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
