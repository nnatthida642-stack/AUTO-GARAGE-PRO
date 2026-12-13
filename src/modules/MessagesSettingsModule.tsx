import React, { useEffect, useState } from 'react';
import Swal from 'sweetalert2';
import {
  Bell, Send, RefreshCw, Settings, Building2, Users, Download, CheckCircle2, MessageSquare, Database, Smartphone, Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useFirestoreCollection } from '../hooks/useFirestoreCollection';
import { BOOTSTRAP_ADMIN_EMAIL, ROLE_LABELS } from '../lib/constants';
import { authFetch } from '../lib/firebase';
import { formatThaiDate, getWorkflowLabel, todayBangkokISO } from '../lib/formatters';
import { downloadIOSInstallProfile } from '../lib/iosMobileConfig';
import { createAuditDoc, makeDocId, updateAuditDoc } from '../services/firestoreService';
import { clearDemoGarageData, seedDemoGarageData } from '../services/demoSeedService';
import type {
  Customer,
  JobOrder,
  NotificationItem,
  RoleKey,
  UserAccount,
} from '../types/garage';
import { EmptyState, ErrorState, LoadingState } from '../components/common/StateViews';
import { LineFlexStudio } from '../components/common/LineFlexStudio';

type MsgSettingsMode = 'messages' | 'settings';

interface NotificationLog {
  id: string;
  organizationId: string;
  branchId: string;
  status: string;
  isDeleted: boolean;
  createdAt: unknown;
  createdBy: string;
  updatedAt: unknown;
  updatedBy: string;
  channel: string;
  recipient: string;
  jobNumber?: string;
  message: string;
  errorDetail?: string;
}

