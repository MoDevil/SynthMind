import fs from 'fs';
import path from 'path';
import pdfParse from 'pdf-parse';
import { logger } from '../utils/logger';

export interface PDFParseResult {
  text: string;
  pageCount: number;
  info: Record<string, unknown>;
}

/**
 * Extract text from a PDF file.
 * Falls back to OCR hint if text is too short (likely scanned PDF).
 */
export async function extractTextFromPDF(filePath: string): Promise<PDFParseResult> {
  try {
    const buffer = fs.readFileSync(filePath);
    const data = await pdfParse(buffer);

    const text = data.text?.trim() || '';
    const pageCount = data.numpages || 0;

    logger.debug(`[PDFService] Extracted ${text.length} chars from ${pageCount} pages`);

    // If text is very short compared to page count, it might be a scanned PDF
    if (text.length < pageCount * 50 && pageCount > 0) {
      logger.warn(`[PDFService] Low text density — may be scanned PDF. OCR not yet implemented for this file.`);
    }

    return {
      text: text || '[No extractable text found. This may be a scanned PDF.]',
      pageCount,
      info: (data.info as Record<string, unknown>) || {},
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
