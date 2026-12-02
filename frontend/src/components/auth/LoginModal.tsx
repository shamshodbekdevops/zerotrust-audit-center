import React, { useState } from 'react';
import { KeyRound, Lock, ShieldCheck, Smartphone, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../ui/Modal';

const LAB_ACCOUNTS = [
  { username: 'aziza.karimova', role: 'Employee', device: 'DEV-EMP-001' },
  { username: 'jamshid.alimov', role: 'Administrator', device: 'DEV-ADM-001' },
  { username: 'dilnoza.rustamova', role: 'Auditor', device: 'DEV-AUD-001' },
];

export function LoginModal() {
  const { loginModalOpen, closeLoginModal, login } = useAuth();
  const { addToast } = useToast();

  const [username, setUsername] = useState('jamshid.alimov');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [deviceId, setDeviceId] = useState('DEV-ADM-001');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const user = await login({ username, password, totp, device_id: deviceId });
      addToast(
        'Autentifikatsiya muvaffaqiyatli',
        `Keycloak OIDC + TOTP orqali ${user.full_name} (${user.role}) sifatida kirdingiz.`,
        'success'
      );
      setPassword('');
      setTotp('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Kirishda xatolik yuz berdi';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={loginModalOpen}
      onClose={closeLoginModal}
      title="Keycloak Identity Provider — Tizimga kirish"
      subtitle="OIDC JWT + TOTP MFA asosida haqiqiy autentifikatsiya"
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
            Laboratoriya hisobini tanlang
          </label>
          <div className="grid grid-cols-3 gap-2">
            {LAB_ACCOUNTS.map((acc) => {
              const selected = username === acc.username;
              return (
                <button
                  type="button"
                  key={acc.username}
                  onClick={() => {
                    setUsername(acc.username);
                    setDeviceId(acc.device);
                  }}
                  className={`rounded-xl border px-2.5 py-2 text-left transition-all ${
                    selected
                      ? 'border-blue-500 bg-blue-50/70 text-blue-900 shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <p className="text-xs font-bold truncate">{acc.role}</p>
                  <p className="text-[11px] text-slate-500 truncate font-mono">{acc.username.split('.')[0]}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Foydalanuvchi nomi</label>
          <div className="relative">
            <User className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
              placeholder="masalan: jamshid.alimov"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Parol</label>
          <div className="relative">
            <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
              placeholder="Keycloak paroli"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">TOTP MFA kodi</label>
            <div className="relative">
              <KeyRound className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={totp}
                onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
                className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm font-mono tracking-widest text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                placeholder="123456"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Qurilma ID</label>
            <div className="relative">
              <Smartphone className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <select
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs font-mono text-slate-900 focus:border-blue-500 focus:outline-none"
              >
                <option value="DEV-EMP-001">DEV-EMP-001</option>
                <option value="DEV-ADM-001">DEV-ADM-001</option>
                <option value="DEV-AUD-001">DEV-AUD-001</option>
                <option value="DEV-UNK-999">DEV-UNK-999</option>
              </select>
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5 text-[11px] text-slate-600 leading-relaxed">
          Parollar va joriy 6-raqamli TOTP kodlarni ko'rish uchun loyiha papkasida{' '}
          <code className="font-mono font-semibold text-slate-800">show-credentials.bat</code> skriptini ishga tushiring.
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60 transition-all"
        >
          <ShieldCheck className="h-4 w-4" />
          {loading ? 'Keycloak tekshirmoqda...' : 'Keycloak orqali kirish'}
        </button>
      </form>
    </Modal>
  );
}