export const MessagesSettingsModule: React.FC<{ mode: MsgSettingsMode }> = ({ mode }) => {
  const { userProfile, organization, branches, activeBranchId, settings, refreshContext, can } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const orgId = userProfile?.organizationId || '';
  const branchId = activeBranchId === 'all' ? 'branch_hq' : activeBranchId;
  const calendar = settings?.dateCalendar || 'BE';

  const notificationsState = useFirestoreCollection<NotificationItem>('notifications', {
    realtime: true,
    filterBranch: false,
  });
  const logsState = useFirestoreCollection<NotificationLog>('notification_logs', {
    realtime: true,
    filterBranch: false,
  });
  const usersState = useFirestoreCollection<UserAccount>('users', {
    realtime: true,
    filterBranch: false,
  });
  const customersState = useFirestoreCollection<Customer>('customers');
  const jobsState = useFirestoreCollection<JobOrder>('job_orders');

  // LINE OA status
  const [lineStatus, setLineStatus] = useState<{ connected: boolean; webhookPath: string } | null>(null);
  const [lineTo, setLineTo] = useState('');
  const [lineJobId, setLineJobId] = useState('');
  const [lineText, setLineText] = useState('แจ้งอัปเดตสถานะรถยนต์ของท่านจาก AUTO GARAGE PRO');
  const [sendingLine, setSendingLine] = useState(false);

  // Settings form state
  const [orgName, setOrgName] = useState(organization?.name || '');
  const [orgPhone, setOrgPhone] = useState(organization?.phone || '');
  const [orgTaxId, setOrgTaxId] = useState(organization?.taxId || '');
  const [orgAddress, setOrgAddress] = useState(organization?.address || '');
  const [vatRate, setVatRate] = useState(organization?.vatRate ?? 7);
  const [dateCalendar, setDateCalendar] = useState<'BE' | 'AD'>(settings?.dateCalendar || 'BE');
  const [warrantyMonths, setWarrantyMonths] = useState(settings?.defaultWarrantyMonths ?? 6);
  const [footerNote, setFooterNote] = useState(settings?.documentFooterNote || '');

  // New Branch modal
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [branchForm, setBranchForm] = useState({ code: '', name: '', phone: '', address: '', dailyCapacity: 10 });
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [clearingDemo, setClearingDemo] = useState(false);

  useEffect(() => {
    setOrgName(organization?.name || '');
    setOrgPhone(organization?.phone || '');
    setOrgTaxId(organization?.taxId || '');
    setOrgAddress(organization?.address || '');
    setVatRate(organization?.vatRate ?? 7);
    setDateCalendar(settings?.dateCalendar || 'BE');
    setWarrantyMonths(settings?.defaultWarrantyMonths ?? 6);
    setFooterNote(settings?.documentFooterNote || '');
  }, [organization, settings]);

  useEffect(() => {
    let active = true;
    authFetch('/api/line/status')
      .then((r) => r.json())
      .then((data) => {
        if (active) setLineStatus(data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleMarkRead = async (n: NotificationItem) => {
    if (!userProfile || n.isRead) return;
    await updateAuditDoc('notifications', n.id, userProfile.id, {
      isRead: true,
      readAt: new Date().toISOString(),
    });
  };

  const handleSendLine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || !lineTo.trim()) return;
    setSendingLine(true);
    const job = jobsState.data.find((j) => j.id === lineJobId);
    const logId = makeDocId('nlog');
    try {
      const res = await authFetch('/api/line/send', {
        method: 'POST',
        body: JSON.stringify({
          to: lineTo.trim(),
          idempotencyKey: `${logId}_${Date.now()}`,
          type: job ? 'flex' : 'text',
          text: lineText,
          flex: job
            ? {
                title: 'อัปเดตสถานะรถยนต์ของคุณ',
                jobNumber: job.jobNumber,
                plateNumber: job.plateNumber,
                vehicleSummary: job.vehicleSummary,
                statusLabel: getWorkflowLabel(job.workflowStep),
                progressPercent: job.progressPercent,
                message: lineText,
                portalUrl: job.portalTokenId ? `${window.location.origin}/?portal=${job.portalTokenId}` : undefined,
              }
            : undefined,
        }),
      });
      const json = await res.json();
      await createAuditDoc(
        'notification_logs',
        logId,
        orgId,
        branchId,
        userProfile.id,
        {
          channel: 'LINE_OA',
          recipient: lineTo.trim(),
          jobNumber: job?.jobNumber || '-',
          message: lineText,
          errorDetail: res.ok ? '' : json.error || 'LINE API Error',
        },
        res.ok ? 'sent' : 'failed',
      );
      if (res.ok) {
        await Swal.fire({ icon: 'success', title: 'ส่งข้อความ LINE OA สำเร็จ' });
      } else {
        await Swal.fire({ icon: 'warning', title: 'ไม่สามารถส่ง LINE OA ได้', text: json.error || 'ตรวจสอบการตั้งค่า LINE Secrets' });
      }
    } finally {
      setSendingLine(false);
    }
  };

  const handleRetryLog = async (log: NotificationLog) => {
    if (!userProfile) return;
    const res = await authFetch('/api/line/send', {
      method: 'POST',
      body: JSON.stringify({
        to: log.recipient,
        idempotencyKey: `retry_${log.id}_${Date.now()}`,
        type: 'text',
        text: log.message,
      }),
    });
    const json = await res.json();
    await updateAuditDoc('notification_logs', log.id, userProfile.id, {
      status: res.ok ? 'sent' : 'failed',
      errorDetail: res.ok ? '' : json.error || 'Retry failed',
    });
    if (res.ok) {
      await Swal.fire({ icon: 'success', title: 'ส่งข้อความซ้ำสำเร็จ' });
    } else {
      await Swal.fire({ icon: 'error', title: 'ส่งซ้ำไม่สำเร็จ', text: json.error });
    }
  };

  const handleSaveOrgSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || !organization) return;
    try {
      await updateAuditDoc('organizations', organization.id, userProfile.id, {
        name: orgName,
        phone: orgPhone,
        taxId: orgTaxId,
        address: orgAddress,
        vatRate: Number(vatRate),
        dateCalendar,
      });
      await updateAuditDoc('system_settings', 'default', userProfile.id, {
        vatRate: Number(vatRate),
        dateCalendar,
        defaultWarrantyMonths: Number(warrantyMonths),
        documentFooterNote: footerNote,
      });
      await refreshContext();
      await Swal.fire({ icon: 'success', title: 'บันทึกการตั้งค่าระบบเรียบร้อยแล้ว', timer: 1500, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  const handleUpdateUserRole = async (u: UserAccount, newRole: RoleKey, newStatus: UserAccount['status']) => {
    if (!userProfile) return;
    if (u.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && newRole !== 'super_admin') {
      await Swal.fire({ icon: 'warning', title: 'ไม่สามารถลดสิทธิ์บัญชีผู้ดูแลหลักได้' });
      return;
    }
    try {
      await updateAuditDoc('users', u.id, userProfile.id, {
        role: newRole,
        status: newStatus,
      });
      await Swal.fire({ icon: 'success', title: 'อัปเดตสิทธิ์ผู้ใช้งานแล้ว', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'อัปเดตสิทธิ์ไม่สำเร็จ', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    try {
      const brId = makeDocId('br');
      await createAuditDoc(
        'branches',
        brId,
        orgId,
        brId,
        userProfile.id,
        {
          code: branchForm.code,
          name: branchForm.name,
          phone: branchForm.phone,
          address: branchForm.address,
          taxBranchCode: '00001',
          dailyCapacity: Number(branchForm.dailyCapacity || 10),
        },
        'active',
      );
      await refreshContext();
      setBranchModalOpen(false);
      await Swal.fire({ icon: 'success', title: 'เพิ่มสาขาใหม่สำเร็จ' });
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'เพิ่มสาขาไม่สำเร็จ', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  const handleExportJsonBackup = () => {
    const backup = {
      exportedAt: new Date().toISOString(),
      organization,
      branches,
      customers: customersState.data,
      jobs: jobsState.data,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `auto_garage_pro_backup_${todayBangkokISO()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleSeedDemoFromSettings = async () => {
    if (!userProfile) return;
    setSeedingDemo(true);
    try {
      const res = await seedDemoGarageData({
        userId: userProfile.id,
        orgId,
        branchId,
        forceCheck: true,
      });
      if (res.alreadySeeded) {
        await Swal.fire({ icon: 'info', title: 'มีข้อมูลตัวอย่างในระบบแล้ว', text: 'ข้อมูลตัวอย่างถูกติดตั้งไว้เรียบร้อยแล้ว' });
      } else {
        await Swal.fire({
          icon: 'success',
          title: `สร้างข้อมูลตัวอย่างสำเร็จ (${res.createdCount} รายการ)`,
          text: 'ลูกค้า รถยนต์ งานซ่อม 7 สถานะ เคลมประกัน อะไหล่ สูตรสี และบัญชีพร้อมใช้งานแล้ว',
        });
      }
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'สร้างข้อมูลตัวอย่างไม่สำเร็จ', text: err instanceof Error ? err.message : '' });
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleClearDemoFromSettings = async () => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: 'ลบข้อมูลตัวอย่างทั้งหมดเพื่อเริ่มใช้งานจริง?',
      text: 'ระบบจะลบข้อมูลตัวอย่าง (demo_*) เช่น ลูกค้า รถยนต์ ใบสั่งซ่อม เคลมประกัน อะไหล่ สูตรสี และบิลตัวอย่าง โดยไม่กระทบข้อมูลจริงหรือบิลที่คุณสร้างเอง',
      showCancelButton: true,
      confirmButtonText: 'ยืนยันลบข้อมูลตัวอย่าง',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#EF4444',
    });
    if (!confirm.isConfirmed) return;

    setClearingDemo(true);
    try {
      const res = await clearDemoGarageData({
        userId: userProfile.id,
        orgId,
        branchId,
      });
      await Promise.all([
        customersState.reload(),
        jobsState.reload(),
        notificationsState.reload(),
        refreshContext(),
      ]);
      await Swal.fire({
        icon: 'success',
        title: `ลบข้อมูลตัวอย่างสำเร็จ (${res.removedCount} รายการ)`,
        text: 'ฐานข้อมูลสะอาดพร้อมสำหรับการใช้งานจริงแล้ว',
      });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ลบข้อมูลตัวอย่างไม่สำเร็จ',
        text: err instanceof Error ? err.message : '',
      });
    } finally {
      setClearingDemo(false);
    }
  };

  if (notificationsState.loading || logsState.loading) {
    return <LoadingState />;
  }
  if (notificationsState.error) {
    return <ErrorState message={notificationsState.error} />;
  }

  // ---------------- MESSAGES & NOTIFICATIONS ----------------
  if (mode === 'messages') {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">ข้อความและแจ้งเตือน (In-App & LINE OA)</h2>
            <p className="text-xs text-slate-500">ติดตามแจ้งเตือนภายในระบบและส่งสถานะงานซ่อมถึงลูกค้าผ่าน LINE Official Account</p>
          </div>
          <div className="text-xs font-medium">
            สถานะ LINE Messaging API:{' '}
            <span className={lineStatus?.connected ? 'text-[#22C55E]' : 'text-[#F59E0B]'}>
              {lineStatus?.connected ? 'เชื่อมต่อพร้อมใช้งาน' : 'ยังไม่ได้ตั้งค่า Token บน Server'}
            </span>
          </div>
        </div>

        <LineFlexStudio jobs={jobsState.data} shopName={organization?.name || 'AUTO GARAGE PRO'} />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Send LINE OA Box */}
          <form onSubmit={handleSendLine} className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-xs h-fit">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#22C55E]" /> ส่งข้อความด่วน LINE OA (รายบุคคล / กลุ่ม)
            </h3>
            <div>
              <label className="block font-medium mb-1">เลือกจากทะเบียนลูกค้าที่มี LINE ID</label>
              <select
                onChange={(e) => setLineTo(e.target.value)}
                value=""
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              >
                <option value="">-- เลือกลูกค้า --</option>
                {customersState.data.filter((c) => c.lineUserId).map((c) => (
                  <option key={c.id} value={c.lineUserId}>{c.fullName} ({c.lineUserId})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">LINE User ID (U...) หรือ Group ID (C...) *</label>
              <input required value={lineTo} onChange={(e) => setLineTo(e.target.value)} placeholder="Uxxxxxxxx... หรือ Cxxxxxxxx..." className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono" />
            </div>
            <div>
              <label className="block font-medium mb-1">แนบ Flex Card จากใบงาน (ไม่บังคับ)</label>
              <select value={lineJobId} onChange={(e) => setLineJobId(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                <option value="">-- ส่งข้อความตัวอักษรปกติ --</option>
                {jobsState.data.map((j) => (
                  <option key={j.id} value={j.id}>{j.jobNumber} · {j.plateNumber}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">ข้อความแจ้งลูกค้า *</label>
              <textarea required rows={3} value={lineText} onChange={(e) => setLineText(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
            </div>
            <button
              type="submit"
              disabled={sendingLine}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#22C55E] py-2.5 font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
            >
              <Send className="h-4 w-4" /> {sendingLine ? 'กำลังส่ง...' : 'ส่งข้อความ LINE OA'}
            </button>
          </form>

          {/* Notification Inbox + Dispatch Logs */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#2563EB]" /> แจ้งเตือนภายในระบบ
              </h3>
              {notificationsState.data.length === 0 ? (
                <EmptyState title="ไม่มีแจ้งเตือนค้างอ่าน" description="แจ้งเตือนจากนัดหมาย การอนุมัติเคลม อะไหล่ใกล้หมด และ QC จะแสดงที่นี่" />
              ) : (
                <div className="space-y-2">
                  {notificationsState.data.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => void handleMarkRead(n)}
                      className={`rounded-lg border p-3 text-xs cursor-pointer transition-colors ${
                        n.isRead
                          ? 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 opacity-75'
                          : 'border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/30'
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span>{n.title}</span>
                        <span className="text-[11px] text-slate-400">{formatThaiDate(n.createdAt as string, calendar, true)}</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 mt-1">{n.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-bold">ประวัติการส่งแจ้งเตือน LINE OA (Notification Logs)</h3>
              {logsState.data.length === 0 ? (
                <p className="text-xs text-slate-500">ยังไม่มีประวัติการส่งข้อความ</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {logsState.data.slice(0, 10).map((log) => (
                    <div key={log.id} className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-2">
                      <div>
                        <div className="font-medium">{log.recipient} · {log.jobNumber}</div>
                        <div className="text-slate-500">{log.message}</div>
                        {log.errorDetail && <div className="text-[#EF4444] text-[11px]">{log.errorDetail}</div>}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={log.status === 'sent' ? 'text-[#22C55E] font-semibold' : 'text-[#EF4444] font-semibold'}>
                          {log.status === 'sent' ? 'ส่งสำเร็จ' : 'ล้มเหลว'}
                        </span>
                        {log.status !== 'sent' && (
                          <button
                            onClick={() => void handleRetryLog(log)}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px]"
                          >
                            <RefreshCw className="h-3 w-3" /> ส่งซ้ำ
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------------- SYSTEM SETTINGS ----------------
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">ตั้งค่าระบบ สาขา และสิทธิ์ผู้ใช้งาน (RBAC 14 บทบาท)</h2>
          <p className="text-xs text-slate-500">จัดการข้อมูลอู่ ภาษีมูลค่าเพิ่ม ปฏิทิน พ.ศ./ค.ศ. สาขา สิทธิ์พนักงาน และสำรองข้อมูล</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(userProfile?.role === 'super_admin' || userProfile?.role === 'owner' || userProfile?.role === 'manager') && (
            <>
              <button
                type="button"
                disabled={clearingDemo}
                onClick={() => void handleClearDemoFromSettings()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#EF4444] px-3 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" /> {clearingDemo ? 'กำลังลบข้อมูลตัวอย่าง...' : 'ลบข้อมูลตัวอย่างทั้งหมด (เริ่มใช้งานจริง)'}
              </button>
              <button
                type="button"
                disabled={seedingDemo}
                onClick={() => void handleSeedDemoFromSettings()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <Database className="h-4 w-4 text-[#2563EB]" /> {seedingDemo ? 'กำลังสร้างข้อมูลตัวอย่าง...' : 'สร้างข้อมูลตัวอย่าง (Demo)'}
              </button>
            </>
          )}
          <button
            onClick={toggleTheme}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            ธีมปัจจุบัน: {theme === 'dark' ? 'โหมดมืด' : 'โหมดสว่าง'}
          </button>
          <button
            onClick={handleExportJsonBackup}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <Download className="h-4 w-4 text-[#2563EB]" /> สำรองข้อมูล JSON
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Organization & Accounting Settings */}
        <form onSubmit={handleSaveOrgSettings} className="lg:col-span-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <Settings className="h-4 w-4 text-[#2563EB]" /> ข้อมูลอู่และตั้งค่ามาตรฐาน
          </h3>
          <div>
            <label className="block font-medium mb-1">ชื่ออู่ / บริษัท</label>
            <input required value={orgName} onChange={(e) => setOrgName(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">โทรศัพท์</label>
              <input value={orgPhone} onChange={(e) => setOrgPhone(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">เลขประจำตัวผู้เสียภาษี</label>
              <input value={orgTaxId} onChange={(e) => setOrgTaxId(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">อัตรา VAT (%)</label>
              <input type="number" min={0} max={20} value={vatRate} onChange={(e) => setVatRate(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
            </div>
            <div>
              <label className="block font-medium mb-1">รูปแบบปีปฏิทิน</label>
              <select value={dateCalendar} onChange={(e) => setDateCalendar(e.target.value as 'BE' | 'AD')} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                <option value="BE">พุทธศักราช (พ.ศ.)</option>
                <option value="AD">คริสต์ศักราช (ค.ศ.)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">รับประกันงานซ่อมเริ่มต้น (เดือน)</label>
              <input type="number" min={1} max={60} value={warrantyMonths} onChange={(e) => setWarrantyMonths(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">ที่อยู่อู่</label>
            <textarea rows={2} value={orgAddress} onChange={(e) => setOrgAddress(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
          </div>
          <div>
            <label className="block font-medium mb-1">ข้อความท้ายเอกสาร A4</label>
            <input value={footerNote} onChange={(e) => setFooterNote(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
          </div>
          {can('settings', 'edit') && (
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white">
              <CheckCircle2 className="h-4 w-4" /> บันทึกการตั้งค่า
            </button>
          )}
        </form>

        {/* Branches & LINE Integration Status */}
        <div className="lg:col-span-6 space-y-4 text-xs">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#2563EB]" /> สาขาในองค์กร ({branches.length})
              </h3>
              {can('settings', 'create') && (
                <button
                  onClick={() => setBranchModalOpen(true)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-medium hover:border-[#2563EB]"
                >
                  + เพิ่มสาขา
                </button>
              )}
            </div>
            <div className="space-y-2">
              {branches.map((b) => (
                <div key={b.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between">
                  <div>
                    <div className="font-semibold">{b.name} ({b.code})</div>
                    <div className="text-slate-500">{b.address || 'ยังไม่ได้ระบุที่อยู่'}</div>
                  </div>
                  <span className="text-slate-500 tabular-nums">รองรับ {b.dailyCapacity} คัน/วัน</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2">
            <h3 className="text-sm font-bold">การเชื่อมต่อ LINE Official Account (Server-Side)</h3>
            <p className="text-slate-500">
              Token และ Channel Secret ถูกเก็บรักษาบน Server Environment Secrets เท่านั้น เพื่อความปลอดภัยสูงสุด
            </p>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 font-mono text-[11px] space-y-1">
              <div>สถานะ: {lineStatus?.connected ? 'CONNECTED' : 'NOT_CONFIGURED'}</div>
              <div>Webhook Path: {lineStatus?.webhookPath || '/api/line/webhook'}</div>
              <div>Env Keys: LINE_CHANNEL_ACCESS_TOKEN, LINE_CHANNEL_SECRET</div>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-[#2563EB]" /> ติดตั้งแอปลง iPhone / iPad (iOS)
            </h3>
            <p className="text-slate-500">
              สร้างและดาวน์โหลดไฟล์โปรไฟล์ Apple Web Clip (<code className="font-mono">AutoGaragePro.mobileconfig</code>) เพื่อกดติดตั้งเป็นแอปบนหน้าจอโฮม iPhone / iPad ได้ทันที
            </p>
            <button
              type="button"
              onClick={() => void downloadIOSInstallProfile()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Download className="h-4 w-4" /> ดาวน์โหลดไฟล์ติดตั้ง iOS (.mobileconfig)
            </button>
          </div>
        </div>
      </div>

      {/* Users & 14-Role RBAC Table */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <Users className="h-4 w-4 text-[#2563EB]" /> จัดการบัญชีผู้ใช้งานและสิทธิ์ RBAC (14 บทบาท)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-3 text-left font-semibold">ชื่อผู้ใช้งาน</th>
                <th className="py-2.5 px-3 text-left font-semibold">อีเมล</th>
                <th className="py-2.5 px-3 text-left font-semibold">บทบาท (Role)</th>
                <th className="py-2.5 px-3 text-left font-semibold">สถานะบัญชี</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {usersState.data.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 px-3 font-medium">{u.displayName}</td>
                  <td className="py-2.5 px-3 font-mono">{u.email}</td>
                  <td className="py-2.5 px-3">
                    <select
                      disabled={!can('settings', 'edit')}
                      value={u.role}
                      onChange={(e) => void handleUpdateUserRole(u, e.target.value as RoleKey, u.status)}
                      className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                    >
                      {Object.entries(ROLE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 px-3">
                    <select
                      disabled={!can('settings', 'edit')}
                      value={u.status}
                      onChange={(e) => void handleUpdateUserRole(u, u.role, e.target.value as UserAccount['status'])}
                      className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                    >
                      <option value="active">ใช้งานปกติ</option>
                      <option value="pending">รออนุมัติ</option>
                      <option value="suspended">ระงับการใช้งาน</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {branchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleCreateBranch} className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">เพิ่มสาขาใหม่</h3>
              <button type="button" onClick={() => setBranchModalOpen(false)} className="text-slate-500">ปิด</button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">รหัสสาขา *</label>
                <input required placeholder="BR-02" value={branchForm.code} onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">ความจุต่อวัน (คัน)</label>
                <input type="number" min={1} value={branchForm.dailyCapacity} onChange={(e) => setBranchForm({ ...branchForm, dailyCapacity: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">ชื่อสาขา *</label>
              <input required value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">โทรศัพท์</label>
              <input value={branchForm.phone} onChange={(e) => setBranchForm({ ...branchForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">ที่อยู่</label>
              <input value={branchForm.address} onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setBranchModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
              <button type="submit" className="rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white">บันทึกสาขา</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
