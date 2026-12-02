import { useEffect, useState } from 'react';
import {
  Info,
  KeyRound,
  Laptop,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Skeleton } from '../components/ui/Skeleton';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useWebSocket } from '../context/WebSocketContext';
import { Device, LabUserProfile } from '../types';

export function IdentityDevicesPage() {
  const { user, openLoginModal } = useAuth();
  const { addToast } = useToast();
  const { eventTick } = useWebSocket();

  const [profiles, setProfiles] = useState<LabUserProfile[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const [p, d] = await Promise.all([
        apiRequest<LabUserProfile[]>('/api/v1/auth/profiles'),
        apiRequest<Device[]>('/api/v1/devices'),
      ]);
      setProfiles(p);
      setDevices(d);
    } catch {
      // handled silently
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [eventTick]);

  const isAdmin = user?.role === 'admin';

  const updateDevice = async (deviceId: string, patch: Partial<Device>) => {
    if (!isAdmin) {
      addToast('Ruxsat talab etiladi', 'Qurilma holatini faqat Administrator o‘zgartira oladi.', 'warning');
      if (!user) openLoginModal();
      return;
    }
    setUpdatingId(deviceId);
    try {
      const res = await apiRequest<{
        device: Device;
        reevaluated_sessions: Array<{ session_id: string; revoked: boolean }>;
      }>(`/api/v1/devices/${deviceId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setDevices((prev) => prev.map((d) => (d.id === deviceId ? res.device : d)));
      const revokedCount = res.reevaluated_sessions.filter((s) => s.revoked).length;
      addToast(
        'Qurilma holati yangilandi',
        revokedCount > 0
          ? `${deviceId} o'zgartirildi. Policy Administrator ${revokedCount} ta faol sessiyani bekor qildi!`
          : `${deviceId} atributlari SQLite bazasida yangilandi.`,
        revokedCount > 0 ? 'warning' : 'success'
      );
    } catch (err) {
      addToast('Xatolik', err instanceof Error ? err.message : 'Yangilab bo‘lmadi', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const resetAllDevices = async () => {
    if (!isAdmin) {
      addToast('Ruxsat talab etiladi', 'Faqat Administrator tiklay oladi.', 'warning');
      return;
    }
    try {
      const res = await apiRequest<{ devices: Device[] }>('/api/v1/devices/reset', { method: 'POST' });
      setDevices(res.devices);
      addToast('Tiklandi', 'Barcha laboratoriya qurilmalari standart holatga qaytarildi.', 'success');
    } catch (err) {
      addToast('Xatolik', err instanceof Error ? err.message : 'Tiklab bo‘lmadi', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Lab Simulation Disclaimer Banner */}
      <div className="rounded-2xl bg-blue-50/70 border border-blue-200 p-4 flex items-start gap-3">
        <Info className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
        <div className="text-xs text-blue-950 leading-relaxed">
          <span className="font-bold">Laboratoriya simulyatsiyasi eslatmasi:</span> Qurilmalarning{' '}
          <code className="font-mono bg-blue-100 px-1 rounded">registration_status</code>,{' '}
          <code className="font-mono bg-blue-100 px-1 rounded">compliance_status</code>,{' '}
          <code className="font-mono bg-blue-100 px-1 rounded">risk_level</code> va{' '}
          <code className="font-mono bg-blue-100 px-1 rounded">antivirus_status</code> atributlari laboratoriya
          simulyatsiyasi bo‘lib, faqat backend SQLite bazasida saqlanadi. Frontend yoki foydalanuvchi yuborgan
          tekshirilmagan sarlavhalarga hech qachon ishonilmaydi.
        </div>
      </div>

      {/* Identity Provider Users & Least Privilege */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-card">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Keycloak foydalanuvchilari va Least Privilege matritsasi</h2>
              <p className="text-xs text-slate-500">Har bir rol faqat o‘ziga ruxsat etilgan resursga kira oladi</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700">
            <KeyRound className="h-3.5 w-3.5" />
            TOTP MFA + RS256 JWT
          </span>
        </div>

        {loading ? (
          <Skeleton className="h-36 w-full" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                  <th className="py-2.5 px-3">Foydalanuvchi</th>
                  <th className="py-2.5 px-3">Username</th>
                  <th className="py-2.5 px-3">Rol (RBAC)</th>
                  <th className="py-2.5 px-3">Bo‘lim</th>
                  <th className="py-2.5 px-3">MFA</th>
                  <th className="py-2.5 px-3">Ruxsat etilgan resurs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {profiles.map((p) => (
                  <tr key={p.username} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3 font-semibold text-slate-900">{p.full_name}</td>
                    <td className="py-3 px-3 font-mono text-slate-600">{p.username}</td>
                    <td className="py-3 px-3">
                      <span className="inline-flex items-center rounded-lg bg-indigo-50 border border-indigo-200 px-2 py-0.5 font-semibold text-indigo-700 uppercase text-[11px]">
                        {p.role}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-600">{p.department}</td>
                    <td className="py-3 px-3">
                      <StatusBadge status={p.mfa_enabled ? 'ENABLED' : 'DISABLED'} />
                    </td>
                    <td className="py-3 px-3 font-mono font-semibold text-emerald-700">{p.allowed_resource}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Device Management */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Laptop className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Device Management (Dynamic Posture Control)</h2>
              <p className="text-xs text-slate-500">
                Qurilma xavfi oshirilganda Policy Administrator faol sessiyalarni avtomatik qayta baholaydi
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isAdmin && (
              <button
                onClick={openLoginModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
              >
                <Lock className="h-3.5 w-3.5" />
                Boshqarish uchun Admin sifatida kiring
              </button>
            )}
            <button
              onClick={resetAllDevices}
              disabled={!isAdmin}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Standart holatga tiklash
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {devices.map((dev) => {
            const busy = updatingId === dev.id;
            return (
              <div
                key={dev.id}
                className={`rounded-2xl border p-4 transition-all ${
                  dev.risk_level === 'High Risk' || dev.is_blocked || dev.compliance_status === 'Non-compliant'
                    ? 'border-red-200 bg-red-50/20'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md">
                        {dev.id}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900">{dev.device_name}</h3>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Egasi: <span className="font-semibold text-slate-700">{dev.owner_username}</span> · IP:{' '}
                      <span className="font-mono">{dev.ip_address}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {dev.is_blocked ? (
                      <StatusBadge status="BLOCKED" />
                    ) : (
                      <StatusBadge status={dev.risk_level} />
                    )}
                  </div>
                </div>

                {/* Posture Controls */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mt-4 text-xs">
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Registration</label>
                    <select
                      disabled={!isAdmin || busy}
                      value={dev.registration_status}
                      onChange={(e) =>
                        updateDevice(dev.id, {
                          registration_status: e.target.value as Device['registration_status'],
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium disabled:bg-slate-100"
                    >
                      <option value="Registered">Registered</option>
                      <option value="Unknown">Unknown</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Compliance</label>
                    <select
                      disabled={!isAdmin || busy}
                      value={dev.compliance_status}
                      onChange={(e) =>
                        updateDevice(dev.id, {
                          compliance_status: e.target.value as Device['compliance_status'],
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium disabled:bg-slate-100"
                    >
                      <option value="Compliant">Compliant</option>
                      <option value="Non-compliant">Non-compliant</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Risk Level</label>
                    <select
                      disabled={!isAdmin || busy}
                      value={dev.risk_level}
                      onChange={(e) =>
                        updateDevice(dev.id, { risk_level: e.target.value as Device['risk_level'] })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium disabled:bg-slate-100"
                    >
                      <option value="Low Risk">Low Risk</option>
                      <option value="Medium Risk">Medium Risk</option>
                      <option value="High Risk">High Risk</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Antivirus</label>
                    <select
                      disabled={!isAdmin || busy}
                      value={dev.antivirus_status}
                      onChange={(e) =>
                        updateDevice(dev.id, {
                          antivirus_status: e.target.value as Device['antivirus_status'],
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium disabled:bg-slate-100"
                    >
                      <option value="Enabled">Enabled</option>
                      <option value="Disabled">Disabled</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Holat</label>
                    <button
                      type="button"
                      disabled={!isAdmin || busy}
                      onClick={() => updateDevice(dev.id, { is_blocked: !dev.is_blocked })}
                      className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                        dev.is_blocked
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                      }`}
                    >
                      {dev.is_blocked ? 'Faollashtirish' : 'Bloklash'}
                    </button>
                  </div>

                  <div className="flex flex-col justify-end">
                    <span className="text-[10.5px] text-slate-400">Oxirgi faollik</span>
                    <span className="text-[11px] font-mono text-slate-600">
                      {new Date(dev.last_activity).toLocaleTimeString()}
                    </span>
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    {dev.compliance_status === 'Compliant' && dev.risk_level !== 'High Risk' && !dev.is_blocked ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                        Siyosatga mos (Trusted)
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="h-3.5 w-3.5 text-red-600" />
                        OPA siyosati bo‘yicha kirish rad etiladi
                      </>
                    )}
                  </span>
                  <span className="font-mono text-[10px] bg-slate-100 px-2 py-0.5 rounded">Lab Simulation</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
