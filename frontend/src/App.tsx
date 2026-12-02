import { useState } from 'react';
import { AppShell } from './components/layout/AppShell';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { WebSocketProvider } from './context/WebSocketContext';
import { AccessRequestLabPage } from './pages/AccessRequestLabPage';
import { ActiveSessionsPage } from './pages/ActiveSessionsPage';
import { AuditReportsPage } from './pages/AuditReportsPage';
import { IdentityDevicesPage } from './pages/IdentityDevicesPage';
import { LiveArchitecturePage } from './pages/LiveArchitecturePage';
import { LiveMonitoringPage } from './pages/LiveMonitoringPage';
import { OverviewPage } from './pages/OverviewPage';
import { SecurityAuditPage } from './pages/SecurityAuditPage';
import { PageId } from './types';

function MainRouter() {
  const [activePage, setActivePage] = useState<PageId>('overview');

  const renderPage = () => {
    switch (activePage) {
      case 'overview':
        return <OverviewPage onNavigate={setActivePage} />;
      case 'architecture':
        return <LiveArchitecturePage />;
      case 'devices':
        return <IdentityDevicesPage />;
      case 'access-lab':
        return <AccessRequestLabPage />;
      case 'sessions':
        return <ActiveSessionsPage />;
      case 'audit':
        return <SecurityAuditPage />;
      case 'monitoring':
        return <LiveMonitoringPage />;
      case 'reports':
        return <AuditReportsPage />;
      default:
        return <OverviewPage onNavigate={setActivePage} />;
    }
  };

  return (
    <AppShell activePage={activePage} onSelectPage={setActivePage}>
      {renderPage()}
    </AppShell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <WebSocketProvider>
          <MainRouter />
        </WebSocketProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
