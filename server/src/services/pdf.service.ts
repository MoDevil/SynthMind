import fs from 'fs';
import path from 'path';
import pdfParse from 'pdf-parse';
import { createWorker } from 'tesseract.js';
import { logger } from '../utils/logger';

export interface PDFParseResult {
  text: string;
  pageCount: number;
  info: Record<string, unknown>;
  ocrUsed: boolean;
}

async function tryOCR(buffer: Buffer, pageCount: number): Promise<string | null> {
  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  try {
    worker = await createWorker('eng');
    const { data } = await worker.recognize(buffer);
    const text = data.text?.trim() || '';
    logger.info(`[PDFService] OCR extracted ${text.length} chars from ${pageCount} pages`);
    return text;
  } catch (err: any) {
    logger.warn(`[PDFService] OCR failed: ${err.message} — continuing with native text`);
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

    if (isSparse) {
      logger.info(`[PDFService] Low text density — attempting OCR`);
      const ocrText = await tryOCR(buffer, pageCount);
      if (ocrText && ocrText.length > text.length) {
        text = ocrText;
        ocrUsed = true;
        logger.info(`[PDFService] OCR produced more text (${ocrText.length} chars) — using OCR`);
      } else if (ocrText) {
        logger.info(`[PDFService] OCR produced ${ocrText.length} chars but native has ${text.length} — keeping native`);
        if (!text) text = ocrText;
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
