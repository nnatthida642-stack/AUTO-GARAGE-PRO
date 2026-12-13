import React, { useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import {
  UserCog, Cog, BarChart3, Plus, FileSpreadsheet, Download, Printer, Wrench, AlertTriangle, CheckCircle2, Edit3, Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useFirestoreCollection } from '../hooks/useFirestoreCollection';
import { DEFAULT_ORG_ID, REPORT_CATALOG, ROLE_LABELS } from '../lib/constants';
import {
  calcJobProfitability,
  exportRowsToCSV,
  exportRowsToExcel,
  formatTHB,
  formatThaiDate,
  fromSatang,
  getWorkflowLabel,
  normalizeThaiSearch,
  toSatang,
  todayBangkokISO,
} from '../lib/formatters';
import {
  createAuditDoc,
  generateDocumentNumber,
  makeDocId,
  softDeleteAuditDoc,
  updateAuditDoc,
} from '../services/firestoreService';
import type {
  Employee,
  ExpenseRecord,
  InsuranceClaim,
  Invoice,
  JobOrder,
  JobTask,
  PaintUsage,
  Product,
  PurchaseOrder,
  QCInspection,
  RoleKey,
  StockMovement,
  ToolEquipment,
  VehicleCheckin,
  VehicleDelivery,
  Warranty,
} from '../types/garage';
import { EmptyState, ErrorState, LoadingState } from '../components/common/StateViews';

type HrEquipReportMode = 'employees' | 'equipment' | 'reports';

export const HrEquipmentReportsModule: React.FC<{ mode: HrEquipReportMode }> = ({ mode }) => {
  const { userProfile, activeBranchId, branches, settings, can } = useAuth();
  const orgId = userProfile?.organizationId || DEFAULT_ORG_ID;
  const branchId = !activeBranchId || activeBranchId === 'all' ? 'branch_hq' : activeBranchId;
  const calendar = settings?.dateCalendar || 'BE';
  const canSeeCompensation =
    userProfile?.role === 'super_admin' ||
    userProfile?.role === 'owner' ||
    userProfile?.role === 'manager' ||
    userProfile?.role === 'accounting';

  const employeesState = useFirestoreCollection<Employee>('employees', { realtime: true });
  const toolsState = useFirestoreCollection<ToolEquipment>('tools_equipment', { realtime: true });
  const jobsState = useFirestoreCollection<JobOrder>('job_orders');
  const tasksState = useFirestoreCollection<JobTask>('job_tasks');
  const checkinsState = useFirestoreCollection<VehicleCheckin>('vehicle_checkins');
  const deliveriesState = useFirestoreCollection<VehicleDelivery>('vehicle_deliveries');
  const invoicesState = useFirestoreCollection<Invoice>('invoices');
  const expensesState = useFirestoreCollection<ExpenseRecord>('expenses');
  const claimsState = useFirestoreCollection<InsuranceClaim>('insurance_claims');
  const productsState = useFirestoreCollection<Product>('products');
  const movementsState = useFirestoreCollection<StockMovement>('stock_movements');
  const poState = useFirestoreCollection<PurchaseOrder>('purchase_orders');
  const qcState = useFirestoreCollection<QCInspection>('qc_inspections');
  const warrantiesState = useFirestoreCollection<Warranty>('warranties');
  const paintUsageState = useFirestoreCollection<PaintUsage>('paint_usage');

  // Employee modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmpId, setEditingEmpId] = useState<string | null>(null);
  const [savingEmp, setSavingEmp] = useState(false);
  const [empForm, setEmpForm] = useState({
    fullName: '',
    department: 'แผนกเคาะตัวถังและพ่นสี',
    position: 'ช่างชำนาญการ',
    specialty: 'เคาะ/ทำสี/ประกอบ',
    role: 'body_tech' as RoleKey,
    phone: '',
    hourlyRateBaht: 250,
    commissionPercent: 5,
    workStatus: 'available' as Employee['workStatus'],
  });

  // Equipment modal
  const [toolModalOpen, setToolModalOpen] = useState(false);
  const [editingToolId, setEditingToolId] = useState<string | null>(null);
  const [savingTool, setSavingTool] = useState(false);
  const [toolForm, setToolForm] = useState({
    name: '',
    category: 'lift' as ToolEquipment['category'],
    nextPmDate: todayBangkokISO(),
  });

  // Report Center state
  const [selectedReportId, setSelectedReportId] = useState<string>('r01');
  const [reportCategoryFilter, setReportCategoryFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState<string>(todayBangkokISO());

  const openNewEmployee = () => {
    setEditingEmpId(null);
    setEmpForm({
      fullName: '',
      department: 'แผนกเคาะตัวถังและพ่นสี',
      position: 'ช่างชำนาญการ',
      specialty: 'เคาะ/ทำสี/ประกอบ',
      role: 'body_tech',
      phone: '',
      hourlyRateBaht: 250,
      commissionPercent: 5,
      workStatus: 'available',
    });
    setEmpModalOpen(true);
  };

  const openEditEmployee = (emp: Employee) => {
    setEditingEmpId(emp.id);
    setEmpForm({
      fullName: emp.fullName,
      department: emp.department,
      position: emp.position,
      specialty: emp.specialty || 'ทั่วไป',
      role: emp.role,
      phone: emp.phone || '',
      hourlyRateBaht: fromSatang(emp.hourlyRateSatang || 0),
      commissionPercent: Number(emp.commissionPercent || 0),
      workStatus: emp.workStatus || 'available',
    });
    setEmpModalOpen(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingEmp) return;
    const fullName = empForm.fullName.trim();
    const department = empForm.department.trim();
    const position = empForm.position.trim();
    if (!fullName || !department || !position) {
      await Swal.fire({ icon: 'warning', title: 'กรุณากรอกข้อมูลพนักงานให้ครบถ้วน' });
      return;
    }

    setSavingEmp(true);
    try {
      const hourlyNum = Number(empForm.hourlyRateBaht || 0);
      const safeHourly = Number.isFinite(hourlyNum) && hourlyNum >= 0 ? hourlyNum : 0;
      const commNum = Number(empForm.commissionPercent || 0);
      const safeComm = Number.isFinite(commNum) ? Math.min(100, Math.max(0, commNum)) : 0;

      if (editingEmpId) {
        await updateAuditDoc('employees', editingEmpId, userProfile.id, {
          fullName,
          department,
          position,
          specialty: empForm.specialty.trim() || 'ทั่วไป',
          role: empForm.role,
          phone: empForm.phone.trim(),
          hourlyRateSatang: toSatang(safeHourly),
          commissionPercent: safeComm,
          workStatus: empForm.workStatus,
          searchNormalized: normalizeThaiSearch(fullName, department, empForm.phone),
        });
        setEmpModalOpen(false);
        setEditingEmpId(null);
        await Swal.fire({
          icon: 'success',
          title: 'แก้ไขข้อมูลพนักงานสำเร็จ',
          timer: 1400,
          showConfirmButton: false,
        });
      } else {
        const empId = makeDocId('emp');
        const employeeCode = await generateDocumentNumber(orgId, branchId, userProfile.id, 'EMP');
        await createAuditDoc(
          'employees',
          empId,
          orgId,
          branchId,
          userProfile.id,
          {
            employeeCode,
            fullName,
            department,
            position,
            specialty: empForm.specialty.trim() || 'ทั่วไป',
            role: empForm.role,
            phone: empForm.phone.trim(),
            hourlyRateSatang: toSatang(safeHourly),
            commissionPercent: safeComm,
            workStatus: empForm.workStatus,
            searchNormalized: normalizeThaiSearch(employeeCode, fullName, department, empForm.phone),
          },
          'active',
        );
        setEmpModalOpen(false);
        await Swal.fire({
          icon: 'success',
          title: 'เพิ่มข้อมูลพนักงานสำเร็จ',
          text: `รหัสพนักงาน ${employeeCode}`,
          timer: 1400,
          showConfirmButton: false,
        });
      }
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'บันทึกพนักงานไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการบันทึกข้อมูล',
      });
    } finally {
      setSavingEmp(false);
    }
  };

  const handleDeleteEmployee = async (emp: Employee) => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบพนักงาน ${emp.fullName}?`,
      text: `รหัส ${emp.employeeCode} ข้อมูลจะถูกย้ายออกจากรายการใช้งาน (เก็บประวัติในระบบตรวจสอบ)`,
      showCancelButton: true,
      confirmButtonText: 'ลบพนักงาน',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#EF4444',
    });
    if (!confirm.isConfirmed) return;
    try {
      await softDeleteAuditDoc('employees', emp.id, orgId, branchId, userProfile.id);
      await Swal.fire({ icon: 'success', title: 'ลบข้อมูลพนักงานแล้ว', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ลบพนักงานไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  const openNewTool = () => {
    setEditingToolId(null);
    setToolForm({ name: '', category: 'lift', nextPmDate: todayBangkokISO() });
    setToolModalOpen(true);
  };

  const openEditTool = (tool: ToolEquipment) => {
    setEditingToolId(tool.id);
    setToolForm({
      name: tool.name,
      category: tool.category,
      nextPmDate: tool.nextPmDate || todayBangkokISO(),
    });
    setToolModalOpen(true);
  };

  const handleSaveTool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingTool) return;
    const toolName = toolForm.name.trim();
    if (!toolName) {
      await Swal.fire({ icon: 'warning', title: 'กรุณากรอกชื่อเครื่องมือ / เครื่องจักร' });
      return;
    }

    setSavingTool(true);
    try {
      if (editingToolId) {
        await updateAuditDoc('tools_equipment', editingToolId, userProfile.id, {
          name: toolName,
          category: toolForm.category,
          nextPmDate: toolForm.nextPmDate,
        });
        setToolModalOpen(false);
        setEditingToolId(null);
        await Swal.fire({ icon: 'success', title: 'แก้ไขข้อมูลเครื่องมือสำเร็จ', timer: 1400, showConfirmButton: false });
      } else {
        const toolId = makeDocId('eqp');
        const assetCode = await generateDocumentNumber(orgId, branchId, userProfile.id, 'EQP');
        await createAuditDoc(
          'tools_equipment',
          toolId,
          orgId,
          branchId,
          userProfile.id,
          {
            assetCode,
            name: toolName,
            category: toolForm.category,
            machineStatus: 'operational',
            nextPmDate: toolForm.nextPmDate,
          },
          'active',
        );
        setToolModalOpen(false);
        await Swal.fire({ icon: 'success', title: 'เพิ่มเครื่องมือ/อุปกรณ์สำเร็จ', timer: 1400, showConfirmButton: false });
      }
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'บันทึกเครื่องมือไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการบันทึกข้อมูล',
      });
    } finally {
      setSavingTool(false);
    }
  };

  const handleDeleteTool = async (tool: ToolEquipment) => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบ ${tool.name}?`,
      text: `รหัส ${tool.assetCode}`,
      showCancelButton: true,
      confirmButtonText: 'ลบเครื่องมือ',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#EF4444',
    });
    if (!confirm.isConfirmed) return;
    try {
      await softDeleteAuditDoc('tools_equipment', tool.id, orgId, branchId, userProfile.id);
      await Swal.fire({ icon: 'success', title: 'ลบเครื่องมือเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ลบเครื่องมือไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  const handleToggleBorrow = async (tool: ToolEquipment) => {
    if (!userProfile) return;
    try {
      const isBorrowed = tool.machineStatus === 'in_use';
      await updateAuditDoc('tools_equipment', tool.id, userProfile.id, {
        machineStatus: isBorrowed ? 'operational' : 'in_use',
        borrowedBy: isBorrowed ? '' : userProfile.displayName,
      });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'อัปเดตสถานะเครื่องมือไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  const handleRecordPm = async (tool: ToolEquipment) => {
    if (!userProfile) return;
    try {
      const nextDate = new Date();
      nextDate.setMonth(nextDate.getMonth() + 3);
      const nextPmDate = nextDate.toISOString().slice(0, 10);
      await createAuditDoc(
        'maintenance_records',
        makeDocId('pm'),
        orgId,
        branchId,
        userProfile.id,
        {
          toolId: tool.id,
          assetCode: tool.assetCode,
          toolName: tool.name,
          maintenanceDate: todayBangkokISO(),
          performedBy: userProfile.displayName,
          notes: 'บำรุงรักษาตามรอบ (PM)',
        },
        'completed',
      );
      await updateAuditDoc('tools_equipment', tool.id, userProfile.id, {
        machineStatus: 'operational',
        lastMaintenanceDate: todayBangkokISO(),
        nextPmDate,
      });
      await Swal.fire({ icon: 'success', title: 'บันทึกการบำรุงรักษา (PM) สำเร็จ', timer: 1400, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'บันทึก PM ไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  // Compute live rows for all 25 reports
  const reportOutput = useMemo(() => {
    const inDateRange = (dateStr?: string) => {
      if (!dateStr) return true;
      const d = dateStr.slice(0, 10);
      return (!startDate || d >= startDate) && (!endDate || d <= endDate);
    };

    const today = todayBangkokISO();
    const activeJobs = jobsState.data.filter((j) => j.status !== 'closed');

    switch (selectedReportId) {
      case 'r01':
        return {
          columns: ['เลขที่รับรถ', 'วันที่รับรถ', 'ทะเบียน', 'ลูกค้า', 'ประเภทซ่อม', 'เลขไมล์'],
          rows: checkinsState.data.filter((c) => inDateRange(c.checkinAt)).map((c) => ({
            เลขที่รับรถ: c.checkinNumber,
            วันที่รับรถ: formatThaiDate(c.checkinAt, calendar),
            ทะเบียน: c.plateNumber,
            ลูกค้า: c.customerName,
            ประเภทซ่อม: c.repairCategory,
            เลขไมล์: c.mileage,
          })),
        };
      case 'r02':
        return {
          columns: ['ใบงาน', 'ทะเบียน', 'ลูกค้า', 'ขั้นตอนปัจจุบัน', 'ความคืบหน้า %', 'กำหนดเสร็จ'],
          rows: activeJobs.map((j) => ({
            ใบงาน: j.jobNumber,
            ทะเบียน: j.plateNumber,
            ลูกค้า: j.customerName,
            ขั้นตอนปัจจุบัน: getWorkflowLabel(j.workflowStep),
            'ความคืบหน้า %': j.progressPercent,
            กำหนดเสร็จ: formatThaiDate(j.dueDate, calendar),
          })),
        };
      case 'r03':
        return {
          columns: ['เลขที่ส่งมอบ', 'ใบงาน', 'ทะเบียน', 'ผู้รับรถ', 'วันที่ส่งมอบ', 'คะแนนพึงพอใจ'],
          rows: deliveriesState.data.filter((d) => inDateRange(d.deliveryAt)).map((d) => ({
            เลขที่ส่งมอบ: d.deliveryNumber,
            ใบงาน: d.jobNumber,
            ทะเบียน: d.plateNumber,
            ผู้รับรถ: d.receivedByName,
            วันที่ส่งมอบ: formatThaiDate(d.deliveryAt, calendar),
            คะแนนพึงพอใจ: d.satisfactionScore,
          })),
        };
      case 'r04':
        return {
          columns: ['ใบงาน', 'ทะเบียน', 'ลูกค้า', 'ขั้นตอน', 'ความเร่งด่วน'],
          rows: activeJobs.filter((j) => j.workflowStep !== 'delivered').map((j) => ({
            ใบงาน: j.jobNumber,
            ทะเบียน: j.plateNumber,
            ลูกค้า: j.customerName,
            ขั้นตอน: getWorkflowLabel(j.workflowStep),
            ความเร่งด่วน: j.urgency,
          })),
        };
      case 'r05':
        return {
          columns: ['ใบงาน', 'ทะเบียน', 'ลูกค้า', 'กำหนดส่งมอบ', 'สถานะล่าสุด'],
          rows: activeJobs.filter((j) => j.dueDate < today).map((j) => ({
            ใบงาน: j.jobNumber,
            ทะเบียน: j.plateNumber,
            ลูกค้า: j.customerName,
            กำหนดส่งมอบ: formatThaiDate(j.dueDate, calendar),
            สถานะล่าสุด: getWorkflowLabel(j.workflowStep),
          })),
        };
      case 'r06': {
        const grouped = new Map<string, { count: number; revSatang: number }>();
        for (const j of jobsState.data) {
          const cur = grouped.get(j.repairType) || { count: 0, revSatang: 0 };
          cur.count += 1;
          cur.revSatang += j.actualRevenueSatang || j.estimatedRevenueSatang || 0;
          grouped.set(j.repairType, cur);
        }
        return {
          columns: ['ประเภทงานซ่อม', 'จำนวนใบงาน', 'มูลค่ารวม (บาท)'],
          rows: Array.from(grouped.entries()).map(([k, v]) => ({
            ประเภทงานซ่อม: k,
            จำนวนใบงาน: v.count,
            'มูลค่ารวม (บาท)': fromSatang(v.revSatang),
          })),
        };
      }
      case 'r07':
        return {
          columns: ['ใบงาน', 'ทะเบียน', 'รหัสสี', 'ชื่อสี', 'ชิ้นส่วน', 'ต้นทุนสี (บาท)', 'ผลตรวจเฉดสี'],
          rows: paintUsageState.data.map((p) => ({
            ใบงาน: p.jobNumber,
            ทะเบียน: p.plateNumber,
            รหัสสี: p.paintCode,
            ชื่อสี: p.colorName,
            ชิ้นส่วน: p.panelsPainted,
            'ต้นทุนสี (บาท)': fromSatang(p.materialCostSatang),
            ผลตรวจเฉดสี: p.shadeCheckResult,
          })),
        };
      case 'r08':
        return {
          columns: ['เลขที่เอกสาร', 'ลูกค้า', 'ทะเบียน', 'ก่อนภาษี (บาท)', 'VAT (บาท)', 'ยอดสุทธิ (บาท)', 'สถานะชำระ'],
          rows: invoicesState.data.filter((i) => i.paymentStatus !== 'voided' && inDateRange(i.dueDate)).map((i) => ({
            เลขที่เอกสาร: i.invoiceNumber,
            ลูกค้า: i.customerName,
            ทะเบียน: i.plateNumber || '-',
            'ก่อนภาษี (บาท)': fromSatang(i.subtotalSatang),
            'VAT (บาท)': fromSatang(i.vatSatang),
            'ยอดสุทธิ (บาท)': fromSatang(i.grandTotalSatang),
            สถานะชำระ: i.paymentStatus,
          })),
        };
      case 'r09':
        return {
          columns: ['เลขที่ใบสำคัญจ่าย', 'วันที่', 'หมวดหมู่', 'ผู้รับเงิน', 'จำนวนเงิน (บาท)'],
          rows: expensesState.data.filter((ex) => inDateRange(ex.expenseDate)).map((ex) => ({
            เลขที่ใบสำคัญจ่าย: ex.voucherNumber,
            วันที่: formatThaiDate(ex.expenseDate, calendar),
            หมวดหมู่: ex.category,
            ผู้รับเงิน: ex.payee,
            'จำนวนเงิน (บาท)': fromSatang(ex.amountSatang),
          })),
        };
      case 'r10':
      case 'r11':
        return {
          columns: ['ใบงาน', 'ทะเบียน', 'รายได้ (บาท)', 'ต้นทุนอะไหล่+สี+ค่าแรง (บาท)', 'กำไรขั้นต้น (บาท)', 'Margin %'],
          rows: jobsState.data.map((j) => {
            const rev = j.actualRevenueSatang || j.estimatedRevenueSatang;
            const p = calcJobProfitability({
              revenueBeforeVatSatang: rev,
              partsCostSatang: j.partsCostSatang || 0,
              paintCostSatang: j.paintCostSatang || 0,
              laborCostSatang: j.laborCostSatang || 0,
              subcontractCostSatang: j.subcontractCostSatang || 0,
              reworkCostSatang: j.reworkCostSatang || 0,
            });
            return {
              ใบงาน: j.jobNumber,
              ทะเบียน: j.plateNumber,
              'รายได้ (บาท)': fromSatang(rev),
              'ต้นทุนอะไหล่+สี+ค่าแรง (บาท)': fromSatang(p.directCostSatang),
              'กำไรขั้นต้น (บาท)': fromSatang(p.grossProfitSatang),
              'Margin %': p.grossMarginPercent,
            };
          }),
        };
      case 'r12':
        return {
          columns: ['เลขที่ใบแจ้งหนี้', 'ลูกค้า', 'ทะเบียน', 'ยอดสุทธิ (บาท)', 'ค้างชำระ (บาท)', 'วันครบกำหนด'],
          rows: invoicesState.data.filter((i) => i.balanceDueSatang > 0 && i.paymentStatus !== 'voided').map((i) => ({
            เลขที่ใบแจ้งหนี้: i.invoiceNumber,
            ลูกค้า: i.customerName,
            ทะเบียน: i.plateNumber || '-',
            'ยอดสุทธิ (บาท)': fromSatang(i.grandTotalSatang),
            'ค้างชำระ (บาท)': fromSatang(i.balanceDueSatang),
            วันครบกำหนด: formatThaiDate(i.dueDate, calendar),
          })),
        };
      case 'r13':
        return {
          columns: ['เลขที่ PO', 'ผู้จำหน่าย', 'ยอดสั่งซื้อ (บาท)', 'กำหนดรับของ', 'สถานะ'],
          rows: poState.data.filter((po) => po.poStatus !== 'received' && po.poStatus !== 'cancelled').map((po) => ({
            'เลขที่ PO': po.poNumber,
            ผู้จำหน่าย: po.supplierName,
            'ยอดสั่งซื้อ (บาท)': fromSatang(po.totalAmountSatang),
            กำหนดรับของ: formatThaiDate(po.expectedDate, calendar),
            สถานะ: po.poStatus,
          })),
        };
      case 'r14':
        return {
          columns: ['เลขที่เคลม', 'บริษัทประกัน', 'ทะเบียน', 'ประเมิน (บาท)', 'อนุมัติ (บาท)', 'สถานะ'],
          rows: claimsState.data.map((c) => ({
            เลขที่เคลม: c.claimNumber,
            บริษัทประกัน: c.insuranceCompanyName,
            ทะเบียน: c.plateNumber,
            'ประเมิน (บาท)': fromSatang(c.estimatedSatang),
            'อนุมัติ (บาท)': fromSatang(c.approvedSatang),
            สถานะ: c.stage,
          })),
        };
      case 'r15':
        return {
          columns: ['เลขที่เคลม', 'บริษัทประกัน', 'ทะเบียน', 'อนุมัติ (บาท)', 'รับแล้ว (บาท)', 'ค้างรับ (บาท)'],
          rows: claimsState.data.filter((c) => (c.approvedSatang - c.paidSatang) > 0).map((c) => ({
            เลขที่เคลม: c.claimNumber,
            บริษัทประกัน: c.insuranceCompanyName,
            ทะเบียน: c.plateNumber,
            'อนุมัติ (บาท)': fromSatang(c.approvedSatang),
            'รับแล้ว (บาท)': fromSatang(c.paidSatang),
            'ค้างรับ (บาท)': fromSatang(Math.max(0, c.approvedSatang - c.paidSatang)),
          })),
        };
      case 'r16':
        return {
          columns: ['รหัสสินค้า', 'ชื่อสินค้า', 'ตำแหน่ง', 'คงเหลือ', 'หน่วย', 'ต้นทุนเฉลี่ย (บาท)', 'มูลค่าคงเหลือ (บาท)'],
          rows: productsState.data.map((p) => ({
            รหัสสินค้า: p.itemCode,
            ชื่อสินค้า: p.name,
            ตำแหน่ง: p.binLocation,
            คงเหลือ: p.quantityOnHand,
            หน่วย: p.unit,
            'ต้นทุนเฉลี่ย (บาท)': fromSatang(p.costSatang),
            'มูลค่าคงเหลือ (บาท)': fromSatang(p.quantityOnHand * p.costSatang),
          })),
        };
      case 'r17':
        return {
          columns: ['รหัสสินค้า', 'ชื่อสินค้า', 'จำนวนเบิก', 'ต้นทุนรวม (บาท)', 'อ้างอิงใบงาน'],
          rows: movementsState.data.filter((m) => m.movementType === 'issue').map((m) => ({
            รหัสสินค้า: m.itemCode,
            ชื่อสินค้า: m.productName,
            จำนวนเบิก: m.quantity,
            'ต้นทุนรวม (บาท)': fromSatang(m.totalCostSatang),
            อ้างอิงใบงาน: m.jobNumber || '-',
          })),
        };
      case 'r18':
        return {
          columns: ['รหัสสินค้า', 'ชื่อสินค้า', 'คงเหลือ', 'จุดสั่งซื้อซ้ำ (ROP)', 'หน่วย'],
          rows: productsState.data.filter((p) => p.quantityOnHand <= p.reorderPoint).map((p) => ({
            รหัสสินค้า: p.itemCode,
            ชื่อสินค้า: p.name,
            คงเหลือ: p.quantityOnHand,
            'จุดสั่งซื้อซ้ำ (ROP)': p.reorderPoint,
            หน่วย: p.unit,
          })),
        };
      case 'r19':
        return {
          columns: ['เลขที่ PO', 'ผู้จำหน่าย', 'จำนวนรายการ', 'มูลค่า (บาท)', 'สถานะ'],
          rows: poState.data.map((po) => ({
            'เลขที่ PO': po.poNumber,
            ผู้จำหน่าย: po.supplierName,
            จำนวนรายการ: po.items.length,
            'มูลค่า (บาท)': fromSatang(po.totalAmountSatang),
            สถานะ: po.poStatus,
          })),
        };
      case 'r20': {
        const byTech = new Map<string, { tasks: number; completed: number; minutes: number }>();
        for (const t of tasksState.data) {
          const cur = byTech.get(t.assigneeName) || { tasks: 0, completed: 0, minutes: 0 };
          cur.tasks += 1;
          if (t.taskState === 'completed') cur.completed += 1;
          cur.minutes += t.actualMinutes || 0;
          byTech.set(t.assigneeName, cur);
        }
        return {
          columns: ['ชื่อช่าง', 'งานทั้งหมด', 'เสร็จแล้ว', 'เวลาทำงานจริง (ชม.)'],
          rows: Array.from(byTech.entries()).map(([name, s]) => ({
            ชื่อช่าง: name,
            งานทั้งหมด: s.tasks,
            เสร็จแล้ว: s.completed,
            'เวลาทำงานจริง (ชม.)': Math.round((s.minutes / 60) * 10) / 10,
          })),
        };
      }
      case 'r21':
        return {
          columns: ['ใบงาน', 'ช่องซ่อม', 'ชั่วโมงมาตรฐาน', 'ชั่วโมงจริง'],
          rows: jobsState.data.map((j) => ({
            ใบงาน: j.jobNumber,
            ช่องซ่อม: j.bayName || 'ช่องซ่อมมาตรฐาน',
            ชั่วโมงมาตรฐาน: j.standardHours,
            ชั่วโมงจริง: j.actualHours,
          })),
        };
      case 'r22':
        return {
          columns: ['ใบงาน', 'ทะเบียน', 'ประเภทตรวจ', 'ผู้ตรวจ', 'ผลตรวจ QC'],
          rows: qcState.data.map((q) => ({
            ใบงาน: q.jobNumber,
            ทะเบียน: q.plateNumber,
            ประเภทตรวจ: q.inspectionType,
            ผู้ตรวจ: q.inspectorName,
            'ผลตรวจ QC': q.overallPassed ? 'ผ่าน' : 'ไม่ผ่าน (แก้ไข)',
          })),
        };
      case 'r23':
        return {
          columns: ['เลขที่ใบรับประกัน', 'ทะเบียน', 'ลูกค้า', 'หมวดงาน', 'วันหมดอายุ', 'จำนวนครั้งเคลม'],
          rows: warrantiesState.data.map((w) => ({
            เลขที่ใบรับประกัน: w.warrantyNumber,
            ทะเบียน: w.plateNumber,
            ลูกค้า: w.customerName,
            หมวดงาน: w.workCategory,
            วันหมดอายุ: formatThaiDate(w.expiryDate, calendar),
            จำนวนครั้งเคลม: w.claimCount,
          })),
        };
      case 'r24':
        return {
          columns: ['ใบงาน', 'ทะเบียน', 'ลูกค้า', 'คะแนน (1-5)', 'ข้อเสนอแนะ'],
          rows: deliveriesState.data.map((d) => ({
            ใบงาน: d.jobNumber,
            ทะเบียน: d.plateNumber,
            ลูกค้า: d.customerName,
            'คะแนน (1-5)': d.satisfactionScore,
            ข้อเสนอแนะ: d.feedbackComment || '-',
          })),
        };
      case 'r25':
      default: {
        return {
          columns: ['สาขา', 'จำนวนใบงาน', 'รายได้ประมาณการ/จริง (บาท)', 'จำนวนส่งมอบ'],
          rows: branches.map((b) => {
            const bJobs = jobsState.data.filter((j) => j.branchId === b.id);
            const rev = bJobs.reduce((s, j) => s + (j.actualRevenueSatang || j.estimatedRevenueSatang || 0), 0);
            const delCount = deliveriesState.data.filter((d) => d.branchId === b.id).length;
            return {
              สาขา: b.name,
              จำนวนใบงาน: bJobs.length,
              'รายได้ประมาณการ/จริง (บาท)': fromSatang(rev),
              จำนวนส่งมอบ: delCount,
            };
          }),
        };
      }
    }
  }, [
    selectedReportId,
    startDate,
    endDate,
    calendar,
    checkinsState.data,
    jobsState.data,
    deliveriesState.data,
    paintUsageState.data,
    invoicesState.data,
    expensesState.data,
    poState.data,
    claimsState.data,
    productsState.data,
    movementsState.data,
    tasksState.data,
    qcState.data,
    warrantiesState.data,
    branches,
  ]);

  if (employeesState.loading || toolsState.loading) {
    return <LoadingState />;
  }
  if (employeesState.error || toolsState.error) {
    return <ErrorState message={employeesState.error || toolsState.error || 'เกิดข้อผิดพลาด'} />;
  }

  // ---------------- EMPLOYEES VIEW ----------------
  if (mode === 'employees') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">พนักงานและช่างซ่อม</h2>
            <p className="text-xs text-slate-500">จัดการทีมช่าง แผนก ความเชี่ยวชาญ อัตราค่าแรง และภาระงานปัจจุบัน</p>
          </div>
          {can('employees', 'create') && (
            <button
              onClick={openNewEmployee}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" /> เพิ่มพนักงานใหม่
            </button>
          )}
        </div>

        {employeesState.data.length === 0 ? (
          <EmptyState
            title="ยังไม่มีข้อมูลพนักงาน / ช่างซ่อม"
            description="เพิ่มรายชื่อช่างเคาะ ช่างทำสี ช่างเครื่องยนต์ และเจ้าหน้าที่รับรถ เพื่อมอบหมายงานและคำนวณค่าแรง"
            actionLabel={can('employees', 'create') ? 'เพิ่มพนักงานใหม่' : undefined}
            onAction={openNewEmployee}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {employeesState.data.map((emp) => {
              const activeTasks = tasksState.data.filter(
                (t) => t.assigneeId === emp.id && t.taskState !== 'completed',
              ).length;
              return (
                <div key={emp.id} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-semibold text-[#2563EB]">{emp.employeeCode}</div>
                      <h3 className="text-sm font-bold mt-0.5">{emp.fullName}</h3>
                    </div>
                    <span className={emp.workStatus === 'available' ? 'text-[#22C55E] font-semibold' : 'text-[#F59E0B] font-semibold'}>
                      {emp.workStatus === 'available' ? 'พร้อมรับงาน' : emp.workStatus === 'busy' ? 'กำลังทำงาน' : 'พัก/นอกเวลา'}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 space-y-1">
                    <div>{emp.department} · {emp.position}</div>
                    <div>บทบาท: {ROLE_LABELS[emp.role].split(' ')[0]} · โทร: {emp.phone || '-'}</div>
                    <div>งานค้างที่ถืออยู่: <strong className="tabular-nums">{activeTasks}</strong> งาน</div>
                    {canSeeCompensation && (
                      <div className="pt-1 text-slate-500 tabular-nums">
                        ค่าแรง {formatTHB(emp.hourlyRateSatang)}/ชม. · ค่าคอม {emp.commissionPercent}%
                      </div>
                    )}
                  </div>
                  {(can('employees', 'edit') || can('employees', 'delete')) && (
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {can('employees', 'edit') && (
                        <button
                          type="button"
                          onClick={() => openEditEmployee(emp)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:border-[#2563EB] hover:text-[#2563EB]"
                        >
                          <Edit3 className="h-3.5 w-3.5" /> แก้ไข
                        </button>
                      )}
                      {can('employees', 'delete') && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteEmployee(emp)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 px-2.5 py-1.5 font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> ลบ
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {empModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <form onSubmit={handleSaveEmployee} className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold flex items-center gap-2">
                  <UserCog className="h-4 w-4 text-[#2563EB]" />
                  {editingEmpId ? 'แก้ไขข้อมูลพนักงาน' : 'เพิ่มพนักงานใหม่'}
                </h3>
                <button type="button" onClick={() => setEmpModalOpen(false)} className="text-slate-500">ปิด</button>
              </div>
              <div>
                <label className="block font-medium mb-1">ชื่อ-นามสกุล *</label>
                <input required value={empForm.fullName} onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">แผนก</label>
                  <input required value={empForm.department} onChange={(e) => setEmpForm({ ...empForm, department: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">ตำแหน่ง</label>
                  <input required value={empForm.position} onChange={(e) => setEmpForm({ ...empForm, position: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">บทบาทในระบบ</label>
                  <select value={empForm.role} onChange={(e) => setEmpForm({ ...empForm, role: e.target.value as RoleKey })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    {Object.entries(ROLE_LABELS).filter(([k]) => k !== 'customer').map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">โทรศัพท์</label>
                  <input value={empForm.phone} onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">อัตราค่าแรง (บาท/ชม.)</label>
                  <input type="number" min={0} step="any" value={empForm.hourlyRateBaht} onChange={(e) => setEmpForm({ ...empForm, hourlyRateBaht: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
                </div>
                <div>
                  <label className="block font-medium mb-1">ค่าคอมมิชชั่น (%)</label>
                  <input type="number" min={0} max={100} step="any" value={empForm.commissionPercent} onChange={(e) => setEmpForm({ ...empForm, commissionPercent: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
                </div>
                {editingEmpId && (
                  <div className="col-span-2">
                    <label className="block font-medium mb-1">สถานะการทำงาน</label>
                    <select
                      value={empForm.workStatus}
                      onChange={(e) => setEmpForm({ ...empForm, workStatus: e.target.value as Employee['workStatus'] })}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    >
                      <option value="available">พร้อมรับงาน</option>
                      <option value="busy">กำลังทำงาน</option>
                      <option value="off">พัก / นอกเวลา</option>
                    </select>
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEmpModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
                <button type="submit" disabled={savingEmp} className="rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                  {savingEmp ? 'กำลังบันทึก...' : editingEmpId ? 'บันทึกการแก้ไข' : 'บันทึกพนักงาน'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ---------------- EQUIPMENT VIEW ----------------
  if (mode === 'equipment') {
    const today = todayBangkokISO();
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">เครื่องมือและอุปกรณ์อู่</h2>
            <p className="text-xs text-slate-500">ทะเบียนฮ้อยท์ แท่นดึงตัวถัง ตู้เชื่อม ห้องพ่น-อบสี การเบิกยืม และแจ้งเตือนรอบบำรุงรักษา (PM)</p>
          </div>
          {can('equipment', 'create') && (
            <button
              onClick={openNewTool}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Cog className="h-4 w-4" /> เพิ่มเครื่องมือ / เครื่องจักร
            </button>
          )}
        </div>

        {toolsState.data.length === 0 ? (
          <EmptyState
            title="ยังไม่มีทะเบียนเครื่องมือและอุปกรณ์"
            description="บันทึกข้อมูลเครื่องจักรหลักในอู่เพื่อควบคุมสถานะพร้อมใช้งาน เบิกยืม และแจ้งเตือนรอบบำรุงรักษา"
            actionLabel={can('equipment', 'create') ? 'เพิ่มเครื่องมือใหม่' : undefined}
            onAction={openNewTool}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {toolsState.data.map((tool) => {
              const pmOverdue = tool.nextPmDate < today;
              return (
                <div key={tool.id} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-xs">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-mono font-semibold text-[#2563EB]">{tool.assetCode}</div>
                      <h3 className="text-sm font-bold mt-0.5">{tool.name}</h3>
                    </div>
                    <span className={tool.machineStatus === 'operational' ? 'text-[#22C55E] font-semibold' : 'text-[#F59E0B] font-semibold'}>
                      {tool.machineStatus === 'operational' ? 'พร้อมใช้งาน' : tool.machineStatus === 'in_use' ? `ใช้งานโดย ${tool.borrowedBy}` : 'ซ่อมบำรุง'}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 space-y-1">
                    <div className={pmOverdue ? 'text-[#EF4444] font-semibold inline-flex items-center gap-1' : ''}>
                      {pmOverdue && <AlertTriangle className="h-3.5 w-3.5" />}
                      กำหนดบำรุงรักษาถัดไป: {formatThaiDate(tool.nextPmDate, calendar)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      onClick={() => void handleToggleBorrow(tool)}
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 py-1.5 px-2 font-medium hover:border-[#2563EB]"
                    >
                      {tool.machineStatus === 'in_use' ? 'คืนอุปกรณ์' : 'เบิกใช้งาน'}
                    </button>
                    <button
                      onClick={() => void handleRecordPm(tool)}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#22C55E] py-1.5 px-2 font-medium text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> บันทึก PM
                    </button>
                    {can('equipment', 'edit') && (
                      <button
                        type="button"
                        onClick={() => openEditTool(tool)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium hover:border-[#2563EB] hover:text-[#2563EB]"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> แก้ไข
                      </button>
                    )}
                    {can('equipment', 'delete') && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteTool(tool)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 px-2.5 py-1.5 font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> ลบ
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {toolModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <form onSubmit={handleSaveTool} className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold flex items-center gap-2">
                  <Wrench className="h-4 w-4 text-[#2563EB]" />
                  {editingToolId ? 'แก้ไขเครื่องมือและอุปกรณ์' : 'เพิ่มเครื่องมือและอุปกรณ์'}
                </h3>
                <button type="button" onClick={() => setToolModalOpen(false)} className="text-slate-500">ปิด</button>
              </div>
              <div>
                <label className="block font-medium mb-1">ชื่อเครื่องมือ / เครื่องจักร *</label>
                <input required value={toolForm.name} onChange={(e) => setToolForm({ ...toolForm, name: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">หมวดหมู่</label>
                <select value={toolForm.category} onChange={(e) => setToolForm({ ...toolForm, category: e.target.value as ToolEquipment['category'] })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                  <option value="lift">ฮ้อยท์ยกรถ</option>
                  <option value="frame_puller">แท่นดึงตัวถัง</option>
                  <option value="welder">ตู้เชื่อมตัวถัง</option>
                  <option value="compressor">ปั๊มลม</option>
                  <option value="paint_booth">ห้องพ่น-อบสี</option>
                  <option value="baking_lamp">แผงอบอินฟราเรด</option>
                  <option value="scanner">เครื่องวิเคราะห์ OBD2</option>
                  <option value="hand_tool">เครื่องมือช่างทั่วไป</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">กำหนดบำรุงรักษารอบถัดไป (PM)</label>
                <input type="date" required value={toolForm.nextPmDate} onChange={(e) => setToolForm({ ...toolForm, nextPmDate: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setToolModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
                <button type="submit" disabled={savingTool} className="rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                  {savingTool ? 'กำลังบันทึก...' : editingToolId ? 'บันทึกการแก้ไข' : 'บันทึกเครื่องมือ'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ---------------- REPORT CENTER (25 REPORTS) ----------------
  const categories = Array.from(new Set(REPORT_CATALOG.map((r) => r.category)));
  const visibleReports = REPORT_CATALOG.filter(
    (r) => reportCategoryFilter === 'all' || r.category === reportCategoryFilter,
  );
  const currentReport = REPORT_CATALOG.find((r) => r.id === selectedReportId) || REPORT_CATALOG[0];

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">ศูนย์รายงานวิเคราะห์ธุรกิจ (Report Center · 25 รายงาน)</h2>
          <p className="text-xs text-slate-500">คำนวณจากฐานข้อมูลจริงชุดเดียวกับ Dashboard รองรับกรองช่วงวันที่ และ Export Excel / CSV / พิมพ์ A4</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs" />
          <span className="text-xs text-slate-400">ถึง</span>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs" />
          <button
            onClick={() => exportRowsToExcel(reportOutput.rows, `report_${selectedReportId}_${todayBangkokISO()}`)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#22C55E]" /> Excel
          </button>
          <button
            onClick={() => exportRowsToCSV(reportOutput.rows, `report_${selectedReportId}_${todayBangkokISO()}`)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white"
          >
            <Printer className="h-3.5 w-3.5" /> พิมพ์รายงาน
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="no-print lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <select
            value={reportCategoryFilter}
            onChange={(e) => setReportCategoryFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
          >
            <option value="all">หมวดหมู่รายงานทั้งหมด (25 รายงาน)</option>
            {categories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
          </select>

          <div className="max-h-[540px] overflow-y-auto space-y-1 pr-1">
            {visibleReports.map((rep) => (
              <button
                key={rep.id}
                onClick={() => setSelectedReportId(rep.id)}
                className={`w-full text-left rounded-lg px-3 py-2 text-xs transition-colors ${
                  selectedReportId === rep.id
                    ? 'bg-[#2563EB] text-white font-semibold'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div>{rep.title}</div>
                <div className={`text-[10px] ${selectedReportId === rep.id ? 'text-blue-100' : 'text-slate-400'}`}>
                  {rep.category}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <div className="text-xs text-[#2563EB] font-semibold">{currentReport.category}</div>
              <h3 className="text-base font-bold mt-0.5 flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[#2563EB]" /> {currentReport.title}
              </h3>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">พบ {reportOutput.rows.length} รายการ</span>
          </div>

          {reportOutput.rows.length === 0 ? (
            <EmptyState
              title="ไม่พบข้อมูลในช่วงเวลาที่เลือก"
              description="ลองปรับช่วงวันที่หรือบันทึกข้อมูลการซ่อมและบัญชีในระบบเพื่อให้รายงานแสดงผล"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    {reportOutput.columns.map((col) => (
                      <th key={col} className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {reportOutput.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      {reportOutput.columns.map((col) => {
                        const val = (row as Record<string, unknown>)[col];
                        return (
                          <td key={col} className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                            {typeof val === 'number' ? val.toLocaleString('th-TH', { maximumFractionDigits: 2 }) : String(val ?? '-')}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
