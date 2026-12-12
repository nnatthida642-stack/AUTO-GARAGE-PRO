import React, { useEffect, useState } from 'react';
import { LogOut, RotateCcw } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import type { MenuId } from './types/garage';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ErrorState, LoadingState } from './components/common/StateViews';
import { AppShell } from './components/common/AppShell';
import { LoginView } from './components/auth/LoginView';
import { CustomerPortalView } from './components/portal/CustomerPortalView';
import { DashboardModule } from './modules/DashboardModule';
import { CrmVehiclesModule } from './modules/CrmVehiclesModule';
import { AppointmentsCheckinModule } from './modules/AppointmentsCheckinModule';
import { QuotationsInsuranceModule } from './modules/QuotationsInsuranceModule';
import { WorkshopFlowModule } from './modules/WorkshopFlowModule';
import { QcDeliveryWarrantyModule } from './modules/QcDeliveryWarrantyModule';
import { InventoryPurchasingModule } from './modules/InventoryPurchasingModule';
import { AccountingModule } from './modules/AccountingModule';
import { BillingDocumentsModule } from './modules/BillingDocumentsModule';
import { HrEquipmentReportsModule } from './modules/HrEquipmentReportsModule';
import { MessagesSettingsModule } from './modules/MessagesSettingsModule';
import { UserGuideModule } from './modules/UserGuideModule';

function getInitialPortalToken(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  return params.get('portal');
}

const WorkspaceRouter: React.FC = () => {
  const { authReady, firebaseUser, userProfile, authError, can, logout } = useAuth();
  const [activeMenu, setActiveMenu] = useState<MenuId>('dashboard');
  const [portalToken, setPortalToken] = useState<string | null>(() => getInitialPortalToken());

  useEffect(() => {
    if (userProfile && !can(activeMenu, 'view')) {
      setActiveMenu(userProfile.role === 'customer' ? 'messages' : 'dashboard');
    }
  }, [userProfile, activeMenu, can]);

  const openPortal = (token: string) => {
    const clean = token.trim();
    if (!clean) return;
    const url = new URL(window.location.href);
    url.searchParams.set('portal', clean);
    window.history.replaceState({}, '', url.toString());
    setPortalToken(clean);
  };

  const exitPortal = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('portal');
    window.history.replaceState({}, '', url.toString());
    setPortalToken(null);
  };

  if (portalToken) {
    return <CustomerPortalView token={portalToken} onExit={exitPortal} />;
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F1F5F9] dark:bg-[#0F172A] flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <LoadingState label="กำลังตรวจสอบสิทธิ์และเชื่อมต่อฐานข้อมูล..." />
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <LoginView onOpenPortal={openPortal} />;
  }

  if (!userProfile && authError) {
    return (
      <div className="min-h-screen bg-[#F1F5F9] dark:bg-[#0F172A] flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-3">
          <ErrorState message={authError} onRetry={() => window.location.reload()} />
          <div className="flex justify-center gap-2">
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" /> โหลดใหม่
            </button>
            <button
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-medium"
            >
              <LogOut className="h-3.5 w-3.5" /> ออกจากระบบ
            </button>
          </div>
        </div>
      </div>
    );
  }

  const renderActiveModule = () => {
    switch (activeMenu) {
      case 'dashboard':
        return <DashboardModule onNavigate={setActiveMenu} />;
      case 'appointments':
      case 'checkins':
        return <AppointmentsCheckinModule mode={activeMenu} />;
      case 'quotations':
      case 'insurance':
        return <QuotationsInsuranceModule mode={activeMenu} />;
      case 'job_orders':
      case 'workflow':
      case 'body_work':
      case 'paint_work':
      case 'technician_tasks':
        return <WorkshopFlowModule mode={activeMenu} />;
      case 'qc':
      case 'deliveries':
      case 'warranties':
        return <QcDeliveryWarrantyModule mode={activeMenu} />;
      case 'customers':
      case 'vehicles':
        return <CrmVehiclesModule mode={activeMenu} />;
      case 'inventory':
      case 'purchasing':
      case 'suppliers':
        return <InventoryPurchasingModule mode={activeMenu} />;
      case 'accounting':
        return <AccountingModule />;
      case 'billing_docs':
        return <BillingDocumentsModule />;
      case 'employees':
      case 'equipment':
      case 'reports':
        return <HrEquipmentReportsModule mode={activeMenu} />;
      case 'messages':
      case 'settings':
        return <MessagesSettingsModule mode={activeMenu} />;
      case 'user_guide':
        return <UserGuideModule onNavigate={setActiveMenu} />;
      default:
        return <DashboardModule onNavigate={setActiveMenu} />;
    }
  };

  return (
    <AppShell
      activeMenu={activeMenu}
      onSelectMenu={setActiveMenu}
      onQuickAction={() => setActiveMenu('checkins')}
    >
      {renderActiveModule()}
    </AppShell>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <WorkspaceRouter />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
