export type PageId =
  | 'overview'
  | 'architecture'
  | 'devices'
  | 'access-lab'
  | 'sessions'
  | 'audit'
  | 'monitoring'
  | 'reports';

export interface AuthUser {
  username: string;
  full_name: string;
  email: string;
  role: 'employee' | 'admin' | 'auditor';
  token_exp?: number;
}

export interface LabUserProfile {
  username: string;
  full_name: string;
  email: string;
  role: 'employee' | 'admin' | 'auditor';
  department: string;
  mfa_enabled: boolean;
  allowed_resource: string;
}

export interface Device {
  id: string;
  device_name: string;
  owner_username: string;
  ip_address: string;
  registration_status: 'Registered' | 'Unknown';
  compliance_status: 'Compliant' | 'Non-compliant';
  risk_level: 'Low Risk' | 'Medium Risk' | 'High Risk';
  antivirus_status: 'Enabled' | 'Disabled';
  is_blocked: boolean;
  is_simulated_lab_attribute: boolean;
  last_activity: string;
  updated_at: string;
}

export interface UserSession {
  id: string;
  username: string;
  role: string;
  device_id: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  token_ref: string;
  last_resource?: string;
  created_at: string;
  last_seen_at: string;
  revoked_at?: string;
  revocation_reason?: string;
  revocation_latency_ms?: number;
  block_latency_ms?: number;
}

export interface ArchitectureTraceStep {
  node: string;
  status: 'ok' | 'deny' | 'revoke' | 'warning' | 'blocked';
  label: string;
}

export interface ArchitectureTrace {
  outcome: 'ALLOW' | 'DENY' | 'REVOKE';
  steps: ArchitectureTraceStep[];
}

export interface SecurityEvent {
  id: number;
  request_id: string;
  timestamp: string;
  event_type: string;
  username?: string;
  role?: string;
  device_id?: string;
  resource?: string;
  decision: 'ALLOW' | 'DENY' | 'REVOKED' | 'INFO';
  reason: string;
  http_status: number;
  response_time_ms: number;
  details?: {
    session_id?: string;
    evaluated_checks?: Record<string, boolean>;
    architecture_trace?: ArchitectureTrace;
    [key: string]: unknown;
  };
}

export interface DashboardOverview {
  kpis: {
    security_audit_score: number | null;
    active_sessions: number;
    total_requests: number;
    allowed_requests: number;
    denied_requests: number;
    revoked_sessions: number;
    registered_devices: number;
    high_risk_devices: number;
  };
  charts: {
    access_traffic: Array<{ time: string; allowed: number; denied: number }>;
    allow_vs_deny: Array<{ name: string; value: number }>;
    device_risk_distribution: Array<{ risk: string; count: number }>;
    audit_results: {
      audit_id: string;
      score: number;
      passed: number;
      failed: number;
      error: number;
      total: number;
      completed_at: string | null;
    } | null;
    zero_trust_controls: Array<{ control: string; score: number; fullMark: number }>;
    security_events_timeline: SecurityEvent[];
  };
}

export interface AuditTestResult {
  test_id: string;
  name: string;
  zero_trust_principle: string;
  principle_short?: string;
  status: 'PASS' | 'FAIL' | 'ERROR';
  http_status: number;
  expected_result: string;
  actual_result: string;
  response_time_ms: number;
  policy_decision: string;
  uses_simulated_posture?: boolean;
  evidence: string;
  remediation: string;
}

export interface AuditRun {
  id: string;
  started_at: string;
  completed_at?: string;
  duration_ms?: number;
  triggered_by: string;
  overall_score: number;
  passed_count: number;
  failed_count: number;
  error_count: number;
  total_tests: number;
  status: 'RUNNING' | 'COMPLETED' | 'ERROR';
  results: AuditTestResult[];
  summary: Record<string, unknown>;
}
