import { useEffect, useState } from 'react';
import { Activity, Ban, Clock, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../api/client';
import { EmptyState } from '../components/ui/EmptyState';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useWebSocket } from '../context/WebSocketContext';
import { UserSession } from '../types';

export function ActiveSessionsPage() {
  const { user, openLoginModal } = useAuth();
  const { addToast } = useToast();
  const { eventTick } = useWebSocket();

  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<UserSession[]>('/api/v1/sessions')
      .then((res) => {
        setSessions(res);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [eventTick]);

  const handleRevoke = async (sessionId: string) => {
    if (user?.role !== 'admin') {
      addToast('Admin huquqi kerak', 'Sessiyani faqat Administrator bekor qila oladi.', 'warning');
      if (!user) openLoginModal();
      return;
    }
    try {
      await apiRequest(`/api/v1/sessions/${sessionId}/revoke`, { method: 'POST' });
      addToast('Sessiya bekor qilindi', `${sessionId} Policy Administrator tomonidan REVOKED qilindi.`, 'warning');
    } catch (err) {
      addToast('Xatolik', err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  };

  const activeCount = sessions.filter((s) => s.status === 'ACTIVE').length;
  const revokedCount = sessions.filter((s) => s.status === 'REVOKED').length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-card flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">Jami sessiyalar</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{sessions.length}</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Activity className="h-5 w-5" />
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-card flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">Faol (ACTIVE)</p>
            <p className="text-2xl font-bold text-emerald-700 mt-1">{activeCount}</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <ShieldCheck className="h-5 w-5" />
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-card flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">Bekor qilingan (REVOKED)</p>
            <p className="text-2xl font-bold text-red-700 mt-1">{revokedCount}</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
            <Ban className="h-5 w-5" />
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-card">
        <div className="mb-4">
          <h2 className="text-sm font-bold text-slate-900">Policy Administrator — Sessiyalar Reestri</h2>
          <p className="text-xs text-slate-500">
            Qurilma xavfi o‘zgarganda PA barcha tegishli sessiyalarni qayta baholaydi va kechikish vaqtini o‘lchaydi
          </p>
        </div>

        {loading ? (
          <Skeleton className="h-44 w-full" />
        ) : sessions.length === 0 ? (
          <EmptyState
            icon={Clock}
            title="Hozircha sessiyalar mavjud emas"
            description="Foydalanuvchi tizimga kirganda yoki Access Request Lab orqali resursga ulanganda faol sessiyalar bu yerda ko'rinadi."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                  <th className="py-2.5 px-3">Session ID</th>
                  <th className="py-2.5 px-3">Foydalanuvchi</th>
                  <th className="py-2.5 px-3">Qurilma</th>
                  <th className="py-2.5 px-3">Oxirgi resurs</th>
                  <th className="py-2.5 px-3">Holat</th>
                  <th className="py-2.5 px-3">Revoke / Block Latency</th>
                  <th className="py-2.5 px-3">Sabab</th>
                  <th className="py-2.5 px-3 text-right">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3 font-mono font-semibold text-indigo-700">{s.id}</td>
                    <td className="py-3 px-3">
                      <span className="font-semibold text-slate-900">{s.username}</span>
                      <span className="ml-1.5 text-[10px] uppercase text-slate-400">({s.role})</span>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700">{s.device_id}</td>
                    <td className="py-3 px-3 font-mono text-slate-600">{s.last_resource || '—'}</td>
                    <td className="py-3 px-3">
                      <StatusBadge status={s.status} />
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-600">
                      {s.revocation_latency_ms !== undefined && s.revocation_latency_ms !== null
                        ? `PA: ${s.revocation_latency_ms} ms`
                        : '—'}
                      {s.block_latency_ms !== undefined && s.block_latency_ms !== null && (
                        <span className="block text-rose-700">PEP: {s.block_latency_ms} ms</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-600 max-w-xs truncate" title={s.revocation_reason || ''}>
                      {s.revocation_reason || 'Siyosatga muvofiq faol'}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {s.status === 'ACTIVE' && (
                        <button
                          onClick={() => handleRevoke(s.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                        >
                          <Ban className="h-3 w-3" />
                          Bekor qilish
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
