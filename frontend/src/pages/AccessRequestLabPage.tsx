import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FlaskConical,
  Lock,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  Square,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ArchitectureTrace, Device } from '../types';

interface LabResult {
  access: string;
  decision: string;
  http_status: number;
  request_id: string;
  reason: string;
  response_time_ms: number;
  session_id?: string;
  evaluated_checks?: Record<string, boolean>;
  architecture_trace?: ArchitectureTrace;
  resource_payload?: Record<string, unknown>;
}

interface DemoTickEntry {
  tick: number;
  timestamp: string;
  http_status: number;
  access: string;
  session_status: string;
  reason: string;
  response_time_ms: number;
  revocation_latency_ms?: number | null;
  block_latency_ms?: number | null;
}

export function AccessRequestLabPage() {
  const { user, openLoginModal } = useAuth();
  const { addToast } = useToast();

  const [devices, setDevices] = useState<Device[]>([]);
  const [targetUsername, setTargetUsername] = useState('aziza.karimova');
  const [deviceId, setDeviceId] = useState('DEV-EMP-001');
  const [resource, setResource] = useState<'employee-portal' | 'admin-portal' | 'audit-logs'>('employee-portal');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<LabResult | null>(null);

  // Continuous Evaluation Demo state
  const [demoId, setDemoId] = useState<string | null>(null);
  const [demoSessionId, setDemoSessionId] = useState<string | null>(null);
  const [demoRunning, setDemoRunning] = useState(false);
  const [demoTicks, setDemoTicks] = useState<DemoTickEntry[]>([]);
  const [riskChangeAt, setRiskChangeAt] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const tickCountRef = useRef(0);

  useEffect(() => {
    apiRequest<Device[]>('/api/v1/devices').then(setDevices).catch(() => {});
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (user?.role === 'employee') {
      setTargetUsername(user.username);
    }
  }, [user]);

  const sendAccessRequest = async () => {
    if (!user) {
      addToast('Autentifikatsiya kerak', 'Laboratoriya testini yuborish uchun tizimga kiring.', 'warning');
      openLoginModal();
      return;
    }
    setSending(true);
    try {
      // Using fetch directly so 401/403 responses are still parsed as full LabResult
      const token = sessionStorage.getItem('zt_audit_access_token');
      const resp = await fetch('/api/v1/lab/access-request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          target_username: targetUsername,
          device_id: deviceId,
          resource,
        }),
      });
      const data = await resp.json();
      if (!resp.ok && !data.decision) {
        throw new Error(data.detail || `HTTP ${resp.status}`);
      }
      setResult(data as LabResult);
      addToast(
        data.access || (data.decision === 'ALLOW' ? 'ACCESS GRANTED' : 'ACCESS DENIED'),
        `HTTP ${data.http_status} · ${data.reason}`,
        data.decision === 'ALLOW' ? 'success' : 'error'
      );
    } catch (err) {
      addToast('So‘rov xatosi', err instanceof Error ? err.message : 'Xatolik', 'error');
    } finally {
      setSending(false);
    }
  };

  const runTick = async (activeDemoId: string) => {
    try {
      const token = sessionStorage.getItem('zt_audit_access_token');
      const resp = await fetch(`/api/v1/lab/continuous-demo/${activeDemoId}/tick`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const data = await resp.json();
      tickCountRef.current += 1;
      const entry: DemoTickEntry = {
        tick: tickCountRef.current,
        timestamp: new Date().toLocaleTimeString(),
        http_status: data.http_status || resp.status,
        access: data.access || (resp.status === 200 ? 'ACCESS GRANTED' : 'ACCESS DENIED'),
        session_status: data.session_status || 'ACTIVE',
        reason: data.reason || '',
        response_time_ms: data.response_time_ms || 0,
        revocation_latency_ms: data.revocation_latency_ms,
        block_latency_ms: data.block_latency_ms,
      };
      setDemoTicks((prev) => [entry, ...prev].slice(0, 15));
      if (entry.access === 'ACCESS REVOKED' || entry.session_status === 'REVOKED') {
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setDemoRunning(false);
        addToast(
          'ACCESS REVOKED!',
          `Sessiya bekor qilindi va PEP keyingi so'rovni HTTP ${entry.http_status} bilan blokladi.`,
          'error'
        );
      }
    } catch {
      // ignore single transient error
    }
  };

  const startContinuousDemo = async () => {
    if (!user) {
      openLoginModal();
      return;
    }
    try {
      setDemoTicks([]);
      setRiskChangeAt(null);
      tickCountRef.current = 0;

      const res = await apiRequest<{
        demo_id: string;
        session_id: string;
        initial_response: LabResult;
      }>('/api/v1/lab/continuous-demo/start', {
        method: 'POST',
        body: JSON.stringify({ device_id: 'DEV-EMP-001', resource: 'employee-portal' }),
      });

      setDemoId(res.demo_id);
      setDemoSessionId(res.session_id);
      setDemoRunning(true);
      tickCountRef.current = 1;
      setDemoTicks([
        {
          tick: 1,
          timestamp: new Date().toLocaleTimeString(),
          http_status: res.initial_response.http_status,
          access: res.initial_response.access,
          session_status: 'ACTIVE',
          reason: res.initial_response.reason,
          response_time_ms: res.initial_response.response_time_ms,
        },
      ]);

      if (timerRef.current) window.clearInterval(timerRef.current);
      timerRef.current = window.setInterval(() => runTick(res.demo_id), 2500);
      addToast('Live Session Demo boshlandi', `Employee sessiyasi (${res.session_id}) har 2.5s da so'rov yubormoqda.`, 'info');
    } catch (err) {
      addToast('Demo boshlanmadi', err instanceof Error ? err.message : 'DEV-EMP-001 Low Risk bo‘lishi kerak', 'error');
    }
  };

  const stopContinuousDemo = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setDemoRunning(false);
  };

  const triggerHighRiskOnEmpDevice = async () => {
    if (user?.role !== 'admin') {
      addToast('Admin roli kerak', 'Qurilma xavfini High Risk qilish uchun Administrator sifatida kiring.', 'warning');
      return;
    }
    try {
      await apiRequest('/api/v1/devices/DEV-EMP-001', {
        method: 'PATCH',
        body: JSON.stringify({ risk_level: 'High Risk' }),
      });
      setRiskChangeAt(new Date().toLocaleTimeString());
      addToast(
        'DEV-EMP-001 High Risk qilindi',
        'Policy Engine qayta baholadi va Policy Administrator faol sessiyani bekor qildi!',
        'warning'
      );
    } catch (err) {
      addToast('Xatolik', err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  };

  const restoreEmpDevice = async () => {
    if (user?.role !== 'admin') return;
    try {
      await apiRequest('/api/v1/devices/DEV-EMP-001', {
        method: 'PATCH',
        body: JSON.stringify({
          registration_status: 'Registered',
          compliance_status: 'Compliant',
          risk_level: 'Low Risk',
          antivirus_status: 'Enabled',
          is_blocked: false,
        }),
      });
      addToast('Tiklandi', 'DEV-EMP-001 Low Risk va Compliant holatiga qaytarildi.', 'success');
    } catch (err) {
      addToast('Xatolik', err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Section 9: Access Request Lab */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl bg-white border border-slate-200 p-5 shadow-card space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <FlaskConical className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Access Request Lab</h2>
              <p className="text-xs text-slate-500">Haqiqiy PEP → OPA → PA → Resource zanjirini sinab ko‘ring</p>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Foydalanuvchi (Subject)</label>
              <select
                value={targetUsername}
                disabled={user?.role === 'employee'}
                onChange={(e) => setTargetUsername(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium disabled:bg-slate-100"
              >
                <option value="aziza.karimova">Aziza Karimova (employee)</option>
                <option value="jamshid.alimov">Jamshid Alimov (admin)</option>
                <option value="dilnoza.rustamova">Dilnoza Rustamova (auditor)</option>
                <option value="anonymous">Anonim foydalanuvchi (Tokensiz)</option>
              </select>
              {user?.role === 'employee' && (
                <p className="text-[11px] text-amber-700 mt-1 flex items-center gap-1">
                  <Lock className="h-3 w-3" /> Oddiy foydalanuvchi boshqa foydalanuvchi nomidan so‘rov yubora olmaydi.
                </p>
              )}
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Qurilma (Device Posture)</label>
              <select
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono"
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.id} — {d.device_name} ({d.compliance_status}, {d.risk_level})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">So‘ralayotgan resurs</label>
              <select
                value={resource}
                onChange={(e) => setResource(e.target.value as typeof resource)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono"
              >
                <option value="employee-portal">employee-portal (Employee ruxsat etilgan)</option>
                <option value="admin-portal">admin-portal (Admin ruxsat etilgan)</option>
                <option value="audit-logs">audit-logs (Auditor ruxsat etilgan)</option>
              </select>
            </div>
          </div>

          <button
            onClick={sendAccessRequest}
            disabled={sending}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60 transition-all"
          >
            <Send className="h-4 w-4" />
            {sending ? 'PEP Gateway tekshirmoqda...' : 'Send Access Request'}
          </button>
        </div>

        {/* Result Card */}
        <div className="lg:col-span-7 rounded-2xl bg-white border border-slate-200 p-5 shadow-card">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Policy Decision & Backend Javobi</h3>
          {!result ? (
            <div className="h-64 flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-6">
              <FlaskConical className="h-8 w-8 text-slate-300 mb-2" />
              <p className="text-xs font-semibold text-slate-700">Sinov so‘rovi yuborilmagan</p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                Chap tomondan foydalanuvchi, qurilma va resursni tanlab Send Access Request tugmasini bosing.
              </p>
            </div>
          ) : (
            <motion.div
              key={result.request_id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-4"
            >
              <div
                className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                  result.decision === 'ALLOW'
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : 'border-red-200 bg-red-50/60'
                }`}
              >
                <div className="flex items-center gap-3">
                  {result.decision === 'ALLOW' ? (
                    <CheckCircle2 className="h-7 w-7 text-emerald-600" />
                  ) : (
                    <XCircle className="h-7 w-7 text-red-600" />
                  )}
                  <div>
                    <p className="text-base font-extrabold text-slate-900">{result.access}</p>
                    <p className="text-xs text-slate-600 mt-0.5">{result.reason}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 font-mono text-xs">
                  <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 font-bold">
                    HTTP {result.http_status}
                  </span>
                  <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1">
                    {result.response_time_ms} ms
                  </span>
                </div>
              </div>

              {/* Evaluated Security Attributes */}
              {result.evaluated_checks && (
                <div>
                  <p className="text-xs font-semibold text-slate-700 mb-2">Tekshirilgan xavfsizlik atributlari:</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {Object.entries(result.evaluated_checks).map(([key, passed]) => (
                      <div
                        key={key}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] flex items-center justify-between ${
                          passed
                            ? 'border-emerald-200 bg-emerald-50/40 text-emerald-800'
                            : 'border-red-200 bg-red-50/40 text-red-800'
                        }`}
                      >
                        <span className="truncate font-mono">{key}</span>
                        <span className="font-bold">{passed ? 'OK' : 'FAIL'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Architecture Path */}
              {result.architecture_trace && (
                <div>
                  <p className="text-xs font-semibold text-slate-700 mb-2">So‘rov o‘tgan komponentlar:</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {result.architecture_trace.steps.map((s, idx) => (
                      <div key={`${s.node}-${idx}`} className="flex items-center gap-1.5">
                        <span
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                            s.status === 'ok'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : s.status === 'revoke'
                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                              : 'border-red-200 bg-red-50 text-red-800'
                          }`}
                        >
                          {s.node}
                        </span>
                        {idx < result.architecture_trace!.steps.length - 1 && (
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </div>
      </div>

      {/* Section 10: Continuous Evaluation Live Session Demo */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Continuous Evaluation — Live Session Demo (Har 2.5 soniyada real HTTP so‘rov)
              </h2>
              <p className="text-xs text-slate-500">
                Employee sessiyasi ochilgandan so‘ng Administrator qurilma xavfini High Risk qilsa, PA sessiyani bekor qiladi va PEP bloklaydi
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!demoRunning ? (
              <button
                onClick={startContinuousDemo}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Play className="h-3.5 w-3.5" />
                Live Employee Sessiyasini Boshlash
              </button>
            ) : (
              <button
                onClick={stopContinuousDemo}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Square className="h-3.5 w-3.5" />
                To‘xtatish
              </button>
            )}

            <button
              onClick={triggerHighRiskOnEmpDevice}
              disabled={!demoId || user?.role !== 'admin'}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-45"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              DEV-EMP-001 → High Risk (Admin)
            </button>

            <button
              onClick={restoreEmpDevice}
              disabled={user?.role !== 'admin'}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Low Risk'ga tiklash
            </button>
          </div>
        </div>

        {/* Status summary bar */}
        {demoSessionId && (
          <div className="flex flex-wrap items-center gap-4 rounded-xl bg-slate-50 border border-slate-200 px-4 py-2.5 text-xs">
            <span>
              Sessiya ID: <code className="font-mono font-bold text-indigo-700">{demoSessionId}</code>
            </span>
            <span>
              Qurilma: <code className="font-mono font-semibold">DEV-EMP-001</code>
            </span>
            {riskChangeAt && (
              <span className="text-amber-700 font-semibold flex items-center gap-1">
                <AlertTriangle className="h-3.5 w-3.5" /> Risk o‘zgargan vaqt: {riskChangeAt}
              </span>
            )}
            {demoTicks[0]?.revocation_latency_ms !== undefined && demoTicks[0]?.revocation_latency_ms !== null && (
              <span className="text-red-700 font-semibold flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" /> PA Bekor qilish tezligi: {demoTicks[0].revocation_latency_ms} ms
              </span>
            )}
            {demoTicks[0]?.block_latency_ms !== undefined && demoTicks[0]?.block_latency_ms !== null && (
              <span className="text-rose-700 font-semibold">
                PEP Birinchi bloklash vaqti: {demoTicks[0].block_latency_ms} ms
              </span>
            )}
          </div>
        )}

        {demoTicks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center text-xs text-slate-500">
            Demonstratsiyani boshlash uchun <span className="font-semibold text-slate-700">Live Employee Sessiyasini Boshlash</span> tugmasini bosing (DEV-EMP-001 Compliant va Low Risk holatida bo‘lishi kerak).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                  <th className="py-2 px-3">#</th>
                  <th className="py-2 px-3">Vaqt</th>
                  <th className="py-2 px-3">HTTP</th>
                  <th className="py-2 px-3">PEP Javobi</th>
                  <th className="py-2 px-3">Sessiya Holati</th>
                  <th className="py-2 px-3">Tezlik</th>
                  <th className="py-2 px-3">Sabab</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {demoTicks.map((t) => (
                  <tr key={t.tick} className={t.http_status !== 200 ? 'bg-red-50/50' : ''}>
                    <td className="py-2.5 px-3 font-mono font-semibold">{t.tick}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-500">{t.timestamp}</td>
                    <td className="py-2.5 px-3 font-mono font-bold">{t.http_status}</td>
                    <td className="py-2.5 px-3">
                      <StatusBadge status={t.http_status === 200 ? 'ALLOW' : 'REVOKED'} />
                      <span className="ml-2 font-semibold">{t.access}</span>
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusBadge status={t.session_status} />
                    </td>
                    <td className="py-2.5 px-3 font-mono">{t.response_time_ms} ms</td>
                    <td className="py-2.5 px-3 text-slate-600">{t.reason}</td>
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
