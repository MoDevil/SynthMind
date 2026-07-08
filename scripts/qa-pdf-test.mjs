/**
 * PDF QA script — tests auth, upload, file download, and PDF validity
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = 'http://localhost:5000/api';
const TEST_PDF = path.join(__dirname, '../TEST PDFs/Lecture 1 .pdf');

async function json(method, url, body, token) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}${url}`, { method, headers, body });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: Object.fromEntries(res.headers) };
}

async function main() {
  const email = `qa_${Date.now()}@synthmind.test`;
  const password = 'TestPass123!';

  console.log('=== 1. Register ===');
  const reg = await json('POST', '/auth/register', JSON.stringify({ name: 'QA', email, password }));
  console.log('Status:', reg.status, reg.data?.message || reg.data);
  if (reg.status !== 201) process.exit(1);
  const token = reg.data.data.token;

  console.log('\n=== 2. Upload PDF ===');
  const pdfBuffer = fs.readFileSync(TEST_PDF);
  const form = new FormData();
  form.append('pdf', new File([pdfBuffer], 'Lecture 1 .pdf', { type: 'application/pdf' }));
  const upload = await json('POST', '/pdfs/upload', form, token);
  console.log('Status:', upload.status, upload.data?.message || upload.data);
  const pdfId = upload.data?.data?.pdf?._id;
  if (!pdfId) { console.error('No pdfId'); process.exit(1); }

  console.log('\n=== 3. Wait for processing ===');
  let status = 'processing';
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 1000));
    const s = await json('GET', `/pdfs/${pdfId}/status`, null, token);
    status = s.data?.data?.status;
    console.log(`  Attempt ${i + 1}: ${status}, pages: ${s.data?.data?.pageCount}`);
    if (status === 'ready' || status === 'error') break;
  }

  console.log('\n=== 4. Download via /api/pdfs/:id/file (direct backend) ===');
  const directRes = await fetch(`${BASE}/pdfs/${pdfId}/file`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const directBuf = Buffer.from(await directRes.arrayBuffer());
  console.log('Status:', directRes.status);
  console.log('Content-Type:', directRes.headers.get('content-type'));
  console.log('Content-Disposition:', directRes.headers.get('content-disposition'));
  console.log('Accept-Ranges:', directRes.headers.get('accept-ranges'));
  console.log('Size:', directBuf.length, 'bytes');
  console.log('PDF magic:', directBuf.slice(0, 5).toString());
  console.log('Valid PDF header:', directBuf.slice(0, 4).toString() === '%PDF');

  console.log('\n=== 5. Download via Vite proxy /api ===');
  const proxyRes = await fetch(`http://localhost:5173/api/pdfs/${pdfId}/file`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const proxyBuf = Buffer.from(await proxyRes.arrayBuffer());
  console.log('Status:', proxyRes.status);
  console.log('Size:', proxyBuf.length, 'bytes');
  console.log('Valid PDF header:', proxyBuf.slice(0, 4).toString() === '%PDF');

  console.log('\n=== 6. Download via hardcoded localhost:5000 (PDFViewer style) ===');
  const hardRes = await fetch(`http://localhost:5000/api/pdfs/${pdfId}/file`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const hardBuf = Buffer.from(await hardRes.arrayBuffer());
  console.log('Status:', hardRes.status);
  console.log('Size:', hardBuf.length, 'bytes');
  console.log('Valid PDF header:', hardBuf.slice(0, 4).toString() === '%PDF');

  console.log('\n=== 7. Test Range request ===');
  const rangeRes = await fetch(`${BASE}/pdfs/${pdfId}/file`, {
    headers: { Authorization: `Bearer ${token}`, Range: 'bytes=0-1023' },
  });
  console.log('Range Status:', rangeRes.status);
  console.log('Content-Range:', rangeRes.headers.get('content-range'));

  console.log('\n=== 8. Test existing Lecture 1 from DB (Mohamed user) ===');
  const existingId = '6a45d14df458854d7afdfe89'; // Lecture 10 - different user
  const crossRes = await fetch(`${BASE}/pdfs/${existingId}/file`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  console.log('Cross-user access status:', crossRes.status, '(expect 404)');

  // Find Mohamed's Lecture 1
  const mohamedLecture1 = '6a45cb23f458854d7afdfd93';
  const mRes = await fetch(`${BASE}/pdfs/${mohamedLecture1}/file`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  console.log('Mohamed Lecture 1 cross-user:', mRes.status, '(expect 404)');

  console.log('\n=== DONE ===');
  console.log('Test pdfId:', pdfId);
  console.log('Study URL: http://localhost:5173/study/' + pdfId);
}

main().catch(err => { console.error(err); process.exit(1); });
