import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AuditTestResult, SecurityEvent } from '../types';

export interface AuditProgressMessage {
  audit_id: string;
  event_kind: 'started' | 'test_progress' | 'completed' | 'error';
  payload: {
    results?: AuditTestResult[];
    progress?: number;
    duration_ms?: number;
    message?: string;
  };
}

interface WebSocketContextValue {
  connected: boolean;
  liveEvents: SecurityEvent[];
  latestTraceEvent: SecurityEvent | null;
  lastAuditProgress: AuditProgressMessage | null;
  eventTick: number;
}

const WebSocketContext = createContext<WebSocketContextValue | undefined>(undefined);

export function WebSocketProvider({ children }: { children: React.ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [liveEvents, setLiveEvents] = useState<SecurityEvent[]>([]);
  const [latestTraceEvent, setLatestTraceEvent] = useState<SecurityEvent | null>(null);
  const [lastAuditProgress, setLastAuditProgress] = useState<AuditProgressMessage | null>(null);
  const [eventTick, setEventTick] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let active = true;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (!active) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws/events`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        setConnected(true);
      };

      ws.onmessage = (msg) => {
        try {
          const data = JSON.parse(msg.data);
          if (data.type === 'security_event' && data.event) {
            const ev = data.event as SecurityEvent;
            setLiveEvents((prev) => [ev, ...prev].slice(0, 150));
            setEventTick((n) => n + 1);
            if (ev.details?.architecture_trace) {
              setLatestTraceEvent(ev);
            }
          } else if (data.type === 'audit_progress') {
            setLastAuditProgress({
              audit_id: data.audit_id,
              event_kind: data.event_kind,
              payload: data.payload || {},
            });
            setEventTick((n) => n + 1);
          }
        } catch {
          // ignore malformed message
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setConnected(false);
        reconnectTimer = window.setTimeout(connect, 2500);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    const pingInterval = window.setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send('ping');
      }
    }, 25000);

    return () => {
      active = false;
      window.clearInterval(pingInterval);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  return (
    <WebSocketContext.Provider
      value={{ connected, liveEvents, latestTraceEvent, lastAuditProgress, eventTick }}
    >
      {children}
    </WebSocketContext.Provider>
  );
}

export function useWebSocket() {
  const ctx = useContext(WebSocketContext);
  if (!ctx) throw new Error('useWebSocket must be used within WebSocketProvider');
  return ctx;
}
