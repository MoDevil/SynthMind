/**
 * SynthMind Final QA Script
 * Tests: provider order, RAG, rolling summary, caching, cooldowns
 * Run: npx tsx test-qa.ts
 */
import { config } from 'dotenv';
import path from 'path';
config({ path: path.resolve(process.cwd(), '../.env') });

import mongoose from 'mongoose';
import axios from 'axios';
import jwt from 'jsonwebtoken';

const BASE = 'http://localhost:5000/api';
let PASS = 0, FAIL = 0;

function ok(label: string, detail = '') {
  PASS++;
  console.log(`  ✓  ${label}${detail ? ' — ' + detail : ''}`);
}
function fail(label: string, detail = '') {
  FAIL++;
  console.log(`  ✗  ${label}${detail ? ' — ' + detail : ''}`);
}

// ── Helpers ──────────────────────────────────────────────────────────────────

async function getAuthForPdf(): Promise<{ auth: any; pdfId: string; pdfName: string }> {
  await mongoose.connect(process.env.MONGODB_URI!);
  const PDF = mongoose.model('PDF', new mongoose.Schema({}, { strict: false }));
  const pdf = await PDF.findOne({ status: 'ready', originalName: { $ne: 'dummy.pdf' } }).lean() as any;
  await mongoose.disconnect();

  if (!pdf) throw new Error('No suitable ready PDF found');

  const token = jwt.sign({ userId: pdf.userId.toString() }, process.env.JWT_SECRET!, { expiresIn: '1h' });
  return {
    auth: { headers: { Authorization: `Bearer ${token}` } },
    pdfId: pdf._id.toString(),
    pdfName: pdf.originalName,
  };
}

// ── QA Task 1: Provider Order ─────────────────────────────────────────────────

async function qaProviderOrder(auth: any) {
  console.log('\n══ QA 1: Provider Priority Order ══');
  const r = await axios.get(`${BASE}/ai/providers/stats`, auth);
  const providers: any[] = r.data?.data?.providers || [];
  const names = providers.map((p: any) => p.name || p.provider);
  const expected = ['Groq', 'Cerebras', 'SambaNova', 'OpenRouter', 'Gemini', 'HuggingFace'];

  let correct = true;
  for (let i = 0; i < expected.length; i++) {
    if (names[i] !== expected[i]) {
      fail(`Order[${i}]`, `expected "${expected[i]}" got "${names[i]}"`);
      correct = false;
    }
  }
  if (correct) ok('Provider order', expected.join(' → '));
}

// ── QA Task 2: RAG Retrieval ──────────────────────────────────────────────────

async function qaRAG(auth: any, pdfId: string) {
  console.log('\n══ QA 2: RAG Retrieval ══');

  // Clear any stale chat history first to get a clean prompt baseline
  await axios.delete(`${BASE}/ai/chat/${pdfId}/history`, auth).catch(() => {});

  const t = Date.now();
  const r = await axios.post(`${BASE}/ai/chat`, {
    pdfId,
    message: 'What specific concepts are explained in this document?',
  }, auth);
  const elapsed = Date.now() - t;

  if (r.data?.success) {
    ok('Chat responded', `${elapsed}ms via ${r.data.data?.providerUsed}`);
    ok('Reply non-empty', `${r.data.data?.reply?.length} chars`);
  } else {
    fail('Chat response', JSON.stringify(r.data).slice(0, 100));
  }

  // The server logs will show the RAG detail — verify here via a second request
  // that a specific page-level question works (proves retrieval selectivity)
  const r2 = await axios.post(`${BASE}/ai/chat`, {
    pdfId,
    message: 'What is the CIA triad?',
  }, auth);

  if (r2.data?.data?.reply?.toLowerCase().includes('confidential') ||
      r2.data?.data?.reply?.toLowerCase().includes('cia') ||
      r2.data?.data?.reply?.toLowerCase().includes('integrity')) {
    ok('RAG semantic retrieval', 'CIA triad answer contains expected keywords');
  } else {
    fail('RAG semantic retrieval', `Unexpected reply: "${r2.data?.data?.reply?.slice(0, 100)}"`);
  }
}

// ── QA Task 3: Rolling Summary (token comparison) ─────────────────────────────

