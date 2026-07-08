import { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Upload, Search, Trash2, Edit2, BookOpen, FileText, Clock,
  Loader2, CheckCircle, AlertCircle, X, Check, Plus, Brain
} from 'lucide-react';
import { pdfApi } from '../services/api';
import { usePDFStore } from '../stores/pdfStore';
import { useToast } from '../components/Toast';
import { Navbar } from '../components/Navbar';
import { PDF, PDFStatus } from '../types';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));
}

function StatusBadge({ status }: { status: PDFStatus }) {
  const config = {
    ready: { icon: CheckCircle, label: 'Ready', cls: 'badge-green' },
    processing: { icon: Loader2, label: 'Processing', cls: 'badge-yellow' },
    uploading: { icon: Loader2, label: 'Uploading', cls: 'badge-blue' },
    error: { icon: AlertCircle, label: 'Error', cls: 'badge-red' },
  }[status];

  return (
    <span className={config.cls + ' badge'}>
      <config.icon className={`w-3 h-3 ${status === 'processing' || status === 'uploading' ? 'animate-spin' : ''}`} />
      {config.label}
    </span>
  );
}

function PDFCard({ pdf, onDelete, onRename, onOpen }: {
  pdf: PDF;
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onOpen: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [newName, setNewName] = useState(pdf.originalName);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const handleRename = () => {
    if (newName.trim() && newName !== pdf.originalName) {
      onRename(pdf._id, newName.trim());
    }
    setEditing(false);
  };

  return (
    <div className="card p-5 hover:border-surface-600 transition-all duration-200 group animate-fade-in flex flex-col gap-3">
      {/* Header */}
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-brand-900/40 border border-brand-800/50 flex items-center justify-center shrink-0">
          <FileText className="w-5 h-5 text-brand-400" />
        </div>
        <div className="flex-1 min-w-0">
          {editing ? (
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleRename(); if (e.key === 'Escape') setEditing(false); }}
                className="input-field py-1.5 text-sm flex-1"
              />
              <button onClick={handleRename} className="p-1.5 rounded-lg bg-green-900/30 text-green-400 hover:bg-green-800/40 transition-colors">
                <Check className="w-4 h-4" />
              </button>
              <button onClick={() => { setEditing(false); setNewName(pdf.originalName); }} className="p-1.5 rounded-lg bg-surface-800 text-surface-400 hover:bg-surface-700 transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <h3 className="font-medium text-white truncate pr-2 text-sm">{pdf.originalName}</h3>
          )}
          <div className="flex items-center gap-2 mt-1 text-xs text-surface-400">
            <Clock className="w-3 h-3" />
            {formatDate(pdf.createdAt)}
            <span>·</span>
            <span>{formatBytes(pdf.fileSize)}</span>
            {pdf.pageCount > 0 && (
              <>
                <span>·</span>
                <span>{pdf.pageCount} pages</span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <StatusBadge status={pdf.status} />

        <div className="flex items-center gap-1">
          {!editing && (
            <button
              onClick={() => setEditing(true)}
              className="p-1.5 rounded-lg text-surface-400 hover:text-white hover:bg-surface-800 transition-all opacity-0 group-hover:opacity-100"
              title="Rename"
            >
              <Edit2 className="w-4 h-4" />
            </button>
          )}

          {confirmDelete ? (
            <div className="flex items-center gap-1">
              <span className="text-xs text-red-400">Delete?</span>
              <button onClick={() => onDelete(pdf._id)} className="p-1 rounded text-red-400 hover:bg-red-900/30 transition-colors">
                <Check className="w-4 h-4" />
              </button>
              <button onClick={() => setConfirmDelete(false)} className="p-1 rounded text-surface-400 hover:bg-surface-800 transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmDelete(true)}
              className="p-1.5 rounded-lg text-surface-400 hover:text-red-400 hover:bg-red-900/20 transition-all opacity-0 group-hover:opacity-100"
              title="Delete"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={() => onOpen(pdf._id)}
            disabled={pdf.status !== 'ready'}
            className="btn-primary py-1.5 px-3 text-xs ml-1 disabled:opacity-40"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Study
          </button>
        </div>
      </div>
    </div>
  );
}

function UploadZone({ onUpload }: { onUpload: (file: File) => void }) {
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file?.type === 'application/pdf') onUpload(file);
  };

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      onClick={() => fileRef.current?.click()}
      className={`border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-all duration-300
        ${dragging ? 'border-brand-500 bg-brand-900/20 scale-[1.01]' : 'border-surface-700 hover:border-brand-600 hover:bg-surface-900/50'}`}
    >
      <input ref={fileRef} type="file" accept=".pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f); e.target.value = ''; }} />
      <div className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center mb-4 transition-all ${dragging ? 'bg-brand-600/30 scale-110' : 'bg-surface-800'}`}>
        <Upload className={`w-7 h-7 ${dragging ? 'text-brand-400' : 'text-surface-400'}`} />
      </div>
      <p className="text-white font-medium mb-1">{dragging ? 'Drop it!' : 'Drop a PDF here'}</p>
      <p className="text-surface-400 text-sm">or click to browse · Max 100 MB</p>
    </div>
  );
}

export function Dashboard() {
  const { pdfs, setPDFs, addPDF, removePDF, updatePDF, isLoading, setLoading, uploadProgress, setUploadProgress, searchQuery, setSearchQuery } = usePDFStore();
  const { toast } = useToast();
  const navigate = useNavigate();
  const pollingRef = useRef<Map<string, ReturnType<typeof setInterval>>>(new Map());

  const loadPDFs = useCallback(async (search?: string) => {
    setLoading(true);
    try {
      const res = await pdfApi.list(search);
      setPDFs(res.data.data.pdfs);
    } catch {
      toast('Failed to load PDFs', 'error');
    } finally {
      setLoading(false);
    }
  }, [setPDFs, setLoading, toast]);

  useEffect(() => {
    loadPDFs();
    return () => {
      pollingRef.current.forEach((id) => clearInterval(id));
    };
  }, [loadPDFs]);

  const pollStatus = useCallback((pdfId: string) => {
    if (pollingRef.current.has(pdfId)) return;
    const interval = setInterval(async () => {
      try {
        const res = await pdfApi.getStatus(pdfId);
        const { status, pageCount } = res.data.data;
        updatePDF(pdfId, { status, pageCount });
        if (status === 'ready' || status === 'error') {
          clearInterval(interval);
          pollingRef.current.delete(pdfId);
          if (status === 'ready') toast('PDF is ready to study!', 'success');
          else toast('PDF processing failed', 'error');
        }
      } catch {
        clearInterval(interval);
        pollingRef.current.delete(pdfId);
      }
    }, 2500);
    pollingRef.current.set(pdfId, interval);
  }, [updatePDF, toast]);

  useEffect(() => {
    pdfs.forEach((pdf) => {
      if (pdf.status === 'processing' || pdf.status === 'uploading') {
        pollStatus(pdf._id);
      }
    });
  }, [pdfs, pollStatus]);

  const handleUpload = async (file: File) => {
    setUploadProgress(0);
    try {
      const res = await pdfApi.upload(file, setUploadProgress);
      const newPDF = res.data.data.pdf;
      addPDF({ ...newPDF, fileSize: file.size, pageCount: 0, fileName: '', updatedAt: newPDF.createdAt });
      toast('PDF uploaded! Processing...', 'info');
      pollStatus(newPDF._id);
    } catch (err: any) {
      toast(err.response?.data?.message || 'Upload failed', 'error');
    } finally {
      setUploadProgress(0);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await pdfApi.delete(id);
      removePDF(id);
      toast('PDF deleted', 'info');
    } catch {
      toast('Failed to delete PDF', 'error');
    }
  };

  const handleRename = async (id: string, name: string) => {
    try {
      await pdfApi.rename(id, name);
      updatePDF(id, { originalName: name });
      toast('Renamed successfully', 'success');
    } catch {
      toast('Failed to rename PDF', 'error');
    }
  };

  const handleSearch = (query: string) => {
    setSearchQuery(query);
    loadPDFs(query || undefined);
  };

  const filtered = searchQuery
    ? pdfs.filter((p) => p.originalName.toLowerCase().includes(searchQuery.toLowerCase()))
    : pdfs;

  return (
    <div className="min-h-screen bg-surface-950">
      <Navbar />

      <main className="max-w-6xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold text-white flex items-center gap-3">
              <Brain className="w-8 h-8 text-brand-400" />
              My Library
            </h1>
            <p className="text-surface-400 mt-1 text-sm">{pdfs.length} document{pdfs.length !== 1 ? 's' : ''}</p>
          </div>
        </div>

        {/* Upload zone */}
        <div className="mb-8">
          <UploadZone onUpload={handleUpload} />
          {uploadProgress > 0 && uploadProgress < 100 && (
            <div className="mt-3">
              <div className="flex justify-between text-xs text-surface-400 mb-1">
                <span>Uploading...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-1.5 bg-surface-800 rounded-full overflow-hidden">
                <div className="h-full bg-brand-500 rounded-full transition-all duration-300" style={{ width: `${uploadProgress}%` }} />
              </div>
            </div>
          )}
        </div>

        {/* Search */}
        <div className="relative mb-6">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-400" />
          <input
            id="pdf-search"
            type="text"
            value={searchQuery}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="Search PDFs..."
            className="input-field pl-10"
          />
        </div>

        {/* Grid */}
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-brand-400 animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20">
            <FileText className="w-12 h-12 text-surface-600 mx-auto mb-4" />
            <p className="text-surface-300 font-medium">
              {searchQuery ? 'No PDFs match your search' : 'No PDFs yet'}
            </p>
            <p className="text-surface-500 text-sm mt-1">
              {searchQuery ? 'Try a different search term' : 'Upload your first PDF above to get started'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((pdf) => (
              <PDFCard
                key={pdf._id}
                pdf={pdf}
                onDelete={handleDelete}
                onRename={handleRename}
                onOpen={(id) => navigate(`/study/${id}`)}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
