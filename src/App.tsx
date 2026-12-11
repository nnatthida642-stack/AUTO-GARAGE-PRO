import React, { useEffect, useState } from 'react';
import { ShieldAlert, LogOut, QrCode } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import type { MenuId } from './types/garage';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { LoadingState } from './components/common/StateViews';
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
import { HrEquipmentReportsModule } from './modules/HrEquipmentReportsModule';
import { MessagesSettingsModule } from './modules/MessagesSettingsModule';

function getInitialPortalToken(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  return params.get('portal');
}

const WorkspaceRouter: React.FC = () => {
  const { authReady, firebaseUser, userProfile, can, logout } = useAuth();
  const [activeMenu, setActiveMenu] = useState<MenuId>('dashboard');
  const [portalToken, setPortalToken] = useState<string | null>(() => getInitialPortalToken());
  const [portalInput, setPortalInput] = useState('');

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

  if (!userProfile || userProfile.status !== 'active' || userProfile.role === 'customer') {
    return (
      <div className="min-h-screen bg-[#F1F5F9] dark:bg-[#0F172A] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 space-y-5 text-center text-[#0F172A] dark:text-white">
          <div className="mx-auto h-12 w-12 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-[#F59E0B] flex items-center justify-center">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold">
              {userProfile?.status === 'suspended'
                ? 'บัญชีถูกระงับการใช้งานชั่วคราว'
                : 'รอการกำหนดสิทธิ์พนักงานในระบบ'}
            </h2>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              บัญชี <strong>{firebaseUser.email}</strong> ยังอยู่ในสถานะเริ่มต้น ({userProfile?.role || 'customer'})
              กรุณาติดต่อผู้ดูแลระบบ (Super Admin) เพื่อกำหนดบทบาทพนักงานและสาขา หรือใช้รหัสติดตามงานซ่อมสำหรับลูกค้าด้านล่าง
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (portalInput.trim().length >= 24) openPortal(portalInput);
            }}
            className="flex gap-2 pt-2"
          >
            <input
              value={portalInput}
              onChange={(e) => setPortalInput(e.target.value)}
              placeholder="วางรหัส Token ติดตามงานซ่อม (24+ ตัวอักษร)"
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-2 text-xs font-medium text-white whitespace-nowrap"
            >
              <QrCode className="h-3.5 w-3.5" /> ดูสถานะ
            </button>
          </form>

          <button
            onClick={() => void logout()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 py-2.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <LogOut className="h-4 w-4" /> ออกจากระบบ ({firebaseUser.email})
          </button>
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
      case 'employees':
      case 'equipment':
      case 'reports':
        return <HrEquipmentReportsModule mode={activeMenu} />;
      case 'messages':
      case 'settings':
        return <MessagesSettingsModule mode={activeMenu} />;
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
