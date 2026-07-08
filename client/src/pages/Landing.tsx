import { Link } from 'react-router-dom';
import { Brain, Zap, BookOpen, Network, Mic, ArrowRight, Sparkles, Shield, FileText } from 'lucide-react';

const features = [
  {
    icon: Brain,
    title: 'AI Chat',
    desc: 'Ask anything about your PDF. Get precise answers grounded in the document.',
    color: 'text-brand-400',
    bg: 'bg-brand-900/30',
  },
  {
    icon: FileText,
    title: 'Smart Summary',
    desc: 'Generate short, detailed, or bullet-point summaries in seconds.',
    color: 'text-purple-400',
    bg: 'bg-purple-900/30',
  },
  {
    icon: Network,
    title: 'Mind Map',
    desc: 'Visualize concepts and connections with interactive mind maps.',
    color: 'text-emerald-400',
    bg: 'bg-emerald-900/30',
  },
  {
    icon: Mic,
    title: 'Podcast',
    desc: 'Transform any PDF into an engaging audio podcast conversation.',
    color: 'text-orange-400',
    bg: 'bg-orange-900/30',
  },
];

export function Landing() {
  return (
    <div className="min-h-screen bg-surface-950 overflow-hidden">
      {/* Background */}
      <div className="fixed inset-0 bg-grid-pattern bg-grid opacity-40 pointer-events-none" />
      <div className="fixed top-1/4 left-1/4 w-96 h-96 bg-brand-600/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="fixed bottom-1/4 right-1/4 w-80 h-80 bg-purple-600/10 rounded-full blur-[100px] pointer-events-none" />

      {/* Nav */}
      <nav className="relative z-10 flex items-center justify-between px-6 py-4 max-w-7xl mx-auto">
        <div className="flex items-center gap-2.5 font-bold text-white">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center shadow-lg shadow-brand-900/50">
            <Brain className="w-5 h-5 text-white" />
          </div>
          <span className="text-xl tracking-tight">SynthMind</span>
        </div>
        <div className="flex items-center gap-3">
          <Link to="/login" className="btn-ghost">Sign in</Link>
          <Link to="/register" className="btn-primary">
            Get started free <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </nav>

      {/* Hero */}
      <section className="relative z-10 max-w-5xl mx-auto text-center px-6 pt-24 pb-16">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-brand-700/50 bg-brand-900/20 text-brand-300 text-xs font-medium mb-8 animate-fade-in">
          <Sparkles className="w-3.5 h-3.5" />
          Powered by DeepSeek, Gemini & more
        </div>

        <h1 className="text-5xl md:text-7xl font-extrabold text-white leading-tight tracking-tight mb-6 animate-slide-up">
          Study Smarter with{' '}
          <span className="bg-gradient-to-r from-brand-400 via-purple-400 to-brand-300 bg-clip-text text-transparent">
            AI
          </span>
        </h1>

        <p className="text-xl text-surface-300 max-w-2xl mx-auto mb-10 leading-relaxed animate-slide-up">
          Upload any PDF and unlock AI-powered chat, instant summaries, interactive mind maps, and podcast-style audio — all in one place.
        </p>

        <div className="flex items-center justify-center gap-4 animate-slide-up">
          <Link to="/register" className="btn-primary text-base px-6 py-3">
            Start for free <ArrowRight className="w-5 h-5" />
          </Link>
          <Link to="/login" className="btn-secondary text-base px-6 py-3">
            Sign in
          </Link>
        </div>
      </section>

      {/* Features */}
      <section className="relative z-10 max-w-6xl mx-auto px-6 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {features.map((f) => (
            <div key={f.title} className="card p-6 hover:border-surface-600 transition-all duration-300 hover:-translate-y-1 group">
              <div className={`w-11 h-11 rounded-xl ${f.bg} flex items-center justify-center mb-4 group-hover:scale-110 transition-transform`}>
                <f.icon className={`w-5 h-5 ${f.color}`} />
              </div>
              <h3 className="font-semibold text-white mb-2">{f.title}</h3>
              <p className="text-sm text-surface-300 leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="relative z-10 max-w-3xl mx-auto px-6 py-16 text-center">
        <div className="card p-10 bg-gradient-to-br from-brand-900/40 to-surface-900 border-brand-800/50">
          <Shield className="w-10 h-10 text-brand-400 mx-auto mb-4" />
          <h2 className="text-3xl font-bold text-white mb-3">Ready to study smarter?</h2>
          <p className="text-surface-300 mb-8">Join thousands of students using AI to master any subject.</p>
          <Link to="/register" className="btn-primary text-base px-8 py-3 inline-flex">
            Create free account <ArrowRight className="w-5 h-5" />
          </Link>
        </div>
      </section>

      <footer className="relative z-10 text-center py-8 text-surface-500 text-sm border-t border-surface-800">
        <div className="flex items-center justify-center gap-2">
          <Brain className="w-4 h-4 text-brand-500" />
          SynthMind — AI Study Platform
        </div>
      </footer>
    </div>
  );
}
