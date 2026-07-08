/**
 * Test pdf.js can parse downloaded PDF buffer (same path as PDFViewer)
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  const BASE = 'http://localhost:5000/api';
  const email = `pdfjs_${Date.now()}@synthmind.test`;
  const password = 'TestPass123!';

  const reg = await fetch(`${BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'PDFJS QA', email, password }),
  }).then(r => r.json());
  const token = reg.data.token;

  const list = await fetch(`${BASE}/pdfs`, {
    headers: { Authorization: `Bearer ${token}` },
  }).then(r => r.json());

  // Upload if no PDFs
  let pdfId;
  if (!list.data?.pdfs?.length) {
    const pdfPath = path.join(__dirname, '../TEST PDFs/Lecture 1 .pdf');
    const pdfBuffer = fs.readFileSync(pdfPath);
    const form = new FormData();
    form.append('pdf', new File([pdfBuffer], 'Lecture 1 .pdf', { type: 'application/pdf' }));
    const upload = await fetch(`${BASE}/pdfs/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    }).then(r => r.json());
    pdfId = upload.data.pdf._id;
    await new Promise(r => setTimeout(r, 3000));
  } else {
    pdfId = list.data.pdfs[0]._id;
  }

  console.log('PDF ID:', pdfId);

  // Download as PDFViewer does
  const res = await fetch(`http://localhost:5000/api/pdfs/${pdfId}/file`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const arrayBuffer = await res.arrayBuffer();
  const uint8 = new Uint8Array(arrayBuffer);
  console.log('Downloaded bytes:', uint8.length);
  console.log('Header:', String.fromCharCode(...uint8.slice(0, 5)));

  // Load with pdf.js (same as react-pdf uses)
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    '../client/node_modules/pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).pathname.replace(/^\/([A-Za-z]:)/, '$1');

  console.log('Worker:', pdfjs.GlobalWorkerOptions.workerSrc);

  try {
    const loadingTask = pdfjs.getDocument({ data: uint8.slice() });
    const pdf = await loadingTask.promise;
    console.log('SUCCESS: PDF loaded, pages:', pdf.numPages);

    const page = await pdf.getPage(1);
    console.log('Page 1 size:', page.getViewport({ scale: 1.2 }).width, 'x', page.getViewport({ scale: 1.2 }).height);
  } catch (err) {
    console.error('PDF.js FAILED:', err.message);
    console.error(err);
    process.exit(1);
  }

  // Test with sliced buffer (simulating potential detachment)
  try {
    const copy = uint8.slice();
    const loadingTask2 = pdfjs.getDocument({ data: copy });
    const pdf2 = await loadingTask2.promise;
    console.log('Second load with slice(): OK, pages:', pdf2.numPages);
  } catch (err) {
    console.error('Second load FAILED:', err.message);
  }

  // Test reusing same buffer
  try {
    const loadingTask3 = pdfjs.getDocument({ data: uint8 });
    const pdf3 = await loadingTask3.promise;
    console.log('Reuse same buffer: OK, pages:', pdf3.numPages);
  } catch (err) {
    console.error('Reuse buffer FAILED:', err.message);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
