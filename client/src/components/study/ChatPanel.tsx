import { useState, useRef, useEffect, FormEvent } from 'react';
import { Send, Loader2, Bot, User, Trash2, MessageSquare } from 'lucide-react';
import { aiApi } from '../../services/api';
import { useToast } from '../Toast';
import { ChatMessage } from '../../types';

interface ChatPanelProps {
  pdfId: string;
}

function MessageBubble({ msg }: { msg: ChatMessage }) {
  const isUser = msg.role === 'user';
  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : ''} animate-fade-in`}>
      <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${isUser ? 'bg-brand-600' : 'bg-surface-700'}`}>
        {isUser ? <User className="w-3.5 h-3.5 text-white" /> : <Bot className="w-3.5 h-3.5 text-brand-300" />}
      </div>
      <div className={`max-w-[85%] px-4 py-3 rounded-2xl text-sm leading-relaxed
        ${isUser ? 'bg-brand-600 text-white rounded-tr-sm' : 'bg-surface-800 text-surface-100 rounded-tl-sm border border-surface-700'}`}>
        <p className="whitespace-pre-wrap">{msg.content}</p>
        <p className={`text-xs mt-1.5 ${isUser ? 'text-brand-200' : 'text-surface-500'}`}>
          {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </p>
      </div>
    </div>
  );
}

export function ChatPanel({ pdfId }: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  useEffect(() => {
    aiApi.getChatHistory(pdfId)
      .then((res) => setMessages(res.data.data.history || []))
      .catch(() => {})
      .finally(() => setInitialLoading(false));
  }, [pdfId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userMsg: ChatMessage = {
      role: 'user',
      content: input.trim(),
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const history = messages.slice(-10).map((m) => ({ role: m.role, content: m.content }));
      const res = await aiApi.chat(pdfId, userMsg.content, history);
      const assistantMsg: ChatMessage = {
        role: 'assistant',
        content: res.data.data.reply,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      toast(err.response?.data?.message || 'AI chat failed', 'error');
      setMessages((prev) => prev.slice(0, -1)); // Remove user message on error
    } finally {
      setLoading(false);
    }
  };

  const clearHistory = async () => {
    try {
      await aiApi.clearChatHistory(pdfId);
      setMessages([]);
      toast('Chat history cleared', 'info');
    } catch {
      toast('Failed to clear history', 'error');
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-surface-800">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-brand-400" />
          <span className="text-sm font-medium text-white">AI Chat</span>
        </div>
        {messages.length > 0 && (
          <button onClick={clearHistory} className="btn-ghost py-1 px-2 text-xs text-surface-400">
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {initialLoading ? (
          <div className="flex items-center justify-center h-full">
            <Loader2 className="w-6 h-6 text-brand-400 animate-spin" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <div className="w-14 h-14 rounded-2xl bg-brand-900/40 border border-brand-800/50 flex items-center justify-center mb-4">
              <Bot className="w-7 h-7 text-brand-400" />
            </div>
            <p className="text-white font-medium text-sm">Ask anything about this PDF</p>
            <p className="text-surface-400 text-xs mt-1.5 leading-relaxed">
              I'll answer from the document first, and clearly note when I use general knowledge.
            </p>
          </div>
        ) : (
          messages.map((msg, i) => <MessageBubble key={i} msg={msg} />)
        )}

        {loading && (
          <div className="flex gap-3 animate-fade-in">
            <div className="w-7 h-7 rounded-full bg-surface-700 flex items-center justify-center shrink-0">
              <Bot className="w-3.5 h-3.5 text-brand-300" />
            </div>
            <div className="bg-surface-800 border border-surface-700 rounded-2xl rounded-tl-sm px-4 py-3">
              <div className="flex gap-1.5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="w-2 h-2 bg-brand-400 rounded-full animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />
                ))}
              </div>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form onSubmit={sendMessage} className="p-4 border-t border-surface-800">
        <div className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about the PDF..."
            className="input-field flex-1 py-2.5 text-sm"
            disabled={loading}
          />
          <button type="submit" disabled={loading || !input.trim()} className="btn-primary px-3 py-2.5">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </div>
      </form>
    </div>
  );
}
