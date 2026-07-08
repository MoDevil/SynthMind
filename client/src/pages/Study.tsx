import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, MessageSquare, FileText, Network, Mic, Brain, Loader2, AlertCircle } from 'lucide-react';
import { pdfApi } from '../services/api';
import { useToast } from '../components/Toast';
import { Navbar } from '../components/Navbar';
import { PDFViewer } from '../components/study/PDFViewer';
import { ChatPanel } from '../components/study/ChatPanel';
import { SummaryPanel } from '../components/study/SummaryPanel';
import { MindMapPanel } from '../components/study/MindMapPanel';
import { PodcastPanel } from '../components/study/PodcastPanel';
import { QuizPanel } from '../components/study/QuizPanel';
import { PDF } from '../types';

type Tab = 'chat' | 'summary' | 'mindmap' | 'podcast' | 'quiz';

const TABS: { id: Tab; icon: typeof MessageSquare; label: string; color: string }[] = [
  { id: 'chat', icon: MessageSquare, label: 'Chat', color: 'text-brand-400' },
  { id: 'summary', icon: FileText, label: 'Summary', color: 'text-purple-400' },
  { id: 'mindmap', icon: Network, label: 'Mind Map', color: 'text-emerald-400' },
  { id: 'podcast', icon: Mic, label: 'Podcast', color: 'text-orange-400' },
  { id: 'quiz', icon: Brain, label: 'Quiz', color: 'text-pink-400' },
];

export function Study() {
  const { pdfId } = useParams<{ pdfId: string }>();
  const [pdf, setPDF] = useState<PDF | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>('chat');
  const { toast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (!pdfId) return;
    setLoading(true);
    pdfApi.get(pdfId)
      .then((res) => setPDF(res.data.data.pdf))
      .catch((err) => {
        toast(err.response?.data?.message || 'Failed to load PDF', 'error');
        navigate('/dashboard');
      })
      .finally(() => setLoading(false));
  }, [pdfId, navigate, toast]);

  // Keep parent pdf state in sync with generated artifacts so cached data
  // survives tab switches without requiring a backend re-fetch.
  const handleCacheUpdate = useCallback((key: string, value: string) => {
    setPDF((prev) => prev ? { ...prev, [key]: value } : prev);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-surface-950 flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-10 h-10 text-brand-400 animate-spin mx-auto mb-3" />
          <p className="text-surface-400">Loading study session...</p>
        </div>
      </div>
    );
  }

  if (!pdf) return null;

  if (pdf.status !== 'ready') {
    return (
      <div className="min-h-screen bg-surface-950 flex items-center justify-center">
        <div className="card p-10 text-center max-w-sm">
          {pdf.status === 'error' ? (
            <>
              <AlertCircle className="w-12 h-12 text-red-400 mx-auto mb-4" />
              <p className="text-white font-medium">Processing Failed</p>
              <p className="text-surface-400 text-sm mt-1">{pdf.errorMessage}</p>
            </>
          ) : (
            <>
              <Loader2 className="w-12 h-12 text-brand-400 animate-spin mx-auto mb-4" />
              <p className="text-white font-medium">Processing PDF...</p>
              <p className="text-surface-400 text-sm mt-1">Please wait while we prepare your document</p>
            </>
          )}
          <Link to="/dashboard" className="btn-secondary mt-6 inline-flex">
            <ArrowLeft className="w-4 h-4" />
            Back to Library
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-surface-950 overflow-hidden">
      {/* Header */}
      <div className="h-12 border-b border-surface-800 bg-surface-950/90 backdrop-blur-md flex items-center px-4 gap-3 shrink-0 z-30">
        <Link to="/dashboard" className="btn-ghost py-1.5 px-2 text-surface-400">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center">
            <Brain className="w-3.5 h-3.5 text-white" />
          </div>
          <span className="font-semibold text-white text-sm">SynthMind</span>
        </div>
        <div className="h-4 w-px bg-surface-700" />
        <span className="text-surface-300 text-sm truncate max-w-[300px]" title={pdf.originalName}>
          {pdf.originalName}
        </span>
        {pdf.pageCount > 0 && (
          <span className="badge-blue text-xs">{pdf.pageCount} pages</span>
        )}
      </div>

      {/* Main layout: PDF | AI Panel */}
      <div className="flex flex-1 overflow-hidden">
        {/* PDF Viewer (2/3 width) */}
        <div className="flex-1 overflow-hidden border-r border-surface-800">
          <PDFViewer pdfId={pdfId!} />
        </div>

        {/* AI Panel (1/3 width) */}
        <div className="w-[420px] flex flex-col shrink-0">
          {/* Tab bar */}
          <div className="flex border-b border-surface-800 bg-surface-950/80">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 flex flex-col items-center gap-1 py-2.5 text-xs font-medium transition-all duration-200
                  ${activeTab === tab.id
                    ? 'text-white border-b-2 border-brand-500 bg-surface-800/50'
                    : 'text-surface-400 hover:text-surface-200 hover:bg-surface-800/30 border-b-2 border-transparent'
                  }`}
              >
                <tab.icon className={`w-4 h-4 ${activeTab === tab.id ? tab.color : ''}`} />
                {tab.label}
              </button>
            ))}
          </div>

          {/* Panel content */}
          <div className="flex-1 overflow-hidden">
            {activeTab === 'chat' && <ChatPanel pdfId={pdfId!} />}
            {activeTab === 'summary' && <SummaryPanel pdfId={pdfId!} pdf={pdf} onCacheUpdate={handleCacheUpdate} />}
            {activeTab === 'mindmap' && <MindMapPanel pdfId={pdfId!} pdf={pdf} onCacheUpdate={handleCacheUpdate} />}
            {activeTab === 'podcast' && <PodcastPanel pdfId={pdfId!} pdf={pdf} onCacheUpdate={handleCacheUpdate} />}
            {activeTab === 'quiz' && <QuizPanel pdfId={pdfId!} pdf={pdf} onCacheUpdate={handleCacheUpdate} />}
          </div>
        </div>
      </div>
    </div>
  );
}
