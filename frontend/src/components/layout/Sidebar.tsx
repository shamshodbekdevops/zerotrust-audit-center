import {
  Activity,
  ChevronLeft,
  ChevronRight,
  FileBarChart2,
  FlaskConical,
  Laptop,
  LayoutDashboard,
  Network,
  Radio,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { PageId } from '../../types';

interface NavItem {
  id: PageId;
  label: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', subtitle: 'Boshqaruv paneli', icon: LayoutDashboard },
  { id: 'architecture', label: 'Live Architecture', subtitle: 'Jonli Zero Trust oqimi', icon: Network },
  { id: 'devices', label: 'Identity & Devices', subtitle: 'Shaxs va qurilmalar', icon: Laptop },
  { id: 'access-lab', label: 'Access Request Lab', subtitle: 'Kirish va Continuous Eval', icon: FlaskConical },
  { id: 'sessions', label: 'Active Sessions', subtitle: 'Policy Administrator', icon: Activity },
  { id: 'audit', label: 'Security Audit', subtitle: 'Mustaqil audit testlari', icon: ShieldAlert },
  { id: 'monitoring', label: 'Live Monitoring', subtitle: 'WebSocket hodisalar', icon: Radio },
  { id: 'reports', label: 'Audit Reports', subtitle: 'Hisobotlar va eksport', icon: FileBarChart2 },
];

interface SidebarProps {
  activePage: PageId;
  onSelect: (id: PageId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export function Sidebar({ activePage, onSelect, collapsed, onToggleCollapse }: SidebarProps) {
  return (
    <aside
      className={`no-print fixed inset-y-0 left-0 z-30 flex flex-col bg-white border-r border-slate-200 transition-all duration-200 ${
        collapsed ? 'w-[74px]' : 'w-64'
      }`}
    >
      {/* Brand header */}
      <div className="h-16 flex items-center justify-between px-4 border-b border-slate-100">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-600 flex items-center justify-center shadow-sm shrink-0">
            <ShieldCheck className="h-5 w-5 text-white" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 tracking-tight truncate">ZeroTrust</p>
              <p className="text-[11px] font-medium text-indigo-600 truncate">Audit Center</p>
            </div>
          )}
        </div>
        <button
          onClick={onToggleCollapse}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
          title={collapsed ? 'Kengaytirish' : 'Yig‘ish'}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      {/* Navigation items */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelect(item.id)}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all ${
                active
                  ? 'bg-gradient-to-r from-blue-50 to-indigo-50/70 text-blue-700 border border-blue-200/80 shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 border border-transparent'
              }`}
            >
              <Icon
                className={`h-[18px] w-[18px] shrink-0 ${
                  active ? 'text-blue-600' : 'text-slate-400'
                }`}
              />
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <p className={`text-[13px] leading-tight truncate ${active ? 'font-semibold' : 'font-medium'}`}>
                    {item.label}
                  </p>
                  <p className="text-[10.5px] text-slate-400 truncate mt-0.5">{item.subtitle}</p>
                </div>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer standard badge */}
      {!collapsed && (
        <div className="p-3 m-3 rounded-xl bg-slate-50 border border-slate-200/80">
          <p className="text-[11px] font-semibold text-slate-700">NIST SP 800-207</p>
          <p className="text-[10.5px] text-slate-500 mt-0.5 leading-snug">
            OPA + Keycloak + PEP Gateway + Docker Microsegmentation
          </p>
        </div>
      )}
    </aside>
  );
}