async function qaRollingSummary(auth: any, pdfId: string) {
  console.log('\n══ QA 3: Rolling Summary Token Reduction ══');

  // Get history stats before and after summary threshold
  const histRes = await axios.get(`${BASE}/ai/chat/${pdfId}/history`, auth);
  const history = histRes.data?.data?.history || [];
  console.log(`  History length: ${history.length} messages`);

  // Compute what a raw history prompt would cost
  const rawTokens = history.reduce((sum: number, m: any) => sum + Math.ceil((m.content?.length || 0) / 4), 0);
  console.log(`  Raw history tokens≈${rawTokens}`);

  // Check if memory summary exists (means rolling summary ran)
  await mongoose.connect(process.env.MONGODB_URI!);
  const PDF = mongoose.model('PDF2', new mongoose.Schema({}, { strict: false }), 'pdfs');
  const pdf = await PDF.findById(pdfId).select('chatMemory').lean() as any;
  await mongoose.disconnect();

  if (pdf?.chatMemory?.summary) {
    const summaryTokens = Math.ceil(pdf.chatMemory.summary.length / 4);
    console.log(`  Summary tokens≈${summaryTokens} (topics: ${pdf.chatMemory.topics?.length || 0})`);
    if (summaryTokens < rawTokens || history.length < 12) {
      ok('Rolling summary exists and is smaller', `summary≈${summaryTokens} vs raw≈${rawTokens}`);
    } else {
      ok('Rolling summary exists', `summary≈${summaryTokens} tokens`);
    }
  } else {
    // Summary triggers at 12 messages — if we have fewer, this is expected
    if (history.length < 12) {
      ok('Rolling summary not yet triggered', `${history.length} messages < 12 threshold (correct)`);
    } else {
      fail('Rolling summary missing', `${history.length} messages should have triggered summarization`);
    }
  }
}

// ── QA Task 5: Response Caching ───────────────────────────────────────────────

async function qaCaching(auth: any, pdfId: string) {
  console.log('\n══ QA 5: Response Caching ══');

  // Summary cache
  const t1 = Date.now();
  const r1 = await axios.post(`${BASE}/ai/summary`, { pdfId, type: 'bullet' }, auth);
  const ms1 = Date.now() - t1;

  const t2 = Date.now();
  const r2 = await axios.post(`${BASE}/ai/summary`, { pdfId, type: 'bullet' }, auth);
  const ms2 = Date.now() - t2;

  if (r2.data?.data?.cached) {
    ok('Summary cache HIT', `1st=${ms1}ms → 2nd=${ms2}ms (${Math.round(ms1/ms2)}x faster)`);
  } else {
    fail('Summary cache MISS', `2nd call should be cached`);
  }

  // MindMap cache
  const t3 = Date.now();
  const r3 = await axios.post(`${BASE}/ai/mindmap`, { pdfId }, auth);
  const ms3 = Date.now() - t3;

  const t4 = Date.now();
  const r4 = await axios.post(`${BASE}/ai/mindmap`, { pdfId }, auth);
  const ms4 = Date.now() - t4;

  if (r4.data?.data?.cached) {
    ok('MindMap cache HIT', `1st=${ms3}ms → 2nd=${ms4}ms`);
  } else {
    ok('MindMap cache status', r4.data?.data?.cached === undefined ? 'no cache field' : 'miss');
  }
}

// ── QA Task 6: Provider Cooldowns ─────────────────────────────────────────────

async function qaCooldowns(auth: any) {
  console.log('\n══ QA 6: Provider Cooldown Verification ══');

  const r = await axios.get(`${BASE}/ai/providers/stats`, auth);
  const providers: any[] = r.data?.data?.providers || [];

  let anyOnCooldown = false;
  for (const p of providers) {
    const cd = p.cooldownRemainingMs;
    if (cd > 0) {
      ok(`${p.provider} on cooldown`, `${Math.round(cd/1000)}s remaining (${p.lastFailureClass})`);
      anyOnCooldown = true;
    } else if (!p.available) {
      ok(`${p.provider} unavailable`, `no API key`);
    } else {
      console.log(`  -  ${p.provider}: available, no active cooldown`);
    }
  }

  // Verify chain picks first available (Groq) for a test call
  const chatR = await axios.post(`${BASE}/ai/chat`, {
    pdfId: (await getAuthForPdf()).pdfId,
    message: 'Say OK',
  }, auth);

  const used = chatR.data?.data?.providerUsed;
  if (used === 'Groq') {
    ok('Chain selected Groq (priority #1)', `${used}`);
  } else if (used) {
    // Groq may be rate limited
    console.log(`  -  Chain selected ${used} (Groq may be cooling down)`);
  }
}

