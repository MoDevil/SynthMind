/**
 * E2E API smoke test: auth → list PDFs → chat → summary → provider stats
 * Run: npx tsx test-e2e.ts
 */
import { config } from 'dotenv';
import path from 'path';
config({ path: path.resolve(process.cwd(), '../.env') });

import axios from 'axios';
import fs from 'fs';

const BASE = 'http://localhost:5000/api';

async function main() {
  // ── 1. Auth ──────────────────────────────────────────────────────────────
  console.log('\n[1] Auth — login');
  let token: string;
  try {
    const r = await axios.post(`${BASE}/auth/login`, {
      email: 'test@test.com',
      password: 'test1234',
    });
    token = r.data?.data?.token || r.data?.token;
    if (!token) throw new Error('No token in response');
    console.log('  ✓ Login OK, token obtained');
  } catch (e: any) {
    // Try register if login fails
    console.log('  Login failed, trying register...');
    try {
      const r = await axios.post(`${BASE}/auth/register`, {
        name: 'E2E Test',
        email: 'test@test.com',
        password: 'test1234',
      });
      token = r.data?.data?.token || r.data?.token;
      if (!token) throw new Error(`Register failed: ${JSON.stringify(r.data).slice(0, 200)}`);
      console.log('  ✓ Register OK, token obtained');
    } catch (e2: any) {
      console.error(`  ✗ Auth failed: ${e2.message}`);
      process.exit(1);
    }
  }

  const auth = { headers: { Authorization: `Bearer ${token}` } };

  // ── 2. List PDFs ──────────────────────────────────────────────────────────
  console.log('\n[2] List PDFs');
  let pdfs: any[] = [];
  try {
    const r = await axios.get(`${BASE}/pdfs`, auth);
    pdfs = r.data?.data?.pdfs || [];
    console.log(`  ✓ Listed ${pdfs.length} PDF(s)`);
  } catch (e: any) {
    console.error(`  ✗ List failed: ${e?.response?.data?.message || e.message}`);
  }

  // ── 3. Provider Stats ─────────────────────────────────────────────────────
  console.log('\n[3] Provider stats endpoint');
  try {
    const r = await axios.get(`${BASE}/ai/providers/stats`, auth);
    const providers = r.data?.data?.providers || [];
    providers.forEach((p: any) => {
      const status = p.available ? '✓ AVAILABLE' : '✗ DOWN';
      console.log(`  ${status}  ${p.provider}  successRate=${p.successRate}  avgLatency=${p.avgLatencyMs}ms`);
    });
  } catch (e: any) {
    console.error(`  ✗ Provider stats failed: ${e?.response?.data?.message || e.message}`);
  }

  // ── 4. Chat (if PDF exists) ───────────────────────────────────────────────
  const readyPdf = pdfs.find((p) => p.status === 'ready');
  if (readyPdf) {
    console.log(`\n[4] Chat test with PDF: ${readyPdf.originalName}`);
    try {
      const r = await axios.post(`${BASE}/ai/chat`, {
        pdfId: readyPdf._id,
        message: 'In one sentence, what is this document about?',
      }, auth);
      const reply = r.data?.data?.reply;
      console.log(`  ✓ Reply (${r.data?.data?.providerUsed}): "${reply?.slice(0, 100)}..."`);
    } catch (e: any) {
      console.error(`  ✗ Chat failed: ${e?.response?.data?.message || e.message}`);
    }

    console.log(`\n[5] Summary test`);
    try {
      const r = await axios.post(`${BASE}/ai/summary`, {
        pdfId: readyPdf._id,
        type: 'short',
      }, auth);
      const cached = r.data?.data?.cached;
      const summary = r.data?.data?.summary;
      console.log(`  ✓ Summary ${cached ? '(cached)' : '(generated)'}: "${summary?.slice(0, 100)}..."`);
    } catch (e: any) {
      console.error(`  ✗ Summary failed: ${e?.response?.data?.message || e.message}`);
    }
  } else {
    console.log('\n[4] Chat — SKIPPED (no ready PDF found)');
    console.log('[5] Summary — SKIPPED');
  }

  console.log('\n✓ E2E smoke test complete\n');
}

main().then(() => process.exit(0)).catch(e => { console.error(e.message); process.exit(1); });
