import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  Play,
  Radar,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../api/client';
import { AnimatedCounter } from '../components/ui/AnimatedCounter';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useWebSocket } from '../context/WebSocketContext';
import { AuditRun, AuditTestResult } from '../types';

export function SecurityAuditPage() {
  const { user, openLoginModal } = useAuth();
  const { addToast } = useToast();
  const { lastAuditProgress } = useWebSocket();

  const [activeRun, setActiveRun] = useState<AuditRun | null>(null);
  const [liveResults, setLiveResults] = useState<AuditTestResult[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [selectedTest, setSelectedTest] = useState<AuditTestResult | null>(null);

  // Load latest audit run on mount
  useEffect(() => {
    apiRequest<AuditRun[]>('/api/v1/audit/runs')
      .then((runs) => {
        if (runs.length > 0) {
          setActiveRun(runs[0]);
          setLiveResults(runs[0].results || []);
          if (runs[0].status === 'RUNNING') {
            setRunning(true);
          } else {
            setProgress(100);
          }
        }
      })
      .catch(() => {});
  }, []);

  // Listen to WebSocket live audit updates
  useEffect(() => {
    if (!lastAuditProgress) return;
    const { audit_id, event_kind, payload } = lastAuditProgress;
    if (event_kind === 'test_progress') {
      setRunning(true);
      if (payload.results) setLiveResults(payload.results);
      if (typeof payload.progress === 'number') setProgress(payload.progress);
    } else if (event_kind === 'completed') {
      setRunning(false);
      setProgress(100);
      if (payload.results) setLiveResults(payload.results);
      apiRequest<AuditRun>(`/api/v1/audit/runs/${audit_id}`)
        .then((full) => {
          setActiveRun(full);
          setLiveResults(full.results || []);
          addToast(
            'Mustaqil Audit Yakunlandi',
            `${full.id}: ${full.passed_count}/${full.total_tests} PASS · Ball: ${full.overall_score}%`,
            full.failed_count === 0 && full.error_count === 0 ? 'success' : 'warning'
          );
        })
        .catch(() => {});
    } else if (event_kind === 'error') {
      setRunning(false);
      addToast('Audit Xatosi', payload.message || 'Audit Runner xatolik qaytardi', 'error');
    }
  }, [lastAuditProgress, addToast]);

  const startAudit = async () => {
    if (!user || (user.role !== 'auditor' && user.role !== 'admin')) {
      addToast('Auditor yoki Admin huquqi kerak', 'Mustaqil auditni ishga tushirish uchun Auditor sifatida kiring.', 'warning');
      if (!user) openLoginModal();
      return;
    }
    try {
      setRunning(true);
      setProgress(5);
      setLiveResults([]);
      const res = await apiRequest<{ audit_id: string; status: string }>('/api/v1/audit/run', {
        method: 'POST',
      });
      setActiveRun({
        id: res.audit_id,
        started_at: new Date().toISOString(),
        triggered_by: user.username,
        overall_score: 0,
        passed_count: 0,
        failed_count: 0,
        error_count: 0,
        total_tests: 9,
        status: 'RUNNING',
        results: [],
        summary: {},
      });
      addToast('Audit boshlandi', `${res.audit_id} mustaqil test konteynerida ishga tushirildi.`, 'info');
    } catch (err) {
      setRunning(false);
      addToast('Xatolik', err instanceof Error ? err.message : 'Auditni boshlab bo‘lmadi', 'error');
    }
  };

  const passedCount = liveResults.filter((r) => r.status === 'PASS').length;
  const failedCount = liveResults.filter((r) => r.status === 'FAIL').length;
  const errorCount = liveResults.filter((r) => r.status === 'ERROR').length;
  const computedScore =
    activeRun && activeRun.status === 'COMPLETED'
      ? activeRun.overall_score
      : passedCount + failedCount > 0
      ? Math.round((passedCount / (passedCount + failedCount)) * 1000) / 10
      : 0;

  const pieData = [
    { name: 'PASS', value: passedCount, color: '#10B981' },
    { name: 'FAIL', value: failedCount, color: '#EF4444' },
    { name: 'ERROR', value: errorCount, color: '#F59E0B' },
  ].filter((x) => x.value > 0);

  const coverageData = liveResults.map((r) => ({
    name: r.test_id,
    score: r.status === 'PASS' ? 100 : 0,
    ms: r.response_time_ms,
  }));

  return (
    <div className="space-y-6">
      {/* Header & Run Full Audit CTA */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-card flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Independent Zero Trust Security Audit</h2>
            <p className="text-xs text-slate-500">
              Audit Runner konteyneridan 9 ta haqiqiy HTTP, JWT, OPA, Continuous Evaluation va Docker tarmoq testlari
            </p>
          </div>
        </div>

        <button
          onClick={startAudit}
          disabled={running}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60 transition-all"
        >
          {running ? <Radar className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          {running ? 'Audit tekshiruvlari ketmoqda...' : 'Run Full Audit'}
        </button>
      </div>

      {/* Animated Progress Bar while running or completed */}
      {(running || activeRun) && (
        <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-card space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 flex items-center gap-2">
              {running ? (
                <>
                  <span className="h-2.5 w-2.5 rounded-full bg-blue-600 animate-ping" />
                  Jonli skanerlash jarayoni ({liveResults.length}/9 test bajarildi)
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Audit yakunlandi: <code className="font-mono font-bold">{activeRun?.id}</code>
                </>
              )}
            </span>
            <span className="font-mono font-bold text-indigo-700">{running ? progress : 100}%</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <motion.div
              className={`h-full rounded-full ${
                running
                  ? 'bg-gradient-to-r from-blue-500 via-indigo-500 to-cyan-500'
                  : failedCount > 0 || errorCount > 0
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              }`}
              initial={{ width: 0 }}
              animate={{ width: `${running ? progress : 100}%` }}
              transition={{ duration: 0.3 }}
            />
          </div>
        </div>
      )}

      {/* Summary KPIs + Charts */}
      {liveResults.length > 0 && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-card">
              <p className="text-xs font-semibold text-slate-500">Overall Audit Score</p>
              <p className="text-2xl font-extrabold text-indigo-700 mt-1">
                <AnimatedCounter value={computedScore} suffix="%" decimals={1} />
              </p>
              <p className="text-[11px] text-slate-400 mt-1">Real test natijalaridan hisoblangan</p>
            </div>
            <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-card">
              <p className="text-xs font-semibold text-slate-500">Passed Tests</p>
              <p className="text-2xl font-extrabold text-emerald-600 mt-1">
                <AnimatedCounter value={passedCount} />
              </p>
              <p className="text-[11px] text-slate-400 mt-1">Muvaffaqiyatli tasdiqlangan</p>
            </div>
            <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-card">
              <p className="text-xs font-semibold text-slate-500">Failed Tests</p>
              <p className="text-2xl font-extrabold text-red-600 mt-1">
                <AnimatedCounter value={failedCount} />
              </p>
              <p className="text-[11px] text-slate-400 mt-1">Aniqlangan xavfsizlik bo‘shliqlari</p>
            </div>
            <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-card">
              <p className="text-xs font-semibold text-slate-500">Error Tests</p>
              <p className="text-2xl font-extrabold text-amber-600 mt-1">
                <AnimatedCounter value={errorCount} />
              </p>
              <p className="text-[11px] text-slate-400 mt-1">Muhit yoki pre-flight xatolari</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-card">
              <h3 className="text-sm font-bold text-slate-900">Zero Trust Coverage (Testlar kesimida)</h3>
              <p className="text-xs text-slate-500 mb-3">T1–T9 bo‘yicha tekshiruv natijalari (100 = PASS, 0 = FAIL/ERROR)</p>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={coverageData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="score" name="Natija (%)" radius={[6, 6, 0, 0]}>
                      {coverageData.map((entry) => (
                        <Cell key={entry.name} fill={entry.score === 100 ? '#10B981' : '#EF4444'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-card">
              <h3 className="text-sm font-bold text-slate-900">Risk & Status Distribution</h3>
              <p className="text-xs text-slate-500 mb-3">Audit testlari holati taqsimoti</p>
              <div className="h-52 flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={74} paddingAngle={3}>
                      {pieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Non-NIST certification disclaimer */}
          <div className="rounded-xl bg-amber-50/70 border border-amber-200 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
            <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              <span className="font-semibold">Muhim izoh:</span> Audit balli ({computedScore}%) ushbu laboratoriya muhitidagi
              9 ta avtomatlashtirilgan testning real natijalaridan hisoblangan. Bu ko‘rsatkich NIST tomonidan berilgan
              rasmiy sertifikat yoki to‘liq standartga muvofiqlik darajasi emas.
            </span>
          </div>
        </>
      )}

      {/* Test Cards Grid */}
      {liveResults.length === 0 && !running ? (
        <EmptyState
          icon={ShieldCheck}
          title="Mustaqil audit hali ishga tushirilmagan"
          description="Auditor yoki Admin sifatida tizimga kiring va Run Full Audit tugmasini bosing."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {liveResults.map((test) => (
            <motion.div
              key={test.test_id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              onClick={() => setSelectedTest(test)}
              className={`cursor-pointer rounded-2xl border bg-white p-4 shadow-card hover:shadow-elevated hover:-translate-y-0.5 transition-all ${
                test.status === 'PASS'
                  ? 'border-slate-200'
                  : test.status === 'FAIL'
                  ? 'border-red-300 bg-red-50/20'
                  : 'border-amber-300 bg-amber-50/20'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-[11px] font-bold text-indigo-700">{test.test_id}</span>
                  <h4 className="text-sm font-bold text-slate-900 mt-0.5">{test.name}</h4>
                  <p className="text-[11px] text-slate-500">{test.zero_trust_principle}</p>
                </div>
                <StatusBadge status={test.status} size="md" />
              </div>

              <div className="mt-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-600">
                  <span>HTTP Status:</span>
                  <span className="font-mono font-bold text-slate-900">{test.http_status || 'N/A'}</span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Policy Qarori:</span>
                  <span className="font-mono font-semibold">{test.policy_decision}</span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Javob vaqti:</span>
                  <span className="font-mono flex items-center gap-1">
                    <Clock className="h-3 w-3 text-slate-400" />
                    {test.response_time_ms} ms
                  </span>
                </div>
              </div>

              <p className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] text-slate-600 line-clamp-2">
                {test.actual_result}
              </p>
              <p className="mt-2 text-[11px] font-semibold text-blue-600">Batafsil dalillarni ko‘rish →</p>
            </motion.div>
          ))}
        </div>
      )}

      {/* Evidence Detail Modal */}
      <Modal
        open={Boolean(selectedTest)}
        onClose={() => setSelectedTest(null)}
        title={selectedTest ? `${selectedTest.test_id} — ${selectedTest.name}` : ''}
        subtitle={selectedTest?.zero_trust_principle}
      >
        {selectedTest && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={selectedTest.status} size="md" />
              <span className="font-mono bg-slate-100 px-2.5 py-1 rounded-lg font-semibold">
                HTTP {selectedTest.http_status || 'Network Blocked'}
              </span>
              <span className="font-mono bg-indigo-50 text-indigo-700 px-2.5 py-1 rounded-lg font-semibold">
                {selectedTest.response_time_ms} ms
              </span>
              <span className="bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg">
                {selectedTest.uses_simulated_posture
                  ? 'Qurilma atributi: Lab Simulation'
                  : 'Real Network / Auth Tekshiruvi'}
              </span>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
              <div>
                <p className="font-bold text-slate-700">Kutilgan natija (Expected):</p>
                <p className="text-slate-600 mt-0.5">{selectedTest.expected_result}</p>
              </div>
              <div>
                <p className="font-bold text-slate-700">Haqiqiy natija (Actual):</p>
                <p className="text-slate-900 font-medium mt-0.5">{selectedTest.actual_result}</p>
              </div>
            </div>

            <div className="rounded-xl bg-blue-50/60 border border-blue-200 p-3.5">
              <p className="font-bold text-blue-950">Dalil (Evidence):</p>
              <p className="text-blue-900 mt-1 font-mono text-[11px] leading-relaxed break-words">
                {selectedTest.evidence}
              </p>
            </div>

            <div className="rounded-xl bg-emerald-50/50 border border-emerald-200 p-3.5">
              <p className="font-bold text-emerald-950">Tavsiya (Remediation):</p>
              <p className="text-emerald-900 mt-1">{selectedTest.remediation}</p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
