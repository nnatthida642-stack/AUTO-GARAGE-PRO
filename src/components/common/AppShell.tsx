import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard, Calendar, CarFront, FileSpreadsheet, ClipboardList, Kanban,
  Hammer, Paintbrush, ShieldCheck, Wrench, CheckSquare, KeyRound, Users, Car,
  Package, ShoppingCart, Truck, Wallet, Award, UserCog, Cog, BarChart3,
  Bell, Settings, Search, Sun, Moon, LogOut, Menu, X, Plus, PanelLeftClose, PanelLeftOpen, FileText, BookOpen,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { ROLE_LABELS, SIDEBAR_MENUS } from '../../lib/constants';
import { useFirestoreCollection } from '../../hooks/useFirestoreCollection';
import type { MenuId, NotificationItem } from '../../types/garage';
import { PWAInstallButton, OfflineIndicator } from './PWAInstallButton';
import { GlobalSearchModal } from './GlobalSearchModal';

const MENU_ICONS: Record<MenuId, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  appointments: Calendar,
  checkins: CarFront,
  quotations: FileSpreadsheet,
  job_orders: ClipboardList,
  workflow: Kanban,
  body_work: Hammer,
  paint_work: Paintbrush,
  insurance: ShieldCheck,
  technician_tasks: Wrench,
  qc: CheckSquare,
  deliveries: KeyRound,
  customers: Users,
  vehicles: Car,
  inventory: Package,
  purchasing: ShoppingCart,
  suppliers: Truck,
  accounting: Wallet,
  billing_docs: FileText,
  warranties: Award,
  employees: UserCog,
  equipment: Cog,
  reports: BarChart3,
  messages: Bell,
  user_guide: BookOpen,
  settings: Settings,
};

