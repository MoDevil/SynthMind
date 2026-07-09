import fs from 'fs';
import path from 'path';
import pdfParse from 'pdf-parse';
import { createWorker } from 'tesseract.js';
import sharp from 'sharp';
import { logger } from '../utils/logger';

export interface PDFParseResult {
  text: string;
  pageCount: number;
  info: Record<string, unknown>;
  ocrUsed: boolean;
}

async function tryOCRPage(
  worker: Awaited<ReturnType<typeof createWorker>>,
  imageBuffer: Buffer,
  pageNum: number
): Promise<string | null> {
  try {
    const { data } = await worker.recognize(imageBuffer);
    const text = data.text?.trim() || '';
    if (text.length > 20) {
      logger.info(`[PDFService] OCR page ${pageNum}: ${text.length} chars`);
      return text;
    }
    return null;
  } catch (err: any) {
    logger.warn(`[PDFService] OCR page ${pageNum} failed: ${err.message}`);
    return null;
  }
}

async function renderPageToImage(
  pdfBuffer: Buffer,
  pageNum: number
): Promise<Buffer | null> {
  try {
    const pageImage = await sharp(pdfBuffer, { page: pageNum - 1, density: 200 })
      .png()
      .toBuffer();
    if (pageImage && pageImage.length > 100) return pageImage;
  } catch {
    // sharp PDF rendering unsupported — libvips may lack poppler
  }
  return null;
}

async function tryOCRFallback(buffer: Buffer, pageCount: number): Promise<string | null> {
  // Last-resort fallback: OCR the full buffer (works for single-page or if pdf2image unavailable)
  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  try {
    worker = await createWorker('eng');
    const { data } = await worker.recognize(buffer);
    const text = data.text?.trim() || '';
    if (text.length > 50) {
      logger.info(`[PDFService] Full-document OCR: ${text.length} chars`);
      return text;
    }
    return null;
  } catch (err: any) {
    logger.warn(`[PDFService] Full-document OCR failed: ${err.message}`);
    return null;
  } finally {
    try { await worker?.terminate(); } catch {}
  }
}

export async function extractTextFromPDF(filePath: string): Promise<PDFParseResult> {
  try {
    const buffer = fs.readFileSync(filePath);
    const data = await pdfParse(buffer);

    let text = data.text?.trim() || '';
    const pageCount = data.numpages || 0;
    let ocrUsed = false;

    logger.debug(`[PDFService] Native extraction: ${text.length} chars from ${pageCount} pages`);

    const isSparse = text.length < pageCount * 50 && pageCount > 0;

    if (isSparse && pageCount > 0) {
      logger.info(`[PDFService] Low text density — attempting per-page OCR (${pageCount} pages)`);

      const ocrPages: string[] = [];
      let worker: Awaited<ReturnType<typeof createWorker>> | null = null;

      try {
        worker = await createWorker('eng');

        for (let i = 1; i <= pageCount; i++) {
          const pageImage = await renderPageToImage(buffer, i);
          if (pageImage) {
            const pageText = await tryOCRPage(worker, pageImage, i);
            if (pageText) ocrPages.push(pageText);
          }
        }
      } catch (err: any) {
        logger.warn(`[PDFService] Per-page OCR setup failed: ${err.message}`);
      } finally {
        try { await worker?.terminate(); } catch {}
      }

      if (ocrPages.length > 0) {
        // Combine OCR pages with form-feed separators for downstream page detection
        const combinedOcr = ocrPages.map((t) => t.trim()).filter(Boolean).join('\n\n\x0C\n\n');
        logger.info(`[PDFService] Per-page OCR: ${ocrPages.length}/${pageCount} pages, ${combinedOcr.length} total chars`);

        if (combinedOcr.length > text.length) {
          text = combinedOcr;
          ocrUsed = true;
        } else if (!text && combinedOcr.length > 0) {
          text = combinedOcr;
          ocrUsed = true;
        }
      }

      // If per-page OCR failed or yielded no text, try full-buffer fallback
      if (!ocrUsed) {
        logger.info(`[PDFService] Per-page OCR produced no text — trying full-document fallback`);
        const fallbackText = await tryOCRFallback(buffer, pageCount);
        if (fallbackText && fallbackText.length > text.length) {
          text = fallbackText;
          ocrUsed = true;
        }
      }
    }

    return {
      text: text || '[No extractable text found. This may be a scanned PDF.]',
      pageCount,
      info: (data.info as Record<string, unknown>) || {},
      ocrUsed,
    };
  } catch (error: any) {
    logger.error(`[PDFService] Failed to parse PDF: ${error.message}`);
    throw new Error(`Failed to parse PDF: ${error.message}`);
  }
}

export function getFileSizeBytes(filePath: string): number {
  const stat = fs.statSync(filePath);
  return stat.size;
}