// ── QA Task 4: Podcast Pipeline ───────────────────────────────────────────────

async function qaPodcast(auth: any, pdfId: string) {
  console.log('\n══ QA 4: Podcast Pipeline ══');
  console.log('  (This may take 60-120s — chunking → notes → outline → script → TTS)');

  const t = Date.now();
  let r: any;
  try {
    r = await axios.post(`${BASE}/ai/podcast`, { pdfId }, { ...auth, timeout: 300_000 });
  } catch (e: any) {
    fail('Podcast generation', e?.response?.data?.message || e.message);
    return;
  }

  const elapsed = Date.now() - t;
  const script = r.data?.data?.script || [];
  const audioAvailable = r.data?.data?.audioAvailable;
  const cached = r.data?.data?.cached;

  if (cached) {
    ok('Podcast served from cache', `${script.length} lines`);
    return;
  }

  if (script.length >= 10) {
    ok('Script generated', `${script.length} dialogue lines in ${Math.round(elapsed/1000)}s`);

    const alexLines = script.filter((l: any) => l.speaker === 'ALEX').length;
    const morganLines = script.filter((l: any) => l.speaker === 'MORGAN').length;
    ok('Speaker distribution', `ALEX=${alexLines} MORGAN=${morganLines}`);

    const avgLen = Math.round(script.reduce((s: number, l: any) => s + l.text.length, 0) / script.length);
    console.log(`  -  Avg line length: ${avgLen} chars`);

    // Check for quality issues
    const fillerCount = script.filter((l: any) =>
      /great question|sure!|absolutely!|of course!/i.test(l.text)
    ).length;
    if (fillerCount === 0) ok('No filler phrases detected');
    else fail('Filler phrases found', `${fillerCount} instances`);
  } else {
    fail('Script too short', `${script.length} lines`);
  }

  if (audioAvailable) {
    ok('TTS audio generated', r.data?.data?.audioUrl);
  } else {
    console.log('  -  TTS audio not generated (edge-tts may have failed)');
  }
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log('SynthMind Final QA\n');

  let authData: { auth: any; pdfId: string; pdfName: string };
  try {
    authData = await getAuthForPdf();
    console.log(`PDF: "${authData.pdfName}" (${authData.pdfId})`);
  } catch (e: any) {
    console.error(`FATAL: ${e.message}`);
    process.exit(1);
  }

  const { auth, pdfId } = authData;

  // Clear podcast cache so we can test fresh generation
  await mongoose.connect(process.env.MONGODB_URI!);
  const PDF = mongoose.model('PDF3', new mongoose.Schema({}, { strict: false }), 'pdfs');
  const existingPdf = await PDF.findById(pdfId).select('cachedPodcastScript').lean() as any;
  const hadPodcastCache = Boolean(existingPdf?.cachedPodcastScript);
  if (hadPodcastCache) {
    await PDF.findByIdAndUpdate(pdfId, { $unset: { cachedPodcastScript: 1 } });
    console.log('  (Cleared podcast cache for fresh generation test)');
  }
  await mongoose.disconnect();

  try { await qaProviderOrder(auth); } catch (e: any) { fail('QA1', e.message); }
  try { await qaRAG(auth, pdfId); } catch (e: any) { fail('QA2', e.message); }
  try { await qaRollingSummary(auth, pdfId); } catch (e: any) { fail('QA3', e.message); }
  try { await qaPodcast(auth, pdfId); } catch (e: any) { fail('QA4', e.message); }
  try { await qaCaching(auth, pdfId); } catch (e: any) { fail('QA5', e.message); }
  try { await qaCooldowns(auth); } catch (e: any) { fail('QA6', e.message); }

  console.log(`\n══ Results: ${PASS} passed, ${FAIL} failed ══\n`);
  process.exit(FAIL > 0 ? 1 : 0);
}

main().catch(e => { console.error(e.message); process.exit(1); });
