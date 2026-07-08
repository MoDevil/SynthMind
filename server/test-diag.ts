/**
 * Quick diagnostic — find what's actually failing
 */
import { config } from 'dotenv';
import path from 'path';
config({ path: path.resolve(process.cwd(), '../.env') });

import mongoose from 'mongoose';
import axios from 'axios';
import jwt from 'jsonwebtoken';

const BASE = 'http://localhost:5000/api';

async function main() {
  // Get auth
  await mongoose.connect(process.env.MONGODB_URI!);
  const PDF = mongoose.model('PDF', new mongoose.Schema({}, { strict: false }));
  const pdf = await PDF.findOne({ status: 'ready', originalName: { $ne: 'dummy.pdf' } }).lean() as any;
  await mongoose.disconnect();

  if (!pdf) { console.error('No PDF found'); process.exit(1); }
  console.log(`PDF: ${pdf.originalName} (${pdf._id})`);

  const token = jwt.sign({ userId: pdf.userId.toString() }, process.env.JWT_SECRET!, { expiresIn: '1h' });
  const auth = { headers: { Authorization: `Bearer ${token}` } };

  // Test 1: Provider stats
  console.log('\n[1] Provider stats:');
  try {
    const r = await axios.get(`${BASE}/ai/providers/stats`, auth);
    const providers = r.data?.data?.providers || [];
    providers.forEach((p: any) => console.log(`  ${p.provider} available=${p.available} successRate=${p.successRate}`));
  } catch (e: any) {
    console.error(`  ERROR: ${e?.response?.status} ${e?.response?.data?.message || e.message}`);
  }

  // Test 2: Chat
  console.log('\n[2] Chat:');
  try {
    const r = await axios.post(`${BASE}/ai/chat`, {
      pdfId: pdf._id.toString(),
      message: 'What is this document about?',
    }, auth);
    console.log(`  OK: ${r.data?.data?.providerUsed} → "${r.data?.data?.reply?.slice(0, 60)}"`);
  } catch (e: any) {
    console.error(`  ERROR: ${e?.response?.status} ${JSON.stringify(e?.response?.data).slice(0, 200)}`);
  }

  // Test 3: Summary
  console.log('\n[3] Summary:');
  try {
    const r = await axios.post(`${BASE}/ai/summary`, { pdfId: pdf._id.toString(), type: 'short' }, auth);
    console.log(`  OK cached=${r.data?.data?.cached}: "${r.data?.data?.summary?.slice(0, 60)}"`);
  } catch (e: any) {
    console.error(`  ERROR: ${e?.response?.status} ${JSON.stringify(e?.response?.data).slice(0, 200)}`);
  }
}

main().then(() => process.exit(0)).catch(e => { console.error('FATAL:', e.message); process.exit(1); });
