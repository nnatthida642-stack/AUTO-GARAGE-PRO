import React, { useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  LineChart, Line, PieChart, Pie, Cell, Legend, AreaChart, Area,
} from 'recharts';
import { X, ArrowRight, Database, MessageSquare } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useFirestoreCollection } from '../hooks/useFirestoreCollection';
import { formatNumber, formatTHB, fromSatang, todayBangkokISO, getWorkflowLabel } from '../lib/formatters';
import { seedDemoGarageData } from '../services/demoSeedService';
import type {
  Employee,
  ExpenseRecord,
  InsuranceClaim,
  Invoice,
  JobOrder,
  MenuId,
  PaymentRecord,
  StockMovement,
} from '../types/garage';
import { EmptyState, ErrorState, LoadingState } from '../components/common/StateViews';

type PeriodFilter = 'today' | 'week' | 'month' | 'year' | 'custom';

const CHART_COLORS = ['#2563EB', '#38BDF8', '#22C55E', '#F59E0B', '#EF4444', '#6366F1', '#14B8A6'];

export const DashboardModule: React.FC<{
  onNavigate: (menu: MenuId) => void;
}> = ({ onNavigate }) => {
  const { userProfile, branches, activeBranchId, setActiveBranchId } = useAuth();
  const [period, setPeriod] = useState<PeriodFilter>('month');
  const [repairTypeFilter, setRepairTypeFilter] = useState<string>('all');
  const [insuranceFilter, setInsuranceFilter] = useState<string>('all');
  const [customStart, setCustomStart] = useState<string>(todayBangkokISO());
  const [customEnd, setCustomEnd] = useState<string>(todayBangkokISO());
  const [seeding, setSeeding] = useState(false);
  const [drilldown, setDrilldown] = useState<{ title: string; items: Array<{ code: string; title: string; detail: string; menu: MenuId }> } | null>(null);

  const jobsState = useFirestoreCollection<JobOrder>('job_orders', { realtime: true, maxDocs: 200 });
  const invoicesState = useFirestoreCollection<Invoice>('invoices', { realtime: true, maxDocs: 200 });
  const paymentsState = useFirestoreCollection<PaymentRecord>('payments', { realtime: false, maxDocs: 200 });
  const expensesState = useFirestoreCollection<ExpenseRecord>('expenses', { realtime: false, maxDocs: 200 });
  const claimsState = useFirestoreCollection<InsuranceClaim>('insurance_claims', { realtime: true, maxDocs: 200 });
  const movementsState = useFirestoreCollection<StockMovement>('stock_movements', { realtime: false, maxDocs: 200 });
  const employeesState = useFirestoreCollection<Employee>('employees', { realtime: false, maxDocs: 100 });

  const todayStr = todayBangkokISO();

  const filteredJobs = useMemo(() => {
    return jobsState.data.filter((j) => {
      if (repairTypeFilter !== 'all' && j.repairType !== repairTypeFilter) return false;
      if (insuranceFilter !== 'all' && !j.claimId) return false;
      if (period === 'today') return j.startDate === todayStr;
      if (period === 'custom') return (!customStart || j.startDate >= customStart) && (!customEnd || j.startDate <= customEnd);
      if (period === 'week') {
        const d = new Date();
        d.setDate(d.getDate() - 7);
        return j.startDate >= d.toISOString().slice(0, 10);
      }
      if (period === 'month') return j.startDate.slice(0, 7) === todayStr.slice(0, 7);
      if (period === 'year') return j.startDate.slice(0, 4) === todayStr.slice(0, 4);
      return true;
    });
  }, [jobsState.data, repairTypeFilter, insuranceFilter, period, todayStr, customStart, customEnd]);

  const kpis = useMemo(() => {
    const activeJobs = jobsState.data.filter((j) => j.workflowStep !== 'delivered' && j.workflowStep !== 'closed');
    const todayCheckins = jobsState.data.filter((j) => j.startDate === todayStr);
    const waitEstimate = activeJobs.filter((j) => ['checkin', 'damage_inspect', 'estimating'].includes(j.workflowStep));
    const waitCustomer = activeJobs.filter((j) => j.workflowStep === 'wait_customer_approve');
    const waitInsurance = activeJobs.filter((j) => j.workflowStep === 'wait_insurance_approve');
    const waitParts = activeJobs.filter((j) => j.workflowStep === 'wait_parts');
    const repairing = activeJobs.filter((j) => ['disassembly', 'reassembly'].includes(j.workflowStep));
    const bodyWork = activeJobs.filter((j) => ['body_repair', 'welding_pulling'].includes(j.workflowStep));
    const painting = activeJobs.filter((j) => ['putty_prep', 'sanding', 'primer', 'paint_mixing', 'base_coat', 'clear_coat', 'baking', 'polishing'].includes(j.workflowStep));
    const qcCheck = activeJobs.filter((j) => j.workflowStep === 'qc_check');
    const readyDelivery = activeJobs.filter((j) => j.workflowStep === 'ready_delivery');
    const delivered = filteredJobs.filter((j) => j.workflowStep === 'delivered' || j.workflowStep === 'closed');
    const overdue = activeJobs.filter((j) => j.dueDate && j.dueDate < todayStr);
    const rework = jobsState.data.filter((j) => j.isRework || j.workflowStep === 'rework');

    const revenueToday = paymentsState.data
      .filter((p) => p.verifiedByStaff && p.paidAt.slice(0, 10) === todayStr)
      .reduce((s, p) => s + p.amountSatang, 0);
    const revenueMonth = paymentsState.data
      .filter((p) => p.verifiedByStaff && p.paidAt.slice(0, 7) === todayStr.slice(0, 7))
      .reduce((s, p) => s + p.amountSatang, 0);
    const expensesTotal = expensesState.data.reduce((s, e) => s + e.amountSatang, 0);
    const repairCostTotal = filteredJobs.reduce(
      (s, j) => s + j.partsCostSatang + j.paintCostSatang + j.laborCostSatang + j.subcontractCostSatang + j.reworkCostSatang,
      0,
    );
    const invoicedTotal = invoicesState.data
      .filter((i) => i.paymentStatus !== 'voided')
      .reduce((s, i) => s + i.subtotalSatang, 0);
    const grossProfit = invoicedTotal - repairCostTotal;
    const arTotal = invoicesState.data
      .filter((i) => i.paymentStatus !== 'paid' && i.paymentStatus !== 'voided')
      .reduce((s, i) => s + i.balanceDueSatang, 0);
    const insuranceAr = claimsState.data
      .filter((c) => c.stage !== 'paid' && c.stage !== 'closed')
      .reduce((s, c) => s + c.receivableSatang, 0);

    return [
      { key: 'in_shop', label: 'รถอยู่ภายในอู่', value: formatNumber(activeJobs.length), sub: 'คัน', color: 'text-[#2563EB]', rows: activeJobs, menu: 'workflow' as MenuId },
      { key: 'today_in', label: 'รับเข้าวันนี้', value: formatNumber(todayCheckins.length), sub: 'คัน', color: 'text-[#38BDF8]', rows: todayCheckins, menu: 'checkins' as MenuId },
      { key: 'wait_est', label: 'รอประเมินราคา', value: formatNumber(waitEstimate.length), sub: 'คัน', color: 'text-[#F59E0B]', rows: waitEstimate, menu: 'quotations' as MenuId },
      { key: 'wait_cust', label: 'รอลูกค้าอนุมัติ', value: formatNumber(waitCustomer.length), sub: 'คัน', color: 'text-[#F59E0B]', rows: waitCustomer, menu: 'quotations' as MenuId },
      { key: 'wait_ins', label: 'รอประกันอนุมัติ', value: formatNumber(waitInsurance.length), sub: 'คัน', color: 'text-[#F59E0B]', rows: waitInsurance, menu: 'insurance' as MenuId },
      { key: 'wait_parts', label: 'รออะไหล่', value: formatNumber(waitParts.length), sub: 'คัน', color: 'text-[#EF4444]', rows: waitParts, menu: 'inventory' as MenuId },
      { key: 'repairing', label: 'กำลังซ่อม', value: formatNumber(repairing.length), sub: 'คัน', color: 'text-[#2563EB]', rows: repairing, menu: 'job_orders' as MenuId },
      { key: 'body', label: 'กำลังเคาะตัวถัง', value: formatNumber(bodyWork.length), sub: 'คัน', color: 'text-[#2563EB]', rows: bodyWork, menu: 'body_work' as MenuId },
      { key: 'paint', label: 'กำลังทำสี', value: formatNumber(painting.length), sub: 'คัน', color: 'text-[#38BDF8]', rows: painting, menu: 'paint_work' as MenuId },
      { key: 'qc', label: 'ตรวจสอบ QC', value: formatNumber(qcCheck.length), sub: 'คัน', color: 'text-[#22C55E]', rows: qcCheck, menu: 'qc' as MenuId },
      { key: 'ready', label: 'พร้อมส่งมอบ', value: formatNumber(readyDelivery.length), sub: 'คัน', color: 'text-[#22C55E]', rows: readyDelivery, menu: 'deliveries' as MenuId },
      { key: 'delivered', label: 'ส่งมอบแล้ว', value: formatNumber(delivered.length), sub: 'คัน', color: 'text-[#22C55E]', rows: delivered, menu: 'deliveries' as MenuId },
      { key: 'overdue', label: 'เกินกำหนดส่งมอบ', value: formatNumber(overdue.length), sub: 'คัน', color: 'text-[#EF4444]', rows: overdue, menu: 'workflow' as MenuId },
      { key: 'rework', label: 'งานซ่อมแก้ไข', value: formatNumber(rework.length), sub: 'งาน', color: 'text-[#EF4444]', rows: rework, menu: 'qc' as MenuId },
      { key: 'rev_today', label: 'รายได้วันนี้', value: formatTHB(revenueToday), sub: 'รับชำระแล้ว', color: 'text-[#22C55E]', rows: [], menu: 'accounting' as MenuId },
      { key: 'rev_month', label: 'รายได้ประจำเดือน', value: formatTHB(revenueMonth), sub: 'รับชำระแล้ว', color: 'text-[#22C55E]', rows: [], menu: 'accounting' as MenuId },
      { key: 'expenses', label: 'ค่าใช้จ่าย', value: formatTHB(expensesTotal), sub: 'ต้นทุนดำเนินงาน', color: 'text-[#F59E0B]', rows: [], menu: 'accounting' as MenuId },
      { key: 'job_cost', label: 'ต้นทุนงานซ่อม', value: formatTHB(repairCostTotal), sub: 'ต้นทุนตรงใบงาน', color: 'text-[#0F172A] dark:text-white', rows: [], menu: 'reports' as MenuId },
      { key: 'gross_profit', label: 'กำไรขั้นต้น', value: formatTHB(grossProfit), sub: 'ก่อน VAT', color: grossProfit >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]', rows: [], menu: 'reports' as MenuId },
      { key: 'ar', label: 'ลูกหนี้ค้างชำระ', value: formatTHB(arTotal), sub: 'รอรับเงิน', color: 'text-[#EF4444]', rows: [], menu: 'accounting' as MenuId },
      { key: 'ins_ar', label: 'เคลมประกันค้างรับ', value: formatTHB(insuranceAr), sub: 'รอวางบิล/รับเงิน', color: 'text-[#F59E0B]', rows: [], menu: 'insurance' as MenuId },
    ];
  }, [jobsState.data, filteredJobs, paymentsState.data, expensesState.data, invoicesState.data, claimsState.data, todayStr]);

  // Build real aggregated series for all 10 charts
  const chartData = useMemo(() => {
    const monthlyMap = new Map<string, { month: string; revenue: number; expense: number; profit: number; inCount: number; outCount: number }>();
    for (const p of paymentsState.data) {
      if (!p.verifiedByStaff) continue;
      const m = p.paidAt.slice(0, 7) || todayStr.slice(0, 7);
      const row = monthlyMap.get(m) || { month: m, revenue: 0, expense: 0, profit: 0, inCount: 0, outCount: 0 };
      row.revenue += fromSatang(p.amountSatang);
      monthlyMap.set(m, row);
    }
    for (const e of expensesState.data) {
      const m = e.expenseDate.slice(0, 7) || todayStr.slice(0, 7);
      const row = monthlyMap.get(m) || { month: m, revenue: 0, expense: 0, profit: 0, inCount: 0, outCount: 0 };
      row.expense += fromSatang(e.amountSatang);
      monthlyMap.set(m, row);
    }
    for (const j of jobsState.data) {
      const m = j.startDate.slice(0, 7) || todayStr.slice(0, 7);
      const row = monthlyMap.get(m) || { month: m, revenue: 0, expense: 0, profit: 0, inCount: 0, outCount: 0 };
      row.inCount += 1;
      if (j.workflowStep === 'delivered' || j.workflowStep === 'closed') row.outCount += 1;
      monthlyMap.set(m, row);
    }
    const monthlySeries = Array.from(monthlyMap.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((r) => ({ ...r, profit: Math.round((r.revenue - r.expense) * 100) / 100 }));

    // Status breakdown
    const statusMap = new Map<string, number>();
    for (const j of jobsState.data) {
      const lbl = getWorkflowLabel(j.workflowStep);
      statusMap.set(lbl, (statusMap.get(lbl) || 0) + 1);
    }
    const statusSeries = Array.from(statusMap.entries()).map(([name, value]) => ({ name, value })).slice(0, 8);

    // Repair type breakdown
    const typeLabels: Record<string, string> = { engine: 'เครื่องยนต์', body_paint: 'เคาะ-พ่นสี', maintenance: 'เช็กระยะ', insurance: 'เคลมประกัน' };
    const typeMap = new Map<string, number>();
    for (const j of filteredJobs) {
      const lbl = typeLabels[j.repairType] || j.repairType;
      typeMap.set(lbl, (typeMap.get(lbl) || 0) + 1);
    }
    const typeSeries = Array.from(typeMap.entries()).map(([name, value]) => ({ name, value }));

    // Insurance company breakdown
    const insMap = new Map<string, number>();
    for (const c of claimsState.data) {
      insMap.set(c.insuranceCompanyName, (insMap.get(c.insuranceCompanyName) || 0) + fromSatang(c.estimatedSatang));
    }
    const insuranceSeries = Array.from(insMap.entries()).map(([name, amount]) => ({ name, amount }));

    // Technician efficiency
    const techMap = new Map<string, { name: string; jobs: number; actualHours: number }>();
    for (const emp of employeesState.data) {
      techMap.set(emp.fullName, { name: emp.fullName, jobs: 0, actualHours: 0 });
    }
    for (const j of filteredJobs) {
      if (j.leadTechnicianName) {
        const entry = techMap.get(j.leadTechnicianName) || { name: j.leadTechnicianName, jobs: 0, actualHours: 0 };
        entry.jobs += 1;
        entry.actualHours += j.actualHours || 0;
        techMap.set(j.leadTechnicianName, entry);
      }
    }
    const techSeries = Array.from(techMap.values()).slice(0, 8);

    // Top spare parts issued
    const partsMap = new Map<string, number>();
    for (const m of movementsState.data) {
      if (m.movementType === 'issue') {
        partsMap.set(m.productName, (partsMap.get(m.productName) || 0) + m.quantity);
      }
    }
    const topPartsSeries = Array.from(partsMap.entries())
      .map(([name, qty]) => ({ name, qty }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 8);

    // Average repair cycle time (days) by repair type
    const durationMap = new Map<string, { totalDays: number; count: number }>();
    for (const j of jobsState.data) {
      if (j.startDate && j.dueDate) {
        const days = Math.max(1, Math.round((Date.parse(j.dueDate) - Date.parse(j.startDate)) / 86400000));
        const lbl = typeLabels[j.repairType] || j.repairType;
        const cur = durationMap.get(lbl) || { totalDays: 0, count: 0 };
        cur.totalDays += days;
        cur.count += 1;
        durationMap.set(lbl, cur);
      }
    }
    const avgDurationSeries = Array.from(durationMap.entries()).map(([name, v]) => ({
      name,
      days: Math.round((v.totalDays / v.count) * 10) / 10,
    }));

    return {
      monthlySeries,
      statusSeries,
      typeSeries,
      insuranceSeries,
      techSeries,
      topPartsSeries,
      avgDurationSeries,
    };
  }, [paymentsState.data, expensesState.data, jobsState.data, filteredJobs, claimsState.data, employeesState.data, movementsState.data, todayStr]);

  const handleSeedDemo = async () => {
    if (!userProfile) return;
    setSeeding(true);
    try {
      const res = await seedDemoGarageData({
        userId: userProfile.id,
        orgId: userProfile.organizationId,
        branchId: activeBranchId,
        forceCheck: true,
      });
      if (res.alreadySeeded) {
        await Swal.fire({
          icon: 'info',
          title: 'มีข้อมูลตัวอย่างในระบบแล้ว',
          text: 'ข้อมูลตัวอย่างถูกสร้างไว้แล้ว ระบบพร้อมใช้งานทุกโมดูล',
        });
      } else {
        await Promise.all([
          paymentsState.reload(),
          expensesState.reload(),
          movementsState.reload(),
          employeesState.reload(),
        ]);
        await Swal.fire({
          icon: 'success',
          title: `สร้างข้อมูลตัวอย่างสำเร็จ (${res.createdCount} รายการ)`,
          text: 'สร้างลูกค้า รถยนต์ ใบสั่งซ่อม 7 สถานะ เคลมประกัน สูตรสี อะไหล่ และบัญชีเรียบร้อยแล้ว',
        });
      }
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'สร้างข้อมูลตัวอย่างไม่สำเร็จ',
        text: err instanceof Error ? err.message : '',
      });
    } finally {
      setSeeding(false);
    }
  };

  if (jobsState.loading) return <LoadingState label="กำลังโหลดข้อมูล Dashboard แบบ Real-time..." />;
  if (jobsState.error) return <ErrorState message={jobsState.error} onRetry={() => void jobsState.reload()} />;

  const isPrivileged = userProfile?.role === 'super_admin' || userProfile?.role === 'owner' || userProfile?.role === 'manager';

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          {([
            ['today', 'วันนี้'],
            ['week', 'สัปดาห์นี้'],
            ['month', 'เดือนนี้'],
            ['year', 'ปีนี้'],
            ['custom', 'กำหนดเอง'],
          ] as Array<[PeriodFilter, string]>).map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => setPeriod(k)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                period === k ? 'bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {period === 'custom' && (
            <>
              <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs" />
              <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs" />
            </>
          )}
          <select
            value={activeBranchId}
            onChange={(e) => setActiveBranchId(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
          >
            <option value="all">ทุกสาขา</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <select
            value={repairTypeFilter}
            onChange={(e) => setRepairTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
          >
            <option value="all">ทุกประเภทงาน</option>
            <option value="body_paint">งานเคาะ-พ่นสี</option>
            <option value="engine">งานเครื่องยนต์</option>
            <option value="maintenance">งานบำรุงรักษา</option>
            <option value="insurance">งานเคลมประกัน</option>
          </select>
          <select
            value={insuranceFilter}
            onChange={(e) => setInsuranceFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
          >
            <option value="all">ทั้งหมด (เงินสด + ประกัน)</option>
            <option value="insured">เฉพาะรถเคลมประกัน</option>
          </select>
          <button
            type="button"
            onClick={() => onNavigate('messages')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#22C55E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600"
          >
            <MessageSquare className="h-3.5 w-3.5" /> LINE Flex กลุ่ม (แยกสี)
          </button>
          {isPrivileged && jobsState.data.length === 0 && (
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeedDemo()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Database className="h-3.5 w-3.5" /> {seeding ? 'กำลังสร้างข้อมูลตัวอย่าง...' : 'สร้างข้อมูลตัวอย่าง'}
            </button>
          )}
        </div>
      </div>

      {/* 21 Real-time KPI Grid (Clickable for Drilldown) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
        {kpis.map((kpi) => (
          <button
            key={kpi.key}
            onClick={() => {
              if (kpi.rows.length > 0) {
                setDrilldown({
                  title: kpi.label,
                  items: kpi.rows.map((r) => ({
                    code: r.jobNumber,
                    title: `${r.plateNumber} · ${r.vehicleSummary}`,
                    detail: `${r.customerName} · ${getWorkflowLabel(r.workflowStep)}`,
                    menu: kpi.menu,
                  })),
                });
              } else {
                onNavigate(kpi.menu);
              }
            }}
            className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 text-left hover:border-[#2563EB] transition-colors"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{kpi.label}</div>
            <div className={`mt-1.5 text-lg font-bold tabular-nums truncate ${kpi.color}`}>{kpi.value}</div>
            <div className="mt-0.5 text-[11px] text-slate-400 truncate">{kpi.sub}</div>
          </button>
        ))}
      </div>

      {jobsState.data.length === 0 && invoicesState.data.length === 0 ? (
        <EmptyState
          title="ยังไม่มีข้อมูลการดำเนินงานในฐานข้อมูล"
          description="คุณสามารถกดสร้างข้อมูลตัวอย่างครบวงจร (ลูกค้า รถยนต์ งานซ่อม 7 สถานะ เคลมประกัน อะไหล่ บัญชี) หรือเริ่มรับรถเข้าซ่อมได้ทันที"
          actionLabel={isPrivileged ? (seeding ? 'กำลังสร้างข้อมูลตัวอย่าง...' : 'สร้างข้อมูลตัวอย่างครบวงจร') : 'รับรถเข้าซ่อมรายการแรก'}
          onAction={() => (isPrivileged ? void handleSeedDemo() : onNavigate('checkins'))}
        />
      ) : (
        /* 10 Executive Charts Grid */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* 1. รายได้เทียบค่าใช้จ่าย */}
          <ChartCard title="1. รายได้เทียบค่าใช้จ่าย (บาท)">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={chartData.monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="revenue" name="รายได้" fill="#2563EB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" name="ค่าใช้จ่าย" fill="#F59E0B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 2. รายรับรายเดือน */}
          <ChartCard title="2. รายรับรายเดือน (บาท)">
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={chartData.monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="revenue" name="รายรับ" stroke="#22C55E" fill="#22C55E" fillOpacity={0.18} />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 3. กำไรขั้นต้น */}
          <ChartCard title="3. กำไรขั้นต้นรายเดือน (บาท)">
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={chartData.monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="profit" name="กำไรขั้นต้น" stroke="#2563EB" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 4. สถานะรถภายในอู่ */}
          <ChartCard title="4. สถานะรถภายในอู่">
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie data={chartData.statusSeries} dataKey="value" nameKey="name" outerRadius={82} label>
                  {chartData.statusSeries.map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 5. ประเภทงานซ่อม */}
          <ChartCard title="5. สัดส่วนประเภทงานซ่อม">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={chartData.typeSeries} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="value" name="จำนวนใบงาน" fill="#38BDF8" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 6. จำนวนรถรับเข้าและส่งมอบ */}
          <ChartCard title="6. จำนวนรถรับเข้าเทียบส่งมอบ">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={chartData.monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="inCount" name="รับเข้า" fill="#2563EB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="outCount" name="ส่งมอบ" fill="#22C55E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 7. บริษัทประกันภัย */}
          <ChartCard title="7. ยอดเคลมแยกตามบริษัทประกันภัย (บาท)">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={chartData.insuranceSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="amount" name="ยอดประเมินเคลม" fill="#F59E0B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 8. ประสิทธิภาพช่าง */}
          <ChartCard title="8. ประสิทธิภาพและภาระงานช่าง">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={chartData.techSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="jobs" name="จำนวนงาน" fill="#2563EB" />
                <Bar dataKey="actualHours" name="ชั่วโมงทำงานจริง" fill="#38BDF8" />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 9. อะไหล่ที่เบิกใช้มากที่สุด */}
          <ChartCard title="9. อะไหล่และวัสดุที่เบิกใช้มากที่สุด">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={chartData.topPartsSeries} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="qty" name="จำนวนเบิก" fill="#6366F1" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 10. ระยะเวลาเฉลี่ยในการซ่อมรถ */}
          <ChartCard title="10. ระยะเวลาเฉลี่ยในการซ่อมรถ (วัน)">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={chartData.avgDurationSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="days" name="วันเฉลี่ย" fill="#14B8A6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      )}

      {/* Drilldown Modal */}
      {drilldown && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">{drilldown.title} ({drilldown.items.length} รายการ)</h3>
              <button onClick={() => setDrilldown(null)} className="p-1.5 text-slate-400 hover:text-slate-600">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {drilldown.items.map((item) => (
                <button
                  key={item.code}
                  onClick={() => {
                    onNavigate(item.menu);
                    setDrilldown(null);
                  }}
                  className="w-full py-2.5 px-2 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-lg"
                >
                  <div>
                    <div className="text-xs font-mono text-[#2563EB]">{item.code}</div>
                    <div className="text-sm font-medium">{item.title}</div>
                    <div className="text-xs text-slate-500">{item.detail}</div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-400" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const ChartCard: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
    <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white mb-4">{title}</h3>
    {children}
  </div>
);
