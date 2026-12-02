import { useEffect, useState } from 'react';
import { Download, FileBarChart2, FileSpreadsheet, Info, Printer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../api/client';
import { EmptyState } from '../components/ui/EmptyState';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useWebSocket } from '../context/WebSocketContext';
import { AuditRun } from '../types';

export function AuditReportsPage() {
  const { eventTick } = useWebSocket();
  const [runs, setRuns] = useState<AuditRun[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<AuditRun[]>('/api/v1/audit/runs')
      .then((res) => {
        setRuns(res);
        if (!selectedId && res.length > 0) setSelectedId(res[0].id);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [eventTick]);

  const selectedRun = runs.find((r) => r.id === selectedId) || runs[0] || null;
  const previousRun = selectedRun ? runs[runs.findIndex((r) => r.id === selectedRun.id) + 1] || null : null;

  const comparisonData = runs
    .slice(0, 6)
    .reverse()
    .map((r) => ({
      id: r.id.replace(/^AUD-\d+-/, ''),
      score: r.overall_score,
      passed: r.passed_count,
      failed: r.failed_count,
    }));

  if (loading) {
    return <Skeleton className="h-72 w-full" />;
  }

  if (runs.length === 0) {
    return (
      <EmptyState
        icon={FileBarChart2}
        title="Audit hisobotlari hali mavjud emas"
        description="Security Audit bo'limida Run Full Audit tugmasini bosib birinchi mustaqil auditni o'tkazing. Natijalar SQLite bazasida saqlanadi."
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Audit History & Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 no-print">
        <div className="lg:col-span-5 rounded-2xl bg-white border border-slate-200 p-5 shadow-card">
          <h2 className="text-sm font-bold text-slate-900 mb-1">Audit Tarixi (SQLite)</h2>
          <p className="text-xs text-slate-500 mb-3">Batafsil hisobotni ko‘rish uchun birini tanlang</p>
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {runs.map((r) => {
              const active = selectedRun?.id === r.id;
              return (
                <button
                  key={r.id}
                  onClick={() => setSelectedId(r.id)}
                  className={`w-full text-left rounded-xl border p-3 transition-all ${
                    active
                      ? 'border-blue-500 bg-blue-50/50 shadow-sm'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-slate-900">{r.id}</span>
                    <StatusBadge status={r.status} />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1.5">
                    <span>{new Date(r.started_at).toLocaleString()}</span>
                    <span className="font-bold text-indigo-700">{r.overall_score}% ({r.passed_count}/{r.total_tests})</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl bg-white border border-slate-200 p-5 shadow-card">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Oldingi va Yangi Audit Natijalari Taqqoslanishi</h2>
              <p className="text-xs text-slate-500">Oxirgi auditlar bo‘yicha ball va testlar dinamikasi</p>
            </div>
            {selectedRun && previousRun && (
              <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg">
                Farq: {(selectedRun.overall_score - previousRun.overall_score).toFixed(1)}%
              </span>
            )}
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="id" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="score" name="Ball (%)" fill="#4F46E5" radius={[6, 6, 0, 0]} />
                <Bar dataKey="passed" name="PASS soni" fill="#10B981" radius={[6, 6, 0, 0]} />
                <Bar dataKey="failed" name="FAIL soni" fill="#EF4444" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Detailed Printable Report */}
      {selectedRun && (
        <div className="rounded-2xl bg-white border border-slate-200 p-6 shadow-card space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                ZeroTrust Audit Center — Rasmiy Laboratoriya Hisoboti
              </p>
              <h2 className="text-lg font-extrabold text-slate-900 mt-0.5">{selectedRun.id}</h2>
              <p className="text-xs text-slate-500 mt-1">
                Sana: {new Date(selectedRun.started_at).toLocaleString()} · Davomiyligi:{' '}
                {selectedRun.duration_ms ? `${selectedRun.duration_ms} ms` : '—'} · Auditor:{' '}
                <span className="font-semibold text-slate-700">{selectedRun.triggered_by}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 no-print">
              <a
                href={`/api/v1/audit/runs/${selectedRun.id}/export?format=json`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                JSON Eksport
              </a>
              <a
                href={`/api/v1/audit/runs/${selectedRun.id}/export?format=csv`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                CSV Eksport
              </a>
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Printer className="h-3.5 w-3.5" />
                Chop etish / PDF
              </button>
            </div>
          </div>

          {/* Summary stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <p className="text-slate-500">Audit Balli</p>
              <p className="text-xl font-extrabold text-indigo-700 mt-0.5">{selectedRun.overall_score}%</p>
            </div>
            <div className="rounded-xl bg-emerald-50/50 border border-emerald-200 p-3">
              <p className="text-emerald-800">PASS</p>
              <p className="text-xl font-extrabold text-emerald-700 mt-0.5">{selectedRun.passed_count}</p>
            </div>
            <div className="rounded-xl bg-red-50/50 border border-red-200 p-3">
              <p className="text-red-800">FAIL</p>
              <p className="text-xl font-extrabold text-red-700 mt-0.5">{selectedRun.failed_count}</p>
            </div>
            <div className="rounded-xl bg-amber-50/50 border border-amber-200 p-3">
              <p className="text-amber-800">ERROR</p>
              <p className="text-xl font-extrabold text-amber-700 mt-0.5">{selectedRun.error_count}</p>
            </div>
          </div>

          {/* Separation of Real vs Simulated Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-3.5">
              <p className="font-bold text-emerald-900">Real tekshirilgan xavfsizlik mexanizmlari:</p>
              <ul className="list-disc pl-4 mt-1.5 space-y-1 text-emerald-950">
                <li>Keycloak OIDC JWT imzo va TOTP MFA tekshiruvi (T1, T7, T8)</li>
                <li>OPA Rego Default Deny & Least Privilege RBAC (T2)</li>
                <li>Docker <code className="font-mono">internal: true</code> tarmoq mikrosegmentatsiyasi (T6)</li>
                <li>OPA javob bermaganda Fail-Closed himoyasi (T9)</li>
              </ul>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50/30 p-3.5">
              <p className="font-bold text-blue-900">Simulyatsiya qilingan qurilma atributlari qatnashgan testlar:</p>
              <ul className="list-disc pl-4 mt-1.5 space-y-1 text-blue-950">
                <li>Device Posture Verification — SQLite bazadagi laboratoriya qurilma holati (T3)</li>
                <li>Continuous Evaluation — qurilma xavfini dinamik High Risk qilish (T4)</li>
                <li>Dynamic Access Revocation — bekor qilingan sessiyani PEP'da bloklash (T5)</li>
              </ul>
            </div>
          </div>

          {/* Detailed Evidence Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                  <th className="py-2 px-3">Test</th>
                  <th className="py-2 px-3">Tamoyil</th>
                  <th className="py-2 px-3">Holat</th>
                  <th className="py-2 px-3">HTTP</th>
                  <th className="py-2 px-3">Vaqt</th>
                  <th className="py-2 px-3">Dalil (Evidence)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedRun.results.map((t) => (
                  <tr key={t.test_id}>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{t.name}</td>
                    <td className="py-2.5 px-3 text-slate-600">{t.zero_trust_principle}</td>
                    <td className="py-2.5 px-3">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="py-2.5 px-3 font-mono">{t.http_status || 'Blocked'}</td>
                    <td className="py-2.5 px-3 font-mono">{t.response_time_ms} ms</td>
                    <td className="py-2.5 px-3 text-slate-600">{t.evidence}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-start gap-2 text-[11px] text-slate-600">
            <Info className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
            <span>
              Ushbu hisobotdagi ball laboratoriya testlari natijasi bo‘lib, NIST SP 800-207 bo‘yicha rasmiy
              sertifikat hisoblanmaydi.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
