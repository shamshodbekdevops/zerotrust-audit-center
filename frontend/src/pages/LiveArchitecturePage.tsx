import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Edge,
  Handle,
  MarkerType,
  MiniMap,
  Node,
  NodeProps,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
} from '@xyflow/react';
import {
  Activity,
  Cpu,
  Database,
  KeyRound,
  Laptop,
  Lock,
  Maximize2,
  Minimize2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  User,
  UserCheck,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useWebSocket } from '../context/WebSocketContext';
import { SecurityEvent } from '../types';

interface ArchNodeData extends Record<string, unknown> {
  label: string;
  subtitle: string;
  roleType: string;
  description: string;
  iconName: string;
  highlight?: 'ok' | 'deny' | 'revoke' | 'idle';
}

const ICON_MAP: Record<string, typeof Shield> = {
  employee: User,
  admin: ShieldCheck,
  auditor: UserCheck,
  idp: KeyRound,
  device: Laptop,
  pep: Lock,
  pe: Cpu,
  pa: Activity,
  resources: Database,
  audit: ShieldAlert,
};

function ZeroTrustNode({ data, selected }: NodeProps<Node<ArchNodeData>>) {
  const Icon = ICON_MAP[data.iconName] || Shield;
  const hl = data.highlight || 'idle';

  let ring = 'border-slate-200 bg-white';
  let iconBg = 'bg-slate-100 text-slate-600';
  if (hl === 'ok') {
    ring = 'border-emerald-400 bg-emerald-50/40 ring-4 ring-emerald-500/10';
    iconBg = 'bg-emerald-100 text-emerald-700';
  } else if (hl === 'deny') {
    ring = 'border-red-400 bg-red-50/50 ring-4 ring-red-500/10';
    iconBg = 'bg-red-100 text-red-700';
  } else if (hl === 'revoke') {
    ring = 'border-amber-400 bg-amber-50/50 ring-4 ring-amber-500/15';
    iconBg = 'bg-amber-100 text-amber-700';
  } else if (selected) {
    ring = 'border-blue-500 bg-blue-50/30 ring-4 ring-blue-500/10';
    iconBg = 'bg-blue-100 text-blue-700';
  }

  return (
    <div className={`rounded-2xl border px-3.5 py-2.5 shadow-card min-w-[175px] transition-all duration-300 ${ring}`}>
      <Handle type="target" position={Position.Left} className="!bg-slate-400 !w-2 !h-2" />
      <Handle type="target" position={Position.Top} id="top" className="!bg-slate-400 !w-2 !h-2" />
      <div className="flex items-center gap-2.5">
        <div className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${iconBg}`}>
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold text-slate-900 truncate">{data.label}</p>
          <p className="text-[10px] text-slate-500 truncate">{data.subtitle}</p>
        </div>
      </div>
      <Handle type="source" position={Position.Right} className="!bg-slate-400 !w-2 !h-2" />
      <Handle type="source" position={Position.Bottom} id="bottom" className="!bg-slate-400 !w-2 !h-2" />
    </div>
  );
}

const nodeTypes = { ztNode: ZeroTrustNode };

const INITIAL_NODES: Node<ArchNodeData>[] = [
  {
    id: 'employee',
    type: 'ztNode',
    position: { x: 20, y: 40 },
    data: {
      label: 'Employee',
      subtitle: 'aziza.karimova',
      roleType: 'Subject',
      iconName: 'employee',
      description: 'Oddiy xodim roli. Faqat Employee Portal resursiga kirish huquqiga ega (Least Privilege).',
    },
  },
  {
    id: 'administrator',
    type: 'ztNode',
    position: { x: 20, y: 170 },
    data: {
      label: 'Administrator',
      subtitle: 'jamshid.alimov',
      roleType: 'Subject',
      iconName: 'admin',
      description: 'Tizim administratori. Qurilma holati, sessiyalar va Admin Portalni boshqaradi.',
    },
  },
  {
    id: 'auditor',
    type: 'ztNode',
    position: { x: 20, y: 300 },
    data: {
      label: 'Auditor',
      subtitle: 'dilnoza.rustamova',
      roleType: 'Subject',
      iconName: 'auditor',
      description: 'Mustaqil xavfsizlik auditori. Audit Logs va xavfsizlik testlarini ishga tushiradi.',
    },
  },
  {
    id: 'pep-gateway',
    type: 'ztNode',
    position: { x: 280, y: 170 },
    data: {
      label: 'PEP Gateway',
      subtitle: 'FastAPI Enforcement',
      roleType: 'Policy Enforcement Point',
      iconName: 'pep',
      description: 'Barcha resurs so‘rovlarini qabul qiladi, JWT tekshiradi, OPA qarorini oladi va Fail-Closed ishlaydi.',
    },
  },
  {
    id: 'idp',
    type: 'ztNode',
    position: { x: 280, y: 10 },
    data: {
      label: 'Identity Provider',
      subtitle: 'Keycloak OIDC + TOTP',
      roleType: 'Control Plane',
      iconName: 'idp',
      description: 'Foydalanuvchilarni autentifikatsiya qiladi, RS256 JWT tokenlar va TOTP MFA beradi.',
    },
  },
  {
    id: 'device-posture',
    type: 'ztNode',
    position: { x: 280, y: 330 },
    data: {
      label: 'Device Posture Service',
      subtitle: 'SQLite Authoritative DB',
      roleType: 'Control Plane',
      iconName: 'device',
      description: 'Qurilmaning ro‘yxat, compliance, antivirus va xavf darajasini backend bazasidan beradi.',
    },
  },
  {
    id: 'policy-engine',
    type: 'ztNode',
    position: { x: 560, y: 80 },
    data: {
      label: 'Policy Engine',
      subtitle: 'Open Policy Agent (Rego)',
      roleType: 'Policy Decision Point',
      iconName: 'pe',
      description: 'Default Deny Rego qoidalari asosida ALLOW yoki DENY qarorini sababi bilan chiqaradi.',
    },
  },
  {
    id: 'policy-admin',
    type: 'ztNode',
    position: { x: 560, y: 260 },
    data: {
      label: 'Policy Administrator',
      subtitle: 'Session & Revocation',
      roleType: 'Policy Decision Point',
      iconName: 'pa',
      description: 'Sessiyalarni boshqaradi, xavf oshganda qayta baholaydi va sessiyani dinamik bekor qiladi.',
    },
  },
  {
    id: 'protected-resource',
    type: 'ztNode',
    position: { x: 840, y: 170 },
    data: {
      label: 'Protected Resources',
      subtitle: 'zt_internal (Isolated)',
      roleType: 'Data Plane',
      iconName: 'resources',
      description: 'Employee Portal, Admin Portal va Audit Logs. Faqat ichki Docker tarmoqda va HMAC bilan himoyalangan.',
    },
  },
  {
    id: 'audit-engine',
    type: 'ztNode',
    position: { x: 840, y: 330 },
    data: {
      label: 'Audit Engine',
      subtitle: 'Independent Audit Runner',
      roleType: 'Verification Plane',
      iconName: 'audit',
      description: 'Mustaqil konteyner orqali 9 ta real HTTP/tarmoq audit testini bajaradi.',
    },
  },
];

const INITIAL_EDGES: Edge[] = [
  { id: 'e-emp-pep', source: 'employee', target: 'pep-gateway', label: 'So‘rov', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e-adm-pep', source: 'administrator', target: 'pep-gateway', label: 'So‘rov', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e-aud-pep', source: 'auditor', target: 'pep-gateway', label: 'So‘rov', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e-pep-idp', source: 'pep-gateway', target: 'idp', label: 'JWT/JWKS', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e-pep-dev', source: 'pep-gateway', target: 'device-posture', label: 'Posture', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e-pep-pe', source: 'pep-gateway', target: 'policy-engine', label: 'Policy Query', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e-pe-pa', source: 'policy-engine', target: 'policy-admin', label: 'PDP Qarori', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e-pa-pep', source: 'policy-admin', target: 'pep-gateway', label: 'Session/Token', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e-pep-res', source: 'pep-gateway', target: 'protected-resource', label: 'HMAC Proxy', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e-aud-eng', source: 'audit-engine', target: 'pep-gateway', label: 'Audit Probes', style: { strokeDasharray: '4 4' }, markerEnd: { type: MarkerType.ArrowClosed } },
];

export function LiveArchitecturePage() {
  const { latestTraceEvent } = useWebSocket();
  const [nodes, setNodes, onNodesChange] = useNodesState(INITIAL_NODES);
  const [edges, setEdges, onEdgesChange] = useEdgesState(INITIAL_EDGES);
  const [selectedNode, setSelectedNode] = useState<ArchNodeData | null>(null);
  const [lastEvent, setLastEvent] = useState<SecurityEvent | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Load latest trace event on mount if none arrived yet over WS
  useEffect(() => {
    if (latestTraceEvent) {
      setLastEvent(latestTraceEvent);
      return;
    }
    apiRequest<SecurityEvent[]>('/api/v1/events?limit=25')
      .then((evs) => {
        const withTrace = evs.find((e) => e.details?.architecture_trace);
        if (withTrace) setLastEvent(withTrace);
      })
      .catch(() => {});
  }, [latestTraceEvent]);

  const activeTrace = lastEvent?.details?.architecture_trace;

  // Animate nodes & edges strictly from real backend trace events
  useEffect(() => {
    if (!activeTrace || !lastEvent) return;

    const outcome = activeTrace.outcome;
    const pulseClass =
      outcome === 'ALLOW'
        ? 'edge-pulse-allow'
        : outcome === 'REVOKE'
        ? 'edge-pulse-revoke'
        : 'edge-pulse-deny';

    const userNodeId =
      lastEvent.role === 'admin'
        ? 'administrator'
        : lastEvent.role === 'auditor'
        ? 'auditor'
        : 'employee';

    const stepStatus = new Map<string, string>();
    for (const s of activeTrace.steps) {
      if (s.node === 'user') stepStatus.set(userNodeId, s.status);
      else stepStatus.set(s.node, s.status);
    }

    setNodes((nds) =>
      nds.map((n) => {
        const st = stepStatus.get(n.id);
        let hl: 'ok' | 'deny' | 'revoke' | 'idle' = 'idle';
        if (st === 'ok') hl = 'ok';
        else if (st === 'deny' || st === 'blocked') hl = 'deny';
        else if (st === 'revoke' || st === 'warning') hl = 'revoke';
        return { ...n, data: { ...n.data, highlight: hl } };
      })
    );

    const activeEdgeIds = new Set<string>([
      userNodeId === 'administrator' ? 'e-adm-pep' : userNodeId === 'auditor' ? 'e-aud-pep' : 'e-emp-pep',
      'e-pep-idp',
      'e-pep-dev',
      'e-pep-pe',
      'e-pe-pa',
      'e-pa-pep',
    ]);
    if (outcome === 'ALLOW') {
      activeEdgeIds.add('e-pep-res');
    }

    setEdges((eds) =>
      eds.map((e) => ({
        ...e,
        className: activeEdgeIds.has(e.id) ? pulseClass : '',
        animated: activeEdgeIds.has(e.id),
      }))
    );
  }, [activeTrace, lastEvent, setNodes, setEdges]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement && containerRef.current) {
      containerRef.current.requestFullscreen().then(() => setFullscreen(true)).catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen().then(() => setFullscreen(false)).catch(() => {});
    }
  };

  const traceSummary = useMemo(() => {
    if (!lastEvent) return null;
    return {
      requestId: lastEvent.request_id,
      user: lastEvent.username || '—',
      device: lastEvent.device_id || '—',
      resource: lastEvent.resource || '—',
      decision: lastEvent.decision,
      reason: lastEvent.reason,
      status: lastEvent.http_status,
      time: lastEvent.response_time_ms,
    };
  }, [lastEvent]);

  return (
    <div ref={containerRef} className="space-y-4 bg-slate-50">
      {/* Request Inspector Strip */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">So‘nggi Zero Trust so‘rov treysi (Real Backend WebSocket)</h2>
            <p className="text-xs text-slate-500">
              Animatsiyalar faqat backend PEP, OPA va Policy Administrator qabul qilgan haqiqiy qarorlardan hosil bo‘ladi
            </p>
          </div>
          <button
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            {fullscreen ? 'Oddiy rejim' : 'To‘liq ekran'}
          </button>
        </div>

        {traceSummary ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
              <p className="text-[10px] text-slate-400 uppercase font-semibold">Request ID</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5 truncate">{traceSummary.requestId}</p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
              <p className="text-[10px] text-slate-400 uppercase font-semibold">User</p>
              <p className="font-semibold text-slate-900 mt-0.5 truncate">{traceSummary.user}</p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
              <p className="text-[10px] text-slate-400 uppercase font-semibold">Device</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5 truncate">{traceSummary.device}</p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
              <p className="text-[10px] text-slate-400 uppercase font-semibold">Resource</p>
              <p className="font-mono font-semibold text-indigo-700 mt-0.5 truncate">{traceSummary.resource}</p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
              <p className="text-[10px] text-slate-400 uppercase font-semibold">Decision</p>
              <div className="mt-0.5">
                <StatusBadge status={traceSummary.decision} />
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
              <p className="text-[10px] text-slate-400 uppercase font-semibold">HTTP Status</p>
              <p className="font-mono font-bold text-slate-900 mt-0.5">{traceSummary.status}</p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
              <p className="text-[10px] text-slate-400 uppercase font-semibold">Response Time</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5">{traceSummary.time} ms</p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5 col-span-2 sm:col-span-4 lg:col-span-1">
              <p className="text-[10px] text-slate-400 uppercase font-semibold">Sabab</p>
              <p className="text-slate-700 mt-0.5 truncate" title={traceSummary.reason}>
                {traceSummary.reason}
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-xl bg-slate-50 border border-dashed border-slate-200 p-3 text-xs text-slate-500">
            Jonli signal animatsiyasini ko‘rish uchun Access Request Lab yoki Security Audit orqali so‘rov yuboring.
          </div>
        )}
      </div>

      {/* Main Canvas + Details Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div className="lg:col-span-3 h-[560px] rounded-2xl border border-slate-200 bg-white shadow-card overflow-hidden dotted-canvas">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            nodeTypes={nodeTypes}
            onNodeClick={(_, node) => setSelectedNode(node.data)}
            fitView
            fitViewOptions={{ padding: 0.18 }}
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#CBD5E1" />
            <Controls />
            <MiniMap
              nodeStrokeWidth={3}
              zoomable
              pannable
              className="!rounded-xl !border !border-slate-200"
            />
          </ReactFlow>
        </div>

        {/* Node Details Panel */}
        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-card flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Komponent tafsilotlari</h3>
            <p className="text-xs text-slate-500 mt-0.5">Arxitekturadagi istalgan tugunni bosing</p>

            {selectedNode ? (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-3">
                  <p className="text-[11px] font-semibold text-blue-700 uppercase">{selectedNode.roleType}</p>
                  <p className="text-sm font-bold text-slate-900 mt-0.5">{selectedNode.label}</p>
                  <p className="text-xs text-slate-600 font-mono">{selectedNode.subtitle}</p>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{selectedNode.description}</p>
              </div>
            ) : (
              <div className="mt-6 rounded-xl bg-slate-50 border border-dashed border-slate-200 p-4 text-xs text-slate-500">
                Tafsilotlarni ko‘rish uchun diagrammadagi komponent ustiga bosing.
              </div>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 space-y-2 text-xs">
            <p className="font-semibold text-slate-700">Signal ranglari:</p>
            <div className="flex items-center gap-2 text-emerald-700">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              ALLOW — Resursga kirish ruxsat etildi
            </div>
            <div className="flex items-center gap-2 text-red-700">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
              DENY — PEP/OPA so‘rovni blokladi
            </div>
            <div className="flex items-center gap-2 text-amber-700">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
              REVOKE — Sessiya bekor qilindi
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
