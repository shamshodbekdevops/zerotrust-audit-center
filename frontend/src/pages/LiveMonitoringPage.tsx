import { useEffect, useMemo, useState } from 'react';
import { Radio, Search } from 'lucide-react';
import { apiRequest } from '../api/client';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useWebSocket } from '../context/WebSocketContext';
import { SecurityEvent } from '../types';

const EVENT_TYPES = [
  'ALL',
  'Authentication Success',
  'Authentication Failed',
  'Access Allowed',
  'Access Denied',
  'Device Risk Changed',
  'Policy Re-evaluated',
  'Session Revoked',
  'Audit Started',
  'Audit Completed',
];

export function LiveMonitoringPage() {
  const { connected, liveEvents } = useWebSocket();
  const [initialEvents, setInitialEvents] = useState<SecurityEvent[]>([]);
  const [eventTypeFilter, setEventTypeFilter] = useState('ALL');
  const [decisionFilter, setDecisionFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedEvent, setSelectedEvent] = useState<SecurityEvent | null>(null);

  useEffect(() => {
    apiRequest<SecurityEvent[]>('/api/v1/events?limit=150')
      .then(setInitialEvents)
      .catch(() => {});
  }, []);

  const mergedEvents = useMemo(() => {
    const byId = new Map<number, SecurityEvent>();
    for (const e of initialEvents) byId.set(e.id, e);
    for (const e of liveEvents) byId.set(e.id, e);
    return Array.from(byId.values()).sort((a, b) => b.id - a.id);
  }, [initialEvents, liveEvents]);

  const filtered = useMemo(() => {
    return mergedEvents.filter((ev) => {
      if (eventTypeFilter !== 'ALL' && ev.event_type !== eventTypeFilter) return false;
      if (decisionFilter !== 'ALL' && ev.decision !== decisionFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${ev.request_id} ${ev.username || ''} ${ev.device_id || ''} ${ev.resource || ''} ${ev.reason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mergedEvents, eventTypeFilter, decisionFilter, search]);

  return (
    <div className="space-y-5">
      {/* Filters Bar */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Live Security Monitoring (WebSocket)</h2>
            <p className="text-xs text-slate-500">
              {connected ? 'Real vaqt oqimi ulangan — barcha hodisalar avtomatik tushadi' : 'WebSocket qayta ulanmoqda...'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Request ID, foydalanuvchi, qurilma..."
              className="rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none w-56"
            />
          </div>

          <select
            value={eventTypeFilter}
            onChange={(e) => setEventTypeFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium"
          >
            {EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t === 'ALL' ? 'Barcha hodisa turlari' : t}
              </option>
            ))}
          </select>

          <select
            value={decisionFilter}
            onChange={(e) => setDecisionFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium"
          >
            <option value="ALL">Barcha qarorlar</option>
            <option value="ALLOW">ALLOW</option>
            <option value="DENY">DENY</option>
            <option value="REVOKED">REVOKED</option>
            <option value="INFO">INFO</option>
          </select>
        </div>
      </div>

      {/* Events Table */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-card">
        {filtered.length === 0 ? (
          <EmptyState
            icon={Radio}
            title="Hozircha mos xavfsizlik hodisalari yo‘q"
            description="Autentifikatsiya, kirish so'rovlari, qurilma o'zgarishlari va audit hodisalari shu yerda real vaqtda ko'rinadi."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                  <th className="py-2.5 px-3">Vaqt</th>
                  <th className="py-2.5 px-3">Request ID</th>
                  <th className="py-2.5 px-3">Hodisa turi</th>
                  <th className="py-2.5 px-3">Foydalanuvchi</th>
                  <th className="py-2.5 px-3">Qurilma / Resurs</th>
                  <th className="py-2.5 px-3">Qaror</th>
                  <th className="py-2.5 px-3">Sabab</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((ev) => (
                  <tr
                    key={ev.id}
                    onClick={() => setSelectedEvent(ev)}
                    className="cursor-pointer hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-indigo-700 whitespace-nowrap">
                      {ev.request_id}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">{ev.event_type}</td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                      {ev.username || '—'}
                      {ev.role && <span className="ml-1 text-[10px] text-slate-400">({ev.role})</span>}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {ev.device_id || '—'} → {ev.resource || '—'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <StatusBadge status={ev.decision} />
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 max-w-md truncate" title={ev.reason}>
                      {ev.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Event Details Modal */}
      <Modal
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        title={selectedEvent ? `${selectedEvent.event_type} (${selectedEvent.request_id})` : ''}
        subtitle={selectedEvent ? new Date(selectedEvent.timestamp).toLocaleString() : ''}
      >
        {selectedEvent && (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={selectedEvent.decision} size="md" />
              <span className="font-mono bg-slate-100 px-2.5 py-1 rounded-lg">
                HTTP {selectedEvent.http_status}
              </span>
              <span className="font-mono bg-slate-100 px-2.5 py-1 rounded-lg">
                {selectedEvent.response_time_ms} ms
              </span>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
              <p>
                <span className="font-semibold">Foydalanuvchi:</span> {selectedEvent.username || '—'} (
                {selectedEvent.role || '—'})
              </p>
              <p>
                <span className="font-semibold">Qurilma:</span> {selectedEvent.device_id || '—'}
              </p>
              <p>
                <span className="font-semibold">Resurs:</span> {selectedEvent.resource || '—'}
              </p>
              <p>
                <span className="font-semibold">Sabab:</span> {selectedEvent.reason}
              </p>
            </div>
            {selectedEvent.details && (
              <div>
                <p className="font-semibold text-slate-700 mb-1">Sanitized Metadata (Token/Parol/MFA maxfiy ma’lumotlarisiz):</p>
                <pre className="rounded-xl bg-slate-900 text-slate-100 p-3 text-[11px] font-mono overflow-x-auto max-h-64">
                  {JSON.stringify(selectedEvent.details, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
