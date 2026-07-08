import { Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import { AuthRequest } from '../middleware/auth.middleware';
import { PDF } from '../models/PDF';
import { storageService } from '../services/storage/LocalStorageService';
import { extractTextFromPDF } from '../services/pdf.service';
import { createError } from '../middleware/error.middleware';
import { logger } from '../utils/logger';

export async function uploadPDF(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.file) {
      return next(createError('No PDF file provided', 400));
    }

    const userId = req.user!._id;
    const file = req.file;

    // Create initial DB record
    const pdf = await PDF.create({
      userId,
      originalName: file.originalname,
      fileName: file.filename,
      filePath: file.filename,
      fileSize: file.size,
      status: 'processing',
    });

    // Process PDF asynchronously — text extraction → chunking → embeddings
    setImmediate(async () => {
      try {
        const absPath = storageService.getAbsolutePath(file.filename);
        const result = await extractTextFromPDF(absPath);

        // Mark text extracted immediately so user can interact
        await PDF.findByIdAndUpdate(pdf._id, {
          extractedText: result.text,
          pageCount: result.pageCount,
          status: 'ready',
        });
        logger.info(`[PDFController] Text extracted for ${pdf._id} (${result.pageCount} pages)`);

        // Build RAG chunks + embeddings in background (non-blocking for user)
        buildEmbeddings(pdf._id.toString(), result.text).catch((err) => {
          logger.warn(`[PDFController] Embedding failed for ${pdf._id}: ${err.message}`);
        });

      } catch (err: any) {
        logger.error(`[PDFController] Processing failed for ${pdf._id}: ${err.message}`);
        await PDF.findByIdAndUpdate(pdf._id, {
          status: 'error',
          errorMessage: err.message,
        });
      }
    });

    res.status(201).json({
      success: true,
      message: 'PDF uploaded and processing started',
      data: {
        pdf: {
          _id: pdf._id,
          originalName: pdf.originalName,
          fileSize: pdf.fileSize,
          status: pdf.status,
          createdAt: pdf.createdAt,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/** Build semantic chunks and embeddings for a PDF, store in DB */
async function buildEmbeddings(pdfId: string, text: string): Promise<void> {
  const { chunkText, embedBatch, estimateTokens } = await import('../services/embeddings.service');
  const chunks = chunkText(text);
  logger.info(`[RAG] Building embeddings for ${pdfId}: ${chunks.length} chunks`);

  const embeddings = await embedBatch(chunks, 3); // max 3 concurrent HF calls

  const chunkDocs = chunks.map((text, i) => ({
    index: i,
    text,
    tokens: estimateTokens(text),
    embedding: embeddings[i],
  }));

  await PDF.findByIdAndUpdate(pdfId, {
    chunks: chunkDocs,
    embeddingsReady: true,
  });
  logger.info(`[RAG] Embeddings stored for ${pdfId}: ${chunks.length} chunks`);
}

export async function listPDFs(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!._id;
    const { search } = req.query;

    const query: any = { userId };
    if (search) {
      query.originalName = { $regex: search, $options: 'i' };
    }

    const pdfs = await PDF.find(query)
      .select('-extractedText -chatHistory')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: { pdfs },
    });
  } catch (error) {
    next(error);
  }
}

export async function getPDF(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!._id;
    const { id } = req.params;

    const pdf = await PDF.findOne({ _id: id, userId }).select('-chatHistory');
    if (!pdf) {
      return next(createError('PDF not found', 404));
    }

    res.json({
      success: true,
      data: { pdf },
    });
  } catch (error) {
    next(error);
  }
}

export async function deletePDF(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!._id;
    const { id } = req.params;

    const pdf = await PDF.findOne({ _id: id, userId });
    if (!pdf) {
      return next(createError('PDF not found', 404));
    }

    // Delete physical file
    await storageService.delete(pdf.filePath);

    // Delete podcast audio if exists
    if ((pdf as any).podcastAudioPath) {
      await storageService.delete((pdf as any).podcastAudioPath).catch(() => {});
    }

    await PDF.findByIdAndDelete(id);

    res.json({
      success: true,
      message: 'PDF deleted successfully',
    });
  } catch (error) {
    next(error);
  }
}

export async function renamePDF(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!._id;
    const { id } = req.params;
    const { name } = req.body;

    if (!name?.trim()) {
      return next(createError('Name is required', 400));
    }

    const pdf = await PDF.findOneAndUpdate(
      { _id: id, userId },
      { originalName: name.trim() },
      { new: true }
    ).select('-extractedText -chatHistory');

    if (!pdf) {
      return next(createError('PDF not found', 404));
    }

    res.json({
      success: true,
      message: 'PDF renamed successfully',
      data: { pdf },
    });
  } catch (error) {
    next(error);
  }
}

export async function fetchPDFFile(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!._id;
    const { id } = req.params;

    const pdf = await PDF.findOne({ _id: id, userId });
    if (!pdf) {
      return next(createError('PDF not found', 404));
    }

    const absPath = storageService.getAbsolutePath(pdf.filePath);
    const fileBuffer = fs.readFileSync(absPath);

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(pdf.originalName)}"`);
    res.setHeader('Cache-Control', 'private, no-transform');
    res.status(200).send(fileBuffer);
  } catch (error) {
    next(error);
  }
}

/** JSON/base64 transport — bypasses download-manager interception of binary responses */
export async function fetchPDFData(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!._id;
    const { id } = req.params;

    const pdf = await PDF.findOne({ _id: id, userId });
    if (!pdf) {
      return next(createError('PDF not found', 404));
    }

    const absPath = storageService.getAbsolutePath(pdf.filePath);
    const fileBuffer = fs.readFileSync(absPath);

    res.json({
      success: true,
      data: {
        data: fileBuffer.toString('base64'),
        size: fileBuffer.length,
        name: pdf.originalName,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function servePDFFile(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!._id;
    const { id } = req.params;

    const pdf = await PDF.findOne({ _id: id, userId });
    if (!pdf) {
      return next(createError('PDF not found', 404));
    }

    const absPath = storageService.getAbsolutePath(pdf.filePath);
    console.log('[servePDFFile] Requesting PDF:', pdf.originalName);
    console.log('[servePDFFile] Absolute path:', absPath);
    console.log('[servePDFFile] File exists:', require('fs').existsSync(absPath));
    if (require('fs').existsSync(absPath)) {
      console.log('[servePDFFile] File size:', require('fs').statSync(absPath).size);
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(pdf.originalName)}"`);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, no-transform');
    res.sendFile(absPath, (err) => {
      if (err) {
        console.error('[servePDFFile] Error sending file:', err);
      } else {
        console.log('[servePDFFile] File sent successfully');
      }
    });
  } catch (error) {
    next(error);
  }
}

export async function getPDFStatus(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!._id;
    const { id } = req.params;

    const pdf = await PDF.findOne({ _id: id, userId }).select('status pageCount errorMessage');
    if (!pdf) {
      return next(createError('PDF not found', 404));
    }

    res.json({
      success: true,
      data: { status: pdf.status, pageCount: pdf.pageCount, errorMessage: pdf.errorMessage },
    });
  } catch (error) {
    next(error);
  }
}
