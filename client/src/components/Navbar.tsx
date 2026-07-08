import { Link, useNavigate } from 'react-router-dom';
import { Brain, LogOut, User, BookOpen } from 'lucide-react';
import { useAuthStore } from '../stores/authStore';
import { useToast } from './Toast';

export function Navbar() {
  const { user, logout } = useAuthStore();
  const { toast } = useToast();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    toast('Logged out successfully', 'info');
    navigate('/');
  };

  return (
    <nav className="h-14 border-b border-surface-800 bg-surface-950/80 backdrop-blur-md flex items-center px-4 gap-4 z-40 sticky top-0">
      <Link to="/dashboard" className="flex items-center gap-2.5 font-bold text-white hover:text-brand-300 transition-colors">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center">
          <Brain className="w-5 h-5 text-white" />
        </div>
        <span className="text-lg tracking-tight">SynthMind</span>
      </Link>

      <div className="flex-1" />

      {user && (
        <div className="flex items-center gap-3">
          <Link to="/dashboard" className="btn-ghost text-xs">
            <BookOpen className="w-4 h-4" />
            My PDFs
          </Link>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-800 border border-surface-700">
            <div className="w-6 h-6 rounded-full bg-brand-600 flex items-center justify-center">
              <User className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="text-sm text-surface-200 max-w-[120px] truncate">{user.name}</span>
          </div>

          <button onClick={handleLogout} className="btn-ghost text-red-400 hover:text-red-300 hover:bg-red-900/20">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      )}
    </nav>
  );
}
