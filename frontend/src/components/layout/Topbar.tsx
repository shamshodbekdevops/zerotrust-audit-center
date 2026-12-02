import { LogIn, LogOut, Shield, Wifi, WifiOff } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { PageId } from '../../types';
import { NAV_ITEMS } from './Sidebar';

interface TopbarProps {
  activePage: PageId;
}

export function Topbar({ activePage }: TopbarProps) {
  const { user, isAuthenticated, openLoginModal, logout } = useAuth();
  const { connected } = useWebSocket();
  const currentNav = NAV_ITEMS.find((n) => n.id === activePage);

  return (
    <header className="no-print sticky top-0 z-20 h-16 bg-white/90 backdrop-blur-md border-b border-slate-200 px-6 flex items-center justify-between">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
            {currentNav?.label}
          </h1>
          <span className="hidden sm:inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            {currentNav?.subtitle}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {/* Live WebSocket Status */}
        <div
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
            connected
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-amber-50 border-amber-200 text-amber-700'
          }`}
        >
          {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">{connected ? 'Jonli aloqa faol' : 'Qayta ulanmoqda...'}</span>
        </div>

        {/* Auth Control */}
        {isAuthenticated && user ? (
          <div className="flex items-center gap-2.5 pl-2 border-l border-slate-200">
            <div className="hidden md:block text-right">
              <p className="text-xs font-semibold text-slate-900 leading-none">{user.full_name}</p>
              <p className="text-[11px] text-indigo-600 font-medium mt-0.5 uppercase tracking-wide">
                {user.role}
              </p>
            </div>
            <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center text-xs font-bold shadow-sm">
              <Shield className="h-4 w-4" />
            </div>
            <button
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden sm:inline">Chiqish</span>
            </button>
          </div>
        ) : (
          <button
            onClick={openLoginModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:from-blue-700 hover:to-indigo-700 transition-all"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Tizimga kirish (Keycloak)</span>
          </button>
        )}
      </div>
    </header>
  );
}