interface AppShellProps {
  activeMenu: MenuId;
  onSelectMenu: (menu: MenuId) => void;
  onQuickAction: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeMenu,
  onSelectMenu,
  onQuickAction,
  children,
}) => {
  const { userProfile, branches, activeBranchId, setActiveBranchId, logout, can } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const { data: notifications } = useFirestoreCollection<NotificationItem>('notifications', {
    realtime: true,
    maxDocs: 40,
    filterBranch: false,
  });

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead && (n.targetUserId === 'all' || n.targetUserId === userProfile?.id)).length,
    [notifications, userProfile?.id],
  );

  const visibleMenus = useMemo(
    () => SIDEBAR_MENUS.filter((m) => can(m.id, 'view')),
    [can],
  );

  const groupedMenus = useMemo(() => {
    const groups = new Map<string, { label: string; items: typeof visibleMenus }>();
    for (const item of visibleMenus) {
      const existing = groups.get(item.group);
      if (existing) existing.items.push(item);
      else groups.set(item.group, { label: item.groupLabel, items: [item] });
    }
    return Array.from(groups.values());
  }, [visibleMenus]);

  const currentMenuLabel = SIDEBAR_MENUS.find((m) => m.id === activeMenu)?.label || 'Dashboard';

  return (
    <div className="min-h-screen bg-[#F1F5F9] dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col border-r border-slate-200 dark:border-slate-800 bg-[#0F172A] text-slate-200 shrink-0 transition-all duration-200 ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800">
          {!sidebarCollapsed && (
            <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
              AUTO GARAGE PRO
            </span>
          )}
          <button
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            title={sidebarCollapsed ? 'ขยายเมนู' : 'พับเมนู'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
          {groupedMenus.map((grp) => (
            <div key={grp.label} className="space-y-1">
              {!sidebarCollapsed && (
                <div className="px-3 text-[11px] font-medium text-slate-400">{grp.label}</div>
              )}
              {grp.items.map((item) => {
                const Icon = MENU_ICONS[item.id];
                const active = activeMenu === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => onSelectMenu(item.id)}
                    title={item.label}
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-800 p-3">
          <button
            onClick={() => void logout()}
            className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white whitespace-nowrap"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>ออกจากระบบ</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 h-14 lg:h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label="เปิดเมนูทั้งหมด"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-sm lg:text-base font-semibold text-[#0F172A] dark:text-white truncate">
              {currentMenuLabel}
            </h1>
          </div>

          <div className="flex items-center gap-2 lg:gap-3 shrink-0">
            <button
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-500 dark:text-slate-300 hover:border-[#2563EB] transition-colors whitespace-nowrap"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden md:inline">ค้นหาทะเบียน / ใบงาน / ลูกค้า...</span>
            </button>

            {branches.length > 0 && (
              <select
                value={activeBranchId}
                onChange={(e) => setActiveBranchId(e.target.value)}
                disabled={userProfile?.branchId !== 'all' && userProfile?.role !== 'super_admin' && userProfile?.role !== 'owner' && userProfile?.role !== 'manager'}
                className="hidden sm:block rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-slate-100 max-w-[150px]"
              >
                {(userProfile?.branchId === 'all' || userProfile?.role === 'super_admin' || userProfile?.role === 'owner' || userProfile?.role === 'manager') && (
                  <option value="all">ทุกสาขา</option>
                )}
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}

            <PWAInstallButton />

            <button
              onClick={toggleTheme}
              className="rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              title={theme === 'dark' ? 'โหมดสว่าง' : 'โหมดมืด'}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              onClick={() => onSelectMenu('messages')}
              className="relative rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              title="แจ้งเตือน"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            <div className="hidden md:flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-slate-800">
              {userProfile?.photoURL ? (
                <img
                  src={userProfile.photoURL}
                  alt={userProfile.displayName}
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 rounded-full object-cover"
                />
              ) : (
                <div className="h-7 w-7 rounded-full bg-[#2563EB] text-white text-xs font-bold flex items-center justify-center">
                  {userProfile?.displayName?.slice(0, 1) || 'A'}
                </div>
              )}
              <div className="text-left leading-tight max-w-[140px]">
                <div className="text-xs font-semibold truncate">{userProfile?.displayName}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {userProfile ? ROLE_LABELS[userProfile.role].split(' ')[0] : ''}
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 lg:p-6 pb-24 lg:pb-8 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Floating Action Button */}
      <button
        onClick={onQuickAction}
        className="no-print lg:hidden fixed bottom-20 right-4 z-40 h-12 w-12 rounded-full bg-[#2563EB] text-white shadow-lg flex items-center justify-center active:scale-95 transition-transform"
        aria-label="เพิ่มรายการด่วน"
      >
        <Plus className="h-5 w-5" />
      </button>

      {/* Mobile Bottom Navigation (4 core items, <= 15% sticky height cap) */}
      <nav className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center">
        <button
          onClick={() => onSelectMenu('dashboard')}
          className={`flex flex-col items-center justify-center h-full text-[10px] font-medium ${
            activeMenu === 'dashboard' ? 'text-[#2563EB]' : 'text-slate-500'
          }`}
        >
          <LayoutDashboard className="h-5 w-5 mb-0.5" />
          หน้าหลัก
        </button>
        <button
          onClick={() => onSelectMenu('job_orders')}
          className={`flex flex-col items-center justify-center h-full text-[10px] font-medium ${
            activeMenu === 'job_orders' ? 'text-[#2563EB]' : 'text-slate-500'
          }`}
        >
          <ClipboardList className="h-5 w-5 mb-0.5" />
          งานซ่อม
        </button>
        <button
          onClick={onQuickAction}
          className="flex flex-col items-center justify-center h-full text-[10px] font-medium text-[#2563EB]"
        >
          <CarFront className="h-5 w-5 mb-0.5" />
          รับรถ
        </button>
        <button
          onClick={() => onSelectMenu('messages')}
          className={`relative flex flex-col items-center justify-center h-full text-[10px] font-medium ${
            activeMenu === 'messages' ? 'text-[#2563EB]' : 'text-slate-500'
          }`}
        >
          <Bell className="h-5 w-5 mb-0.5" />
          แจ้งเตือน
        </button>
        <button
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center h-full text-[10px] font-medium text-slate-500"
        >
          <Menu className="h-5 w-5 mb-0.5" />
          อื่น ๆ
        </button>
      </nav>

      {/* Mobile Full Drawer */}
      {mobileMenuOpen && (
        <div className="no-print lg:hidden fixed inset-0 z-50 flex">
          <div className="w-72 max-w-[85vw] bg-[#0F172A] text-slate-200 h-full flex flex-col p-4 overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <span className="font-display font-bold text-white">AUTO GARAGE PRO</span>
              <button onClick={() => setMobileMenuOpen(false)} className="p-2 text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="py-4 space-y-4 flex-1">
              {groupedMenus.map((grp) => (
                <div key={grp.label} className="space-y-1">
                  <div className="px-2 text-[11px] text-slate-400">{grp.label}</div>
                  {grp.items.map((item) => {
                    const Icon = MENU_ICONS[item.id];
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          onSelectMenu(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                          activeMenu === item.id ? 'bg-[#2563EB] text-white' : 'text-slate-300'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <button
              onClick={() => void logout()}
              className="mt-4 flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2.5 text-sm text-slate-300"
            >
              <LogOut className="h-4 w-4" />
              ออกจากระบบ
            </button>
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={onSelectMenu}
      />
      <OfflineIndicator />
    </div>
  );
};
