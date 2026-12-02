interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md';
}

export function StatusBadge({ status, size = 'sm' }: StatusBadgeProps) {
  const s = status.toUpperCase();
  let cls = 'bg-slate-100 text-slate-700 border-slate-200';

  if (['ALLOW', 'PASS', 'ACTIVE', 'REGISTERED', 'COMPLIANT', 'ENABLED', 'LOW RISK', 'HEALTHY'].includes(s)) {
    cls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  } else if (['DENY', 'FAIL', 'REVOKED', 'HIGH RISK', 'NON-COMPLIANT', 'DISABLED', 'BLOCKED', 'UNKNOWN'].includes(s)) {
    cls = 'bg-red-50 text-red-700 border-red-200';
  } else if (['MEDIUM RISK', 'ERROR', 'RUNNING', 'WARNING'].includes(s)) {
    cls = 'bg-amber-50 text-amber-700 border-amber-200';
  } else if (['INFO', 'COMPLETED'].includes(s)) {
    cls = 'bg-blue-50 text-blue-700 border-blue-200';
  }

  const sizeCls = size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[11px]';

  return (
    <span className={`inline-flex items-center gap-1 rounded-full border font-semibold tracking-tight ${sizeCls} ${cls}`}>
      {status}
    </span>
  );
}
