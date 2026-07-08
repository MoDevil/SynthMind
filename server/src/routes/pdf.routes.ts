import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import { uploadMiddleware } from '../middleware/upload.middleware';
import {
  uploadPDF,
  listPDFs,
  getPDF,
  deletePDF,
  renamePDF,
  servePDFFile,
  fetchPDFFile,
  fetchPDFData,
  getPDFStatus,
} from '../controllers/pdf.controller';

const router = Router();

// All routes require authentication
router.use(authenticate);

router.get('/', listPDFs);
router.post('/upload', uploadMiddleware, uploadPDF);
router.get('/:id', getPDF);
router.delete('/:id', deletePDF);
router.patch('/:id/rename', renamePDF);
router.get('/:id/file', servePDFFile);
router.post('/:id/fetch', fetchPDFFile);
router.post('/:id/data', fetchPDFData);
router.get('/:id/status', getPDFStatus);

export default router;
