import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Laptop,
  PlayCircle,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../api/client';
import { AnimatedCounter } from '../components/ui/AnimatedCounter';
import { EmptyState } from '../components/ui/EmptyState';
import { CardGridSkeleton, Skeleton } from '../components/ui/Skeleton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useWebSocket } from '../context/WebSocketContext';
import { DashboardOverview, PageId } from '../types';

interface OverviewPageProps {
  onNavigate: (page: PageId) => void;
}

export function OverviewPage({ onNavigate }: OverviewPageProps) {
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const { eventTick } = useWebSocket();

  useEffect(() => {
    let mounted = true;
    apiRequest<DashboardOverview>('/api/v1/dashboard/overview')
      .then((res) => {
        if (mounted) {
          setData(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [eventTick]);

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <CardGridSkeleton count={8} />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl bg-white border border-slate-200 p-6 h-80">
            <Skeleton className="h-full w-full" />
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 p-6 h-80">
            <Skeleton className="h-full w-full" />
          </div>
        </div>
      </div>
    );
  }

  const { kpis, charts } = data;

  const kpiCards = [
    {
      label: 'Security Audit Score',
      value: kpis.security_audit_score,
      suffix: '%',
      decimals: 1,
      icon: ShieldCheck,
      accent: 'from-blue-600 to-indigo-600',
      bgIcon: 'bg-blue-50 text-blue-600',
      hint: kpis.security_audit_score === null ? 'Audit hali o‘tkazilmagan' : 'Oxirgi mustaqil audit natijasi',
    },
    {
      label: 'Active Sessions',
      value: kpis.active_sessions,
      icon: Activity,
      accent: 'from-emerald-500 to-teal-600',
      bgIcon: 'bg-emerald-50 text-emerald-600',
      hint: 'Policy Administrator nazoratida',
    },
    {
      label: 'Total Requests',
      value: kpis.total_requests,
      icon: Clock,
      accent: 'from-indigo-500 to-violet-600',
      bgIcon: 'bg-indigo-50 text-indigo-600',
      hint: 'PEP Gateway orqali o‘tgan',
    },
    {
      label: 'Allowed Requests',
      value: kpis.allowed_requests,
      icon: CheckCircle2,
      accent: 'from-emerald-500 to-green-600',
      bgIcon: 'bg-emerald-50 text-emerald-600',
      hint: 'OPA qarori: ALLOW',
    },
    {
      label: 'Denied Requests',
      value: kpis.denied_requests,
      icon: XCircle,
      accent: 'from-red-500 to-rose-600',
      bgIcon: 'bg-red-50 text-red-600',
      hint: 'Default Deny / RBAC / Posture',
    },
    {
      label: 'Revoked Sessions',
      value: kpis.revoked_sessions,
      icon: Ban,
      accent: 'from-amber-500 to-orange-600',
      bgIcon: 'bg-amber-50 text-amber-600',
      hint: 'Continuous Evaluation orqali',
    },
    {
      label: 'Registered Devices',
      value: kpis.registered_devices,
      icon: Laptop,
      accent: 'from-sky-500 to-cyan-600',
      bgIcon: 'bg-sky-50 text-sky-600',
      hint: 'Lab qurilmalar inventari',
    },
    {
      label: 'High Risk Devices',
      value: kpis.high_risk_devices,
      icon: ShieldAlert,
      accent: 'from-rose-500 to-red-600',
      bgIcon: 'bg-rose-50 text-rose-600',
      hint: 'Kirish avtomatik bloklanadi',
    },
  ];

  const pieColors = ['#10B981', '#EF4444'];
  const riskColors: Record<string, string> = {
    'Low Risk': '#10B981',
    'Medium Risk': '#F59E0B',
    'High Risk': '#EF4444',
  };

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="group rounded-2xl bg-white border border-slate-200/90 p-5 shadow-card hover:shadow-elevated hover:-translate-y-0.5 transition-all duration-200"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-500">{card.label}</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1.5 tracking-tight">
                    <AnimatedCounter
                      value={card.value}
                      suffix={card.suffix}
                      decimals={card.decimals}
                    />
                  </p>
                </div>
                <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${card.bgIcon}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </div>
              <p className="text-[11px] text-slate-400 mt-3">{card.hint}</p>
            </div>
          );
        })}
      </div>

      {/* Charts Row 1: Access Traffic + ALLOW vs DENY */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl bg-white border border-slate-200 p-5 shadow-card">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Access Traffic (Real Vaqtda)</h2>
              <p className="text-xs text-slate-500">PEP Gateway orqali o‘tgan ALLOW va DENY so‘rovlar dinamikasi</p>
            </div>
            <span className="text-[11px] font-medium text-slate-400">SQLite + WebSocket</span>
          </div>

          {charts.access_traffic.length === 0 ? (
            <EmptyState
              icon={Activity}
              title="Hozircha kirish trafigi mavjud emas"
              description="Access Request Lab yoki Security Audit orqali haqiqiy so'rov yuborganingizda grafik avtomatik shakllanadi."
              action={
                <button
                  onClick={() => onNavigate('access-lab')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  Access Lab'ga o'tish
                </button>
              }
            />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={charts.access_traffic}>
                  <defs>
                    <linearGradient id="allowGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="denyGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#EF4444" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#EF4444" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 12,
                      border: '1px solid #E2E8F0',
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="allowed"
                    name="ALLOW"
                    stroke="#10B981"
                    strokeWidth={2}
                    fill="url(#allowGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="denied"
                    name="DENY"
                    stroke="#EF4444"
                    strokeWidth={2}
                    fill="url(#denyGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-card">
          <h2 className="text-sm font-bold text-slate-900">ALLOW vs DENY nisbati</h2>
          <p className="text-xs text-slate-500 mb-4">Policy Engine qarorlari taqsimoti</p>

          {charts.allow_vs_deny.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="Qarorlar hali yozilmagan"
              description="PEP Gateway so'rovlari boshlanganda ALLOW va DENY ulushi ko'rsatiladi."
            />
          ) : (
            <div className="h-64 flex flex-col items-center justify-center">
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie
                    data={charts.allow_vs_deny}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={78}
                    paddingAngle={4}
                  >
                    {charts.allow_vs_deny.map((entry, idx) => (
                      <Cell key={entry.name} fill={pieColors[idx % pieColors.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex items-center gap-5 text-xs font-semibold">
                <span className="flex items-center gap-1.5 text-emerald-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  ALLOW: {kpis.allowed_requests}
                </span>
                <span className="flex items-center gap-1.5 text-red-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                  DENY: {kpis.denied_requests}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Charts Row 2: Device Risk + Audit Radial + Zero Trust Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-card">
          <h2 className="text-sm font-bold text-slate-900">Device Risk Distribution</h2>
          <p className="text-xs text-slate-500 mb-4">Qurilmalar xavf darajasi (Lab simulyatsiyasi)</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.device_risk_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="risk" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="count" name="Qurilmalar soni" radius={[8, 8, 0, 0]}>
                  {charts.device_risk_distribution.map((entry) => (
                    <Cell key={entry.risk} fill={riskColors[entry.risk] || '#3B82F6'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-card">
          <h2 className="text-sm font-bold text-slate-900">Audit Results</h2>
          <p className="text-xs text-slate-500 mb-4">Oxirgi mustaqil xavfsizlik auditi ko‘rsatkichi</p>

          {!charts.audit_results ? (
            <EmptyState
              icon={ShieldAlert}
              title="Audit hali bajarilmagan"
              description="Mustaqil testlarni ishga tushirib haqiqiy Audit Score oling."
              action={
                <button
                  onClick={() => onNavigate('audit')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
                >
                  Security Audit'ni ochish
                </button>
              }
            />
          ) : (
            <div className="h-60 flex flex-col items-center justify-center">
              <div className="relative h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <RadialBarChart
                    innerRadius="68%"
                    outerRadius="95%"
                    data={[
                      {
                        name: 'Score',
                        value: charts.audit_results.score,
                        fill: charts.audit_results.score >= 80 ? '#10B981' : '#F59E0B',
                      },
                    ]}
                    startAngle={90}
                    endAngle={-270}
                  >
                    <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
                    <RadialBar background dataKey="value" cornerRadius={12} />
                  </RadialBarChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-2xl font-extrabold text-slate-900">{charts.audit_results.score}%</span>
                  <span className="text-[11px] font-medium text-slate-500">{charts.audit_results.audit_id}</span>
                </div>
              </div>
              <div className="flex items-center gap-4 text-xs font-semibold">
                <span className="text-emerald-700">PASS: {charts.audit_results.passed}</span>
                <span className="text-red-700">FAIL: {charts.audit_results.failed}</span>
                <span className="text-amber-700">ERROR: {charts.audit_results.error}</span>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-card">
          <h2 className="text-sm font-bold text-slate-900">Zero Trust Controls</h2>
          <p className="text-xs text-slate-500 mb-4">Audit testlari bo‘yicha himoya qamrovi</p>

          {charts.zero_trust_controls.length === 0 ? (
            <EmptyState
              icon={AlertTriangle}
              title="Radar ma’lumotlari yo‘q"
              description="Audit yakunlangach har bir Zero Trust tamoyili bo'yicha qamrov ko'rsatiladi."
            />
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={charts.zero_trust_controls}>
                  <PolarGrid stroke="#E2E8F0" />
                  <PolarAngleAxis dataKey="control" tick={{ fontSize: 10, fill: '#475569' }} />
                  <PolarRadiusAxis domain={[0, 100]} tick={false} />
                  <Radar
                    name="Tekshirilgan nazorat"
                    dataKey="score"
                    stroke="#4F46E5"
                    fill="#6366F1"
                    fillOpacity={0.28}
                  />
                  <Tooltip />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Security Events Timeline */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-card">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Security Events Timeline</h2>
            <p className="text-xs text-slate-500">Oxirgi 12 ta real xavfsizlik hodisasi</p>
          </div>
          <button
            onClick={() => onNavigate('monitoring')}
            className="text-xs font-semibold text-blue-600 hover:text-blue-700"
          >
            Barchasini ko‘rish →
          </button>
        </div>

        {charts.security_events_timeline.length === 0 ? (
          <EmptyState
            icon={Clock}
            title="Xavfsizlik hodisalari hali qayd etilmagan"
            description="Tizimga kirish, qurilma holatini o'zgartirish yoki so'rov yuborish bilan jonli hodisalar bu yerda ko'rinadi."
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {charts.security_events_timeline.map((ev) => (
              <div key={ev.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <StatusBadge status={ev.decision} />
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">
                      {ev.event_type}{' '}
                      <span className="font-mono text-[11px] font-normal text-slate-400">({ev.request_id})</span>
                    </p>
                    <p className="text-slate-500 truncate mt-0.5">{ev.reason}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-500 font-mono">
                  {ev.username && <span className="bg-slate-100 px-2 py-0.5 rounded">{ev.username}</span>}
                  {ev.resource && <span className="bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded">{ev.resource}</span>}
                  <span>{new Date(ev.timestamp).toLocaleTimeString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
