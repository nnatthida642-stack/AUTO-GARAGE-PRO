import React, { useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import {
  Plus, QrCode, Printer, Play, Pause, CheckCircle2, AlertTriangle, Paintbrush, Share2, Send, Edit3, Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useFirestoreCollection } from '../hooks/useFirestoreCollection';
import { DEFAULT_BRANCH_ID, DEFAULT_ORG_ID, WORKFLOW_STEPS } from '../lib/constants';
import {
  calcJobProfitability,
  formatTHB,
  fromSatang,
  getWorkflowLabel,
  normalizeThaiSearch,
  toSatang,
  todayBangkokISO,
} from '../lib/formatters';
import {
  createAuditDoc,
  createOrRefreshPortalToken,
  generateDocumentNumber,
  makeDocId,
  softDeleteAuditDoc,
  transitionJobWorkflow,
  updateAuditDoc,
} from '../services/firestoreService';
import { authFetch } from '../lib/firebase';
import type {
  Customer,
  Employee,
  JobOrder,
  JobTask,
  PaintBooth,
  PaintFormula,
  PaintUsage,
  Vehicle,
  WorkflowStepKey,
} from '../types/garage';
import { EmptyState, ErrorState, LoadingState } from '../components/common/StateViews';
import { QRCodeDisplay, QRScannerModal } from '../components/common/QRTools';
import { A4DocumentModal, type A4DocumentPayload } from '../components/common/A4DocumentModal';

type WorkshopMode = 'job_orders' | 'workflow' | 'body_work' | 'paint_work' | 'technician_tasks';

export const WorkshopFlowModule: React.FC<{ mode: WorkshopMode }> = ({ mode }) => {
  const { userProfile, activeBranchId, can } = useAuth();
  const orgId = userProfile?.organizationId || DEFAULT_ORG_ID;
  const branchId = !activeBranchId || activeBranchId === 'all' ? DEFAULT_BRANCH_ID : activeBranchId;

  const jobsState = useFirestoreCollection<JobOrder>('job_orders', { realtime: true });
  const tasksState = useFirestoreCollection<JobTask>('job_tasks', { realtime: true });
  const vehiclesState = useFirestoreCollection<Vehicle>('vehicles');
  const customersState = useFirestoreCollection<Customer>('customers');
  const employeesState = useFirestoreCollection<Employee>('employees');
  const paintFormulasState = useFirestoreCollection<PaintFormula>('paint_formulas', { realtime: true });
  const paintUsageState = useFirestoreCollection<PaintUsage>('paint_usage', { realtime: true });
  const paintBoothsState = useFirestoreCollection<PaintBooth>('paint_booths', { realtime: true });

  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [editingJobId, setEditingJobId] = useState<string | null>(null);
  const [savingJob, setSavingJob] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [a4Doc, setA4Doc] = useState<A4DocumentPayload | null>(null);
  const [selectedJobQr, setSelectedJobQr] = useState<JobOrder | null>(null);
  const [dragJobId, setDragJobId] = useState<string | null>(null);

  const [jobForm, setJobForm] = useState({
    vehicleId: '',
    repairType: 'body_paint' as JobOrder['repairType'],
    urgency: 'normal' as JobOrder['urgency'],
    dueDate: todayBangkokISO(),
    leadTechnicianId: '',
    standardHours: 8,
    estimatedRevenueBaht: 12000,
    estimatedCostBaht: 6000,
    repairSummary: '',
  });

  // Task assignment modal
  const [taskModalJob, setTaskModalJob] = useState<JobOrder | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [savingTask, setSavingTask] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskAssigneeId, setTaskAssigneeId] = useState('');
  const [taskDept, setTaskDept] = useState<JobTask['department']>('body_tech');
  const [taskMinutes, setTaskMinutes] = useState(120);

  // Paint formula / usage modals
  const [formulaModalOpen, setFormulaModalOpen] = useState(false);
  const [editingFormulaId, setEditingFormulaId] = useState<string | null>(null);
  const [savingFormula, setSavingFormula] = useState(false);
  const [formulaForm, setFormulaForm] = useState({
    brand: '', model: '', paintCode: '', colorName: '', paintBrand: 'Nippon / Standox',
    paintType: 'metallic' as PaintFormula['paintType'],
    primerMix: '4:1', baseMix: '1:1', clearCoatMix: '2:1', thinnerRatio: '15%', hardenerRatio: '50%',
    costPerLiterBaht: 1800,
  });
  const [usageModalOpen, setUsageModalOpen] = useState(false);
  const [savingUsage, setSavingUsage] = useState(false);
  const [usageForm, setUsageForm] = useState({
    jobId: '', paintCode: '', colorName: '', panelsPainted: '',
    primerMl: 200, baseMl: 400, clearMl: 350, thinnerMl: 150, hardenerMl: 120,
    materialCostBaht: 1200, boothId: 'booth_01', shadeCheckResult: 'pass' as PaintUsage['shadeCheckResult'],
  });

  const openNewJobModal = () => {
    setEditingJobId(null);
    setJobForm({
      vehicleId: vehiclesState.data[0]?.id || '',
      repairType: 'body_paint',
      urgency: 'normal',
      dueDate: todayBangkokISO(),
      leadTechnicianId: '',
      standardHours: 8,
      estimatedRevenueBaht: 12000,
      estimatedCostBaht: 6000,
      repairSummary: '',
    });
    setJobModalOpen(true);
  };

  const openEditJobModal = (job: JobOrder) => {
    setEditingJobId(job.id);
    setJobForm({
      vehicleId: job.vehicleId,
      repairType: job.repairType,
      urgency: job.urgency,
      dueDate: job.dueDate || todayBangkokISO(),
      leadTechnicianId: job.leadTechnicianId || '',
      standardHours: job.standardHours || 8,
      estimatedRevenueBaht: fromSatang(job.actualRevenueSatang || job.estimatedRevenueSatang || 0),
      estimatedCostBaht: fromSatang(job.estimatedCostSatang || 0),
      repairSummary: job.repairSummary || '',
    });
    setJobModalOpen(true);
  };

  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingJob) return;
    const veh = vehiclesState.data.find((v) => v.id === jobForm.vehicleId);
    if (!veh) {
      await Swal.fire({ icon: 'warning', title: 'กรุณาเลือกรถยนต์' });
      return;
    }

    if (!editingJobId) {
      const normalizedPlate = normalizeThaiSearch(veh.plateNumber);
      const duplicateJob = jobsState.data.find(
        (j) =>
          j.status !== 'closed' &&
          j.workflowStep !== 'delivered' &&
          j.workflowStep !== 'closed' &&
          (j.vehicleId === veh.id || normalizeThaiSearch(j.plateNumber) === normalizedPlate),
      );
      if (duplicateJob) {
        const confirmDup = await Swal.fire({
          icon: 'warning',
          title: 'พบใบสั่งซ่อมที่เปิดค้างอยู่แล้ว',
          text: `รถทะเบียน ${veh.plateNumber} มีใบงาน ${duplicateJob.jobNumber} (${getWorkflowLabel(duplicateJob.workflowStep)}) อยู่ในระบบแล้ว ต้องการสร้างใบงานซ้ำเพิ่มหรือไม่?`,
          showCancelButton: true,
          confirmButtonColor: '#2563EB',
          confirmButtonText: 'ยืนยันเปิดใบงานเพิ่ม',
          cancelButtonText: 'ยกเลิก (ป้องกันซ้ำ)',
        });
        if (!confirmDup.isConfirmed) return;
      }
    }

    setSavingJob(true);
    try {
      const tech = employeesState.data.find((emp) => emp.id === jobForm.leadTechnicianId);
      if (editingJobId) {
        const existing = jobsState.data.find((j) => j.id === editingJobId);
        await updateAuditDoc('job_orders', editingJobId, userProfile.id, {
          customerId: veh.customerId,
          customerName: veh.customerName,
          vehicleId: veh.id,
          plateNumber: veh.plateNumber,
          vehicleSummary: `${veh.brand} ${veh.model}`,
          repairType: jobForm.repairType,
          urgency: jobForm.urgency,
          dueDate: jobForm.dueDate,
          leadTechnicianId: tech?.id || '',
          leadTechnicianName: tech?.fullName || '',
          standardHours: Number(jobForm.standardHours || 8),
          estimatedRevenueSatang: toSatang(jobForm.estimatedRevenueBaht),
          actualRevenueSatang: toSatang(jobForm.estimatedRevenueBaht),
          estimatedCostSatang: toSatang(jobForm.estimatedCostBaht),
          repairSummary: jobForm.repairSummary,
          searchNormalized: normalizeThaiSearch(existing?.jobNumber || '', veh.plateNumber, veh.customerName, tech?.fullName),
        });
        setJobModalOpen(false);
        setEditingJobId(null);
        await Swal.fire({ icon: 'success', title: 'แก้ไขใบสั่งซ่อมสำเร็จ', timer: 1400, showConfirmButton: false });
      } else {
        const jobId = makeDocId('job');
        const jobNumber = await generateDocumentNumber(orgId, branchId, userProfile.id, 'JOB');
        await createAuditDoc('job_orders', jobId, orgId, branchId, userProfile.id, {
          jobNumber,
          customerId: veh.customerId,
          customerName: veh.customerName,
          vehicleId: veh.id,
          plateNumber: veh.plateNumber,
          vehicleSummary: `${veh.brand} ${veh.model}`,
          repairType: jobForm.repairType,
          urgency: jobForm.urgency,
          workflowStep: 'checkin',
          completedSteps: ['checkin'],
          progressPercent: 10,
          startDate: todayBangkokISO(),
          dueDate: jobForm.dueDate,
          leadTechnicianId: tech?.id || '',
          leadTechnicianName: tech?.fullName || '',
          standardHours: Number(jobForm.standardHours || 8),
          actualHours: 0,
          estimatedRevenueSatang: toSatang(jobForm.estimatedRevenueBaht),
          actualRevenueSatang: toSatang(jobForm.estimatedRevenueBaht),
          estimatedCostSatang: toSatang(jobForm.estimatedCostBaht),
          partsCostSatang: 0,
          paintCostSatang: 0,
          laborCostSatang: 0,
          subcontractCostSatang: 0,
          reworkCostSatang: 0,
          qcPassed: false,
          repairSummary: jobForm.repairSummary,
          searchNormalized: normalizeThaiSearch(jobNumber, veh.plateNumber, veh.customerName, tech?.fullName),
        });
        setJobModalOpen(false);
        await Swal.fire({ icon: 'success', title: 'สร้างใบสั่งซ่อมสำเร็จ', text: jobNumber, timer: 1500, showConfirmButton: false });
      }
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'บันทึกใบสั่งซ่อมไม่สำเร็จ', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    } finally {
      setSavingJob(false);
    }
  };

  const handleDeleteJob = async (job: JobOrder) => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบใบสั่งซ่อม ${job.jobNumber}?`,
      text: `${job.plateNumber} · ${job.customerName} (ระบบจะเก็บประวัติการลบใน Audit Log)`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบใบสั่งซ่อม',
      cancelButtonText: 'ยกเลิก',
    });
    if (!confirm.isConfirmed) return;
    try {
      await softDeleteAuditDoc('job_orders', job.id, orgId, branchId, userProfile.id, `ลบใบสั่งซ่อม ${job.jobNumber}`);
      await Swal.fire({ icon: 'success', title: 'ลบใบสั่งซ่อมเรียบร้อย', timer: 1300, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'ลบใบสั่งซ่อมไม่สำเร็จ', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || !taskModalJob || savingTask) return;
    setSavingTask(true);
    try {
      const emp = employeesState.data.find((em) => em.id === taskAssigneeId);
      if (editingTaskId) {
        await updateAuditDoc('job_tasks', editingTaskId, userProfile.id, {
          title: taskTitle,
          department: taskDept,
          assigneeId: emp?.userId || emp?.id || userProfile.id,
          assigneeName: emp?.fullName || userProfile.displayName,
          standardMinutes: Number(taskMinutes || 60),
          hourlyRateSatang: emp?.hourlyRateSatang || toSatang(250),
        });
        setTaskModalJob(null);
        setEditingTaskId(null);
        setTaskTitle('');
        await Swal.fire({ icon: 'success', title: 'แก้ไขงานช่างเรียบร้อย', timer: 1300, showConfirmButton: false });
      } else {
        await createAuditDoc('job_tasks', makeDocId('tsk'), orgId, branchId, userProfile.id, {
          jobId: taskModalJob.id,
          jobNumber: taskModalJob.jobNumber,
          plateNumber: taskModalJob.plateNumber,
          title: taskTitle,
          department: taskDept,
          assigneeId: emp?.userId || emp?.id || userProfile.id,
          assigneeName: emp?.fullName || userProfile.displayName,
          taskState: 'assigned',
          standardMinutes: Number(taskMinutes || 60),
          actualMinutes: 0,
          hourlyRateSatang: emp?.hourlyRateSatang || toSatang(250),
          commissionSatang: 0,
        });
        setTaskModalJob(null);
        setTaskTitle('');
        await Swal.fire({ icon: 'success', title: 'มอบหมายงานให้ช่างแล้ว', timer: 1300, showConfirmButton: false });
      }
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'บันทึกงานช่างไม่สำเร็จ', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    } finally {
      setSavingTask(false);
    }
  };

  const handleDeleteTask = async (t: JobTask) => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบงาน "${t.title}"?`,
      text: `${t.jobNumber} · ${t.plateNumber}`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบงาน',
      cancelButtonText: 'ยกเลิก',
    });
    if (!confirm.isConfirmed) return;
    try {
      await softDeleteAuditDoc('job_tasks', t.id, orgId, branchId, userProfile.id, `ลบงานช่าง ${t.title}`);
      await Swal.fire({ icon: 'success', title: 'ลบงานช่างเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'ลบงานไม่สำเร็จ', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  const handleStepChange = async (job: JobOrder, nextStep: WorkflowStepKey) => {
    if (!userProfile) return;
    try {
      await transitionJobWorkflow({
        job,
        nextStep,
        userId: userProfile.id,
        userName: userProfile.displayName,
      });
    } catch (err) {
      await Swal.fire({ icon: 'warning', title: 'ไม่สามารถเปลี่ยนสถานะได้', text: err instanceof Error ? err.message : '' });
    }
  };

  const handleSharePortal = async (job: JobOrder) => {
    if (!userProfile) return;
    const token = await createOrRefreshPortalToken({ job, userId: userProfile.id });
    const url = `${window.location.origin}/?portal=${token}`;
    setSelectedJobQr({ ...job, portalTokenId: token });
    await navigator.clipboard?.writeText(url).catch(() => undefined);
  };

  const handleNotifyLine = async (job: JobOrder) => {
    const cust = customersState.data.find((c) => c.id === job.customerId);
    if (!cust?.lineUserId) {
      await Swal.fire({ icon: 'info', title: 'ลูกค้ายังไม่ได้ผูก LINE User ID', text: 'กรุณาเพิ่ม LINE User ID ในทะเบียนลูกค้าก่อนส่งข้อความ' });
      return;
    }
    try {
      const token = job.portalTokenId || (await createOrRefreshPortalToken({ job, userId: userProfile!.id }));
      const res = await authFetch('/api/line/send', {
        method: 'POST',
        body: JSON.stringify({
          to: cust.lineUserId,
          idempotencyKey: `job_${job.id}_${job.workflowStep}`,
          type: 'flex',
          flex: {
            title: 'อัปเดตสถานะงานซ่อมรถ',
            jobNumber: job.jobNumber,
            plateNumber: job.plateNumber,
            vehicleSummary: job.vehicleSummary,
            statusLabel: getWorkflowLabel(job.workflowStep),
            progressPercent: job.progressPercent,
            message: `รถทะเบียน ${job.plateNumber} อยู่ในขั้นตอน "${getWorkflowLabel(job.workflowStep)}"`,
            portalUrl: `${window.location.origin}/?portal=${token}`,
          },
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(json.error || 'ไม่สามารถส่ง LINE ได้');
      await Swal.fire({ icon: 'success', title: 'ส่ง LINE Flex Message สำเร็จ', timer: 1400, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({ icon: 'warning', title: 'แจ้งเตือน LINE OA', text: err instanceof Error ? err.message : '' });
    }
  };

  const handleTaskAction = async (task: JobTask, action: 'accept' | 'start' | 'pause' | 'complete' | 'issue') => {
    if (!userProfile) return;
    if (action === 'accept') {
      await updateAuditDoc('job_tasks', task.id, userProfile.id, { taskState: 'accepted' });
    } else if (action === 'start') {
      await updateAuditDoc('job_tasks', task.id, userProfile.id, { taskState: 'in_progress', startedAtMs: Date.now() });
    } else if (action === 'pause') {
      const elapsed = task.startedAtMs ? Math.max(1, Math.round((Date.now() - task.startedAtMs) / 60000)) : 0;
      await updateAuditDoc('job_tasks', task.id, userProfile.id, {
        taskState: 'paused',
        actualMinutes: (task.actualMinutes || 0) + elapsed,
        startedAtMs: 0,
      });
    } else if (action === 'complete') {
      const elapsed = task.startedAtMs ? Math.max(1, Math.round((Date.now() - task.startedAtMs) / 60000)) : 0;
      const totalMins = (task.actualMinutes || 0) + elapsed;
      const laborCostSatang = Math.round((totalMins / 60) * (task.hourlyRateSatang || 0));
      await updateAuditDoc('job_tasks', task.id, userProfile.id, {
        taskState: 'completed',
        actualMinutes: totalMins,
        startedAtMs: 0,
      });
      const parentJob = jobsState.data.find((j) => j.id === task.jobId);
      if (parentJob) {
        await updateAuditDoc('job_orders', parentJob.id, userProfile.id, {
          actualHours: Math.round(((parentJob.actualHours || 0) + totalMins / 60) * 10) / 10,
          laborCostSatang: (parentJob.laborCostSatang || 0) + laborCostSatang,
        });
      }
    } else if (action === 'issue') {
      const { value: note } = await Swal.fire({ title: 'ระบุปัญหาที่พบ', input: 'text', showCancelButton: true });
      if (!note) return;
      await updateAuditDoc('job_tasks', task.id, userProfile.id, { taskState: 'issue', issueNote: note });
    }
  };

  const openNewPaintFormula = () => {
    setEditingFormulaId(null);
    setFormulaForm({
      brand: '', model: '', paintCode: '', colorName: '', paintBrand: 'Nippon / Standox',
      paintType: 'metallic', primerMix: '4:1', baseMix: '1:1', clearCoatMix: '2:1',
      thinnerRatio: '15%', hardenerRatio: '50%', costPerLiterBaht: 1800,
    });
    setFormulaModalOpen(true);
  };

  const openEditPaintFormula = (f: PaintFormula) => {
    setEditingFormulaId(f.id);
    setFormulaForm({
      brand: f.brand,
      model: f.model || '',
      paintCode: f.paintCode,
      colorName: f.colorName,
      paintBrand: f.paintBrand || 'Nippon / Standox',
      paintType: f.paintType || 'metallic',
      primerMix: f.primerMix || '4:1',
      baseMix: f.baseMix || '1:1',
      clearCoatMix: f.clearCoatMix || '2:1',
      thinnerRatio: f.thinnerRatio || '15%',
      hardenerRatio: f.hardenerRatio || '50%',
      costPerLiterBaht: fromSatang(f.costPerLiterSatang || 0),
    });
    setFormulaModalOpen(true);
  };

  const handleSavePaintFormula = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingFormula) return;
    if (!editingFormulaId) {
      const dup = paintFormulasState.data.find(
        (f) =>
          normalizeThaiSearch(f.paintCode) === normalizeThaiSearch(formulaForm.paintCode) &&
          normalizeThaiSearch(f.brand) === normalizeThaiSearch(formulaForm.brand),
      );
      if (dup) {
        await Swal.fire({
          icon: 'warning',
          title: 'พบสูตรสีซ้ำในระบบ',
          text: `รหัสสี ${dup.paintCode} (${dup.brand}) มีอยู่ในคลังสูตรผสมสีแล้ว`,
        });
        return;
      }
    }
    setSavingFormula(true);
    try {
      if (editingFormulaId) {
        await updateAuditDoc('paint_formulas', editingFormulaId, userProfile.id, {
          ...formulaForm,
          costPerLiterSatang: toSatang(formulaForm.costPerLiterBaht),
        });
        setFormulaModalOpen(false);
        setEditingFormulaId(null);
        await Swal.fire({ icon: 'success', title: 'แก้ไขสูตรผสมสีแล้ว', timer: 1300, showConfirmButton: false });
      } else {
        await createAuditDoc('paint_formulas', makeDocId('pf'), orgId, branchId, userProfile.id, {
          ...formulaForm,
          costPerLiterSatang: toSatang(formulaForm.costPerLiterBaht),
        });
        setFormulaModalOpen(false);
        await Swal.fire({ icon: 'success', title: 'บันทึกสูตรผสมสีแล้ว', timer: 1300, showConfirmButton: false });
      }
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'บันทึกสูตรสีไม่สำเร็จ', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    } finally {
      setSavingFormula(false);
    }
  };

  const handleDeletePaintFormula = async (f: PaintFormula) => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบสูตรสี ${f.paintCode}?`,
      text: `${f.brand} · ${f.colorName}`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบสูตรสี',
      cancelButtonText: 'ยกเลิก',
    });
    if (!confirm.isConfirmed) return;
    try {
      await softDeleteAuditDoc('paint_formulas', f.id, orgId, branchId, userProfile.id, `ลบสูตรสี ${f.paintCode}`);
      await Swal.fire({ icon: 'success', title: 'ลบสูตรสีเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'ลบสูตรสีไม่สำเร็จ', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  const handleSavePaintUsage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingUsage) return;
    const job = jobsState.data.find((j) => j.id === usageForm.jobId);
    const booth = paintBoothsState.data.find((b) => b.id === usageForm.boothId);
    if (!job) return;
    setSavingUsage(true);
    try {
      const costSatang = toSatang(usageForm.materialCostBaht);
      await createAuditDoc('paint_usage', makeDocId('pu'), orgId, branchId, userProfile.id, {
        jobId: job.id,
        jobNumber: job.jobNumber,
        plateNumber: job.plateNumber,
        paintCode: usageForm.paintCode,
        colorName: usageForm.colorName,
        panelsPainted: usageForm.panelsPainted,
        primerMl: usageForm.primerMl,
        baseMl: usageForm.baseMl,
        clearMl: usageForm.clearMl,
        thinnerMl: usageForm.thinnerMl,
        hardenerMl: usageForm.hardenerMl,
        materialCostSatang: costSatang,
        mixerName: userProfile.displayName,
        painterName: userProfile.displayName,
        boothId: usageForm.boothId,
        boothName: booth?.name || usageForm.boothId,
        shadeCheckResult: usageForm.shadeCheckResult,
      });
      await updateAuditDoc('job_orders', job.id, userProfile.id, {
        paintCostSatang: (job.paintCostSatang || 0) + costSatang,
      });
      setUsageModalOpen(false);
      await Swal.fire({ icon: 'success', title: 'บันทึกการใช้วัสดุสีและอัปเดตต้นทุนใบงานแล้ว', timer: 1400, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'บันทึกการใช้สีไม่สำเร็จ', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    } finally {
      setSavingUsage(false);
    }
  };

  const handleDeletePaintUsage = async (u: PaintUsage) => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบบันทึกการใช้สี ${u.paintCode}?`,
      text: `${u.jobNumber} · ${u.plateNumber}`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบรายการ',
      cancelButtonText: 'ยกเลิก',
    });
    if (!confirm.isConfirmed) return;
    try {
      await softDeleteAuditDoc('paint_usage', u.id, orgId, branchId, userProfile.id, `ลบการใช้สี ${u.jobNumber}`);
      await Swal.fire({ icon: 'success', title: 'ลบรายการเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'ลบรายการไม่สำเร็จ', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  const bodyJobs = useMemo(
    () => jobsState.data.filter((j) => ['disassembly', 'body_repair', 'welding_pulling', 'putty_prep'].includes(j.workflowStep)),
    [jobsState.data],
  );

  if (jobsState.loading) return <LoadingState />;
  if (jobsState.error) return <ErrorState message={jobsState.error} onRetry={() => void jobsState.reload()} />;

  // 1. Job Orders List & Job Profitability
  if (mode === 'job_orders') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-500">ใบสั่งซ่อมทั้งหมด {jobsState.data.length} ใบงาน</div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
            >
              <QrCode className="h-4 w-4 text-[#2563EB]" />
              สแกน QR ใบงาน
            </button>
            {can('job_orders', 'create') && (
              <button
                onClick={openNewJobModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white"
              >
                <Plus className="h-4 w-4" />
                เปิดใบสั่งซ่อมใหม่
              </button>
            )}
          </div>
        </div>

        {jobsState.data.length === 0 ? (
          <EmptyState
            title="ยังไม่มีใบสั่งซ่อม"
            description="เปิดใบสั่งซ่อมใหม่หรือแปลงจากใบเสนอราคาที่อนุมัติแล้ว เพื่อเริ่มติดตามงานและคำนวณต้นทุน-กำไร"
            actionLabel="เปิดใบสั่งซ่อม"
            onAction={openNewJobModal}
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {jobsState.data.map((job) => {
              const prof = calcJobProfitability({
                revenueBeforeVatSatang: job.actualRevenueSatang || job.estimatedRevenueSatang,
                partsCostSatang: job.partsCostSatang,
                paintCostSatang: job.paintCostSatang,
                laborCostSatang: job.laborCostSatang,
                subcontractCostSatang: job.subcontractCostSatang,
                reworkCostSatang: job.reworkCostSatang,
              });
              const overBudget = job.estimatedCostSatang > 0 && prof.directCostSatang > job.estimatedCostSatang;

              return (
                <div key={job.id} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-mono font-bold text-[#2563EB]">{job.jobNumber}</div>
                      <div className="text-sm font-bold">{job.plateNumber} · {job.vehicleSummary}</div>
                      <div className="text-xs text-slate-500">{job.customerName} · กำหนดเสร็จ {job.dueDate}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-semibold">{getWorkflowLabel(job.workflowStep)}</div>
                      <div className="text-xs font-mono text-[#2563EB]">{job.progressPercent}%</div>
                    </div>
                  </div>

                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-[#2563EB]" style={{ width: `${job.progressPercent}%` }} />
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs border-t border-slate-100 dark:border-slate-800 pt-2">
                    <div>
                      <div className="text-slate-400">รายได้ก่อน VAT</div>
                      <div className="font-semibold tabular-nums">{formatTHB(job.actualRevenueSatang || job.estimatedRevenueSatang)}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">ต้นทุนจริงรวม</div>
                      <div className={`font-semibold tabular-nums ${overBudget ? 'text-[#EF4444]' : ''}`}>
                        {formatTHB(prof.directCostSatang)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">กำไรขั้นต้น ({prof.grossMarginPercent}%)</div>
                      <div className={`font-semibold tabular-nums ${prof.grossProfitSatang >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                        {formatTHB(prof.grossProfitSatang)}
                      </div>
                    </div>
                  </div>

                  {overBudget && (
                    <div className="flex items-center gap-1.5 text-[11px] text-[#EF4444]">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>แจ้งเตือน: ต้นทุนจริงเกินงบประมาณ ({formatTHB(job.estimatedCostSatang)})</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTaskId(null);
                          setTaskTitle('');
                          setTaskModalJob(job);
                        }}
                        className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        + มอบหมายช่าง
                      </button>
                      <button type="button" onClick={() => void handleSharePortal(job)} className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 hover:bg-slate-50 dark:hover:bg-slate-800">
                        <Share2 className="h-3.5 w-3.5" />
                        ลิงก์ลูกค้า
                      </button>
                      <button type="button" onClick={() => void handleNotifyLine(job)} className="inline-flex items-center gap-1 rounded border border-[#22C55E] px-2.5 py-1 text-[#22C55E]">
                        <Send className="h-3.5 w-3.5" />
                        LINE
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const cust = customersState.data.find((c) => c.id === job.customerId);
                          setA4Doc({
                            docTitle: 'ใบสั่งซ่อม / JOB ORDER',
                            docNumber: job.jobNumber,
                            docDate: job.startDate,
                            customerName: job.customerName,
                            customerPhone: cust?.phone,
                            vehiclePlate: job.plateNumber,
                            vehicleSummary: job.vehicleSummary,
                            items: [
                              { code: job.repairType.toUpperCase(), description: job.repairSummary || 'งานซ่อมตามใบประเมินราคา', qty: 1, unit: 'งาน', unitPriceSatang: job.estimatedRevenueSatang, totalSatang: job.estimatedRevenueSatang },
                            ],
                            subtotalSatang: job.estimatedRevenueSatang,
                            discountSatang: 0,
                            vatRate: 0,
                            vatSatang: 0,
                            grandTotalSatang: job.estimatedRevenueSatang,
                            qrValue: `${window.location.origin}/?job=${job.jobNumber}`,
                            referenceCollection: 'job_orders',
                            referenceId: job.id,
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded bg-[#0F172A] dark:bg-[#2563EB] px-2.5 py-1 text-white"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        พิมพ์ A4
                      </button>
                    </div>
                    {(can('job_orders', 'edit') || can('job_orders', 'delete')) && (
                      <div className="flex items-center gap-1.5">
                        {can('job_orders', 'edit') && (
                          <button
                            type="button"
                            onClick={() => openEditJobModal(job)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-medium text-slate-700 dark:text-slate-200 hover:border-[#2563EB] hover:text-[#2563EB]"
                          >
                            <Edit3 className="h-3.5 w-3.5" /> แก้ไข
                          </button>
                        )}
                        {can('job_orders', 'delete') && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteJob(job)}
                            className="inline-flex items-center gap-1 rounded border border-red-200 dark:border-red-900/50 px-2.5 py-1 font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> ลบ
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Create / Edit Job Modal */}
        {jobModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
              <h3 className="text-base font-bold mb-4">{editingJobId ? 'แก้ไขใบสั่งซ่อม' : 'เปิดใบสั่งซ่อมใหม่'}</h3>
              <form onSubmit={handleSaveJob} className="space-y-3 text-xs">
                <select value={jobForm.vehicleId} onChange={(e) => setJobForm({ ...jobForm, vehicleId: e.target.value })} required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                  <option value="">-- เลือกรถยนต์ --</option>
                  {vehiclesState.data.map((v) => (
                    <option key={v.id} value={v.id}>{v.plateNumber} · {v.brand} {v.model} ({v.customerName})</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-3">
                  <select value={jobForm.repairType} onChange={(e) => setJobForm({ ...jobForm, repairType: e.target.value as JobOrder['repairType'] })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    <option value="body_paint">งานเคาะตัวถังและพ่นสี</option>
                    <option value="engine">งานเครื่องยนต์</option>
                    <option value="maintenance">งานบำรุงรักษา</option>
                    <option value="insurance">งานเคลมประกัน</option>
                  </select>
                  <input type="date" value={jobForm.dueDate} onChange={(e) => setJobForm({ ...jobForm, dueDate: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  <select value={jobForm.leadTechnicianId} onChange={(e) => setJobForm({ ...jobForm, leadTechnicianId: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    <option value="">-- หัวหน้าช่างผู้รับผิดชอบ --</option>
                    {employeesState.data.map((em) => (
                      <option key={em.id} value={em.id}>{em.fullName} ({em.position})</option>
                    ))}
                  </select>
                  <input type="number" placeholder="รายได้ประมาณการ (บาท)" value={jobForm.estimatedRevenueBaht} onChange={(e) => setJobForm({ ...jobForm, estimatedRevenueBaht: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
                </div>
                <textarea rows={2} placeholder="รายการซ่อมทั้งหมด" value={jobForm.repairSummary} onChange={(e) => setJobForm({ ...jobForm, repairSummary: e.target.value })} required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setJobModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
                  <button type="submit" disabled={savingJob} className="rounded-lg bg-[#2563EB] px-4 py-2 text-white font-medium disabled:opacity-50">
                    {savingJob ? 'กำลังบันทึก...' : editingJobId ? 'บันทึกการแก้ไข' : 'บันทึกใบสั่งซ่อม'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Assign / Edit Task Modal */}
        {taskModalJob && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
              <h3 className="text-sm font-bold mb-3">{editingTaskId ? 'แก้ไขงานช่าง' : 'มอบหมายงานย่อย'} · {taskModalJob.jobNumber}</h3>
              <form onSubmit={handleSaveTask} className="space-y-3 text-xs">
                <input placeholder="ชื่องาน (เช่น เคาะบังโคลนหน้าซ้าย)" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                <select value={taskDept} onChange={(e) => setTaskDept(e.target.value as JobTask['department'])} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                  <option value="body_tech">แผนกเคาะตัวถัง</option>
                  <option value="painter">แผนกพ่นสี</option>
                  <option value="mechanic">แผนกเครื่องยนต์</option>
                  <option value="qc">แผนก QC</option>
                </select>
                <select value={taskAssigneeId} onChange={(e) => setTaskAssigneeId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                  <option value="">-- เลือกช่างผู้รับผิดชอบ --</option>
                  {employeesState.data.map((em) => (
                    <option key={em.id} value={em.id}>{em.fullName} ({em.position})</option>
                  ))}
                </select>
                <input type="number" placeholder="เวลามาตรฐาน (นาที)" value={taskMinutes} onChange={(e) => setTaskMinutes(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => { setTaskModalJob(null); setEditingTaskId(null); }} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
                  <button type="submit" disabled={savingTask} className="rounded-lg bg-[#2563EB] px-4 py-2 text-white font-medium disabled:opacity-50">
                    {savingTask ? 'กำลังบันทึก...' : editingTaskId ? 'บันทึกการแก้ไข' : 'มอบหมายงาน'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Portal QR Modal */}
        {selectedJobQr && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center space-y-4">
              <h3 className="text-sm font-bold">ลิงก์และ QR Code สำหรับลูกค้า</h3>
              <p className="text-xs text-slate-500">ใบงาน {selectedJobQr.jobNumber} · คัดลอกลิงก์ลงคลิปบอร์ดแล้ว</p>
              <QRCodeDisplay value={`${window.location.origin}/?portal=${selectedJobQr.portalTokenId}`} size={160} label={selectedJobQr.plateNumber} />
              <div className="text-[11px] font-mono break-all bg-slate-100 dark:bg-slate-800 p-2 rounded">
                {`${window.location.origin}/?portal=${selectedJobQr.portalTokenId}`}
              </div>
              <button onClick={() => setSelectedJobQr(null)} className="w-full rounded-lg bg-[#2563EB] py-2 text-xs font-medium text-white">ปิด</button>
            </div>
          </div>
        )}

        <QRScannerModal
          open={scannerOpen}
          title="สแกน QR Code ใบสั่งซ่อม"
          onClose={() => setScannerOpen(false)}
          onScan={(txt) => {
            void Swal.fire({ icon: 'info', title: 'สแกนพบใบงาน', text: txt });
          }}
        />
        <A4DocumentModal docData={a4Doc} onClose={() => setA4Doc(null)} />
      </div>
    );
  }

  // 2. 26-Step Kanban & Timeline Workflow
  if (mode === 'workflow') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>ลากการ์ด (Drag & Drop) หรือเลือกขั้นตอนจากเมนูเพื่อเปลี่ยนสถานะงานซ่อม 26 ขั้นตอนแบบ Real-time</span>
          <span>งานทั้งหมด: {jobsState.data.length} ใบงาน</span>
        </div>

        {/* Mobile Friendly Card Switcher + Desktop Horizontal Kanban */}
        <div className="flex gap-3 overflow-x-auto pb-4">
          {WORKFLOW_STEPS.map((step) => {
            const colJobs = jobsState.data.filter((j) => j.workflowStep === step.key);
            return (
              <div
                key={step.key}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (!dragJobId) return;
                  const j = jobsState.data.find((x) => x.id === dragJobId);
                  if (j && j.workflowStep !== step.key) {
                    void handleStepChange(j, step.key);
                  }
                  setDragJobId(null);
                }}
                className="w-64 shrink-0 rounded-xl bg-slate-100 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-3 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="truncate">{step.order}. {step.label}</span>
                  <span className="tabular-nums text-slate-500">{colJobs.length}</span>
                </div>

                {colJobs.length === 0 ? (
                  <div className="py-6 text-center text-[11px] text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
                    ไม่มีรถในขั้นตอนนี้
                  </div>
                ) : (
                  colJobs.map((j) => (
                    <div
                      key={j.id}
                      draggable
                      onDragStart={() => setDragJobId(j.id)}
                      className="rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3 space-y-2 cursor-grab active:cursor-grabbing"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-mono font-bold text-[#2563EB]">{j.jobNumber}</span>
                        <span className="tabular-nums font-medium">{j.progressPercent}%</span>
                      </div>
                      <div className="text-xs font-bold">{j.plateNumber}</div>
                      <div className="text-[11px] text-slate-500 truncate">{j.vehicleSummary} · {j.customerName}</div>
                      <select
                        value={j.workflowStep}
                        onChange={(e) => void handleStepChange(j, e.target.value as WorkflowStepKey)}
                        className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-[11px]"
                      >
                        {WORKFLOW_STEPS.map((st) => (
                          <option key={st.key} value={st.key}>{st.order}. {st.label}</option>
                        ))}
                      </select>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 3. Body Work
  if (mode === 'body_work') {
    return (
      <div className="space-y-4">
        <div className="text-xs text-slate-500">คิวงานเคาะตัวถัง ถอดชิ้นส่วน เชื่อมดัดตัวถัง และโป๊วเตรียมพื้น ({bodyJobs.length} คัน)</div>
        {bodyJobs.length === 0 ? (
          <EmptyState title="ไม่มีรถในแผนกเคาะตัวถังขณะนี้" description="เมื่อรถเข้าสู่ขั้นตอนถอดชิ้นส่วน เคาะ หรือดัดตัวถัง รายการจะแสดงที่นี่อัตโนมัติ" />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {bodyJobs.map((j) => (
              <div key={j.id} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-mono font-bold text-[#2563EB]">{j.jobNumber}</span>
                  <span className="text-xs font-semibold text-[#F59E0B]">{getWorkflowLabel(j.workflowStep)}</span>
                </div>
                <div className="text-sm font-bold">{j.plateNumber} · {j.vehicleSummary}</div>
                <p className="text-xs text-slate-500">{j.repairSummary}</p>
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {(['body_repair', 'welding_pulling', 'putty_prep', 'sanding'] as WorkflowStepKey[]).map((st) => (
                    <button
                      key={st}
                      onClick={() => void handleStepChange(j, st)}
                      className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                        j.workflowStep === st ? 'bg-[#2563EB] text-white' : 'border border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {getWorkflowLabel(st)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 4. Paint Work (Formulas, Mixing Usage, Paint Booths)
  if (mode === 'paint_work') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-500">ระบบบริหารงานทำสีรถยนต์ สูตรสี และสถานะห้องพ่นสี</div>
          <div className="flex gap-2">
            <button onClick={openNewPaintFormula} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium">
              + เพิ่มสูตรผสมสี
            </button>
            <button onClick={() => { setUsageForm((f) => ({ ...f, jobId: jobsState.data[0]?.id || '' })); setUsageModalOpen(true); }} className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white">
              <Paintbrush className="h-4 w-4" />
              บันทึกการใช้สีต่อใบงาน
            </button>
          </div>
        </div>

        {/* Paint Booths */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {paintBoothsState.data.map((booth) => (
            <div key={booth.id} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <div className="flex justify-between items-center text-xs">
                <span className="font-mono font-semibold">{booth.code}</span>
                <span className={`font-semibold ${booth.boothStatus === 'available' ? 'text-[#22C55E]' : 'text-[#F59E0B]'}`}>
                  {booth.boothStatus === 'available' ? 'ว่างพร้อมใช้งาน' : booth.boothStatus === 'baking' ? 'กำลังอบสี' : 'กำลังพ่นสี'}
                </span>
              </div>
              <div className="text-sm font-bold">{booth.name}</div>
              <div className="flex gap-1.5 pt-1">
                {(['available', 'occupied', 'baking'] as PaintBooth['boothStatus'][]).map((st) => (
                  <button
                    key={st}
                    onClick={() => void updateAuditDoc('paint_booths', booth.id, userProfile!.id, { boothStatus: st })}
                    className={`rounded px-2 py-1 text-[11px] ${booth.boothStatus === st ? 'bg-[#2563EB] text-white' : 'border border-slate-200 dark:border-slate-700'}`}
                  >
                    {st === 'available' ? 'ว่าง' : st === 'occupied' ? 'พ่นสี' : 'อบสี'}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Paint Usage Records */}
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <h3 className="text-sm font-semibold">บันทึกการใช้สีและผลเทียบเฉดสี ({paintUsageState.data.length})</h3>
          {paintUsageState.data.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">ยังไม่มีบันทึกการผสมสีและพ่นสีต่อใบงาน</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                  <tr>
                    <th className="py-2 px-3">ใบงาน / ทะเบียน</th>
                    <th className="py-2 px-3">รหัสสี / ชื่อสี</th>
                    <th className="py-2 px-3">ชิ้นส่วน</th>
                    <th className="py-2 px-3 text-right">ปริมาณรวม (ml)</th>
                    <th className="py-2 px-3 text-right">ต้นทุนสี</th>
                    <th className="py-2 px-3">ผลเทียบเฉด</th>
                    <th className="py-2 px-3 text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paintUsageState.data.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2 px-3">{u.jobNumber} · {u.plateNumber}</td>
                      <td className="py-2 px-3">{u.paintCode} ({u.colorName})</td>
                      <td className="py-2 px-3">{u.panelsPainted}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{u.primerMl + u.baseMl + u.clearMl + u.thinnerMl + u.hardenerMl} ml</td>
                      <td className="py-2 px-3 text-right tabular-nums">{formatTHB(u.materialCostSatang)}</td>
                      <td className="py-2 px-3">{u.shadeCheckResult === 'pass' ? 'ผ่านตรงเฉด' : 'ปรับเฉด'}</td>
                      <td className="py-2 px-3 text-right">
                        {can('paint_work', 'delete') && (
                          <button
                            type="button"
                            onClick={() => void handleDeletePaintUsage(u)}
                            className="inline-flex items-center gap-1 rounded border border-red-200 dark:border-red-900/50 px-2 py-0.5 text-[11px] font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-3 w-3" /> ลบ
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Paint Formulas */}
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <h3 className="text-sm font-semibold">คลังสูตรผสมสีรถยนต์ ({paintFormulasState.data.length})</h3>
          {paintFormulasState.data.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">ยังไม่มีสูตรผสมสีที่บันทึกไว้</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {paintFormulasState.data.map((f) => (
                <div key={f.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
                  <div className="font-bold text-[#2563EB]">{f.paintCode} · {f.colorName}</div>
                  <div>{f.brand} {f.model} ({f.paintType})</div>
                  <div className="text-slate-500">ยี่ห้อสี: {f.paintBrand} · อัตราส่วน: {f.baseMix} / เคลียร์ {f.clearCoatMix}</div>
                  <div className="tabular-nums font-medium">ต้นทุน/ลิตร: {formatTHB(f.costPerLiterSatang)}</div>
                  {(can('paint_work', 'edit') || can('paint_work', 'delete')) && (
                    <div className="flex justify-end gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {can('paint_work', 'edit') && (
                        <button
                          type="button"
                          onClick={() => openEditPaintFormula(f)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] font-medium hover:border-[#2563EB] hover:text-[#2563EB]"
                        >
                          <Edit3 className="h-3 w-3" /> แก้ไข
                        </button>
                      )}
                      {can('paint_work', 'delete') && (
                        <button
                          type="button"
                          onClick={() => void handleDeletePaintFormula(f)}
                          className="inline-flex items-center gap-1 rounded border border-red-200 dark:border-red-900/50 px-2 py-0.5 text-[11px] font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-3 w-3" /> ลบ
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {formulaModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
              <h3 className="text-base font-bold mb-3">{editingFormulaId ? 'แก้ไขสูตรผสมสี' : 'เพิ่มสูตรผสมสีมาตรฐาน'}</h3>
              <form onSubmit={handleSavePaintFormula} className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <input placeholder="ยี่ห้อรถ *" value={formulaForm.brand} onChange={(e) => setFormulaForm({ ...formulaForm, brand: e.target.value })} required className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  <input placeholder="รุ่นรถ" value={formulaForm.model} onChange={(e) => setFormulaForm({ ...formulaForm, model: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  <input placeholder="รหัสสี (Paint Code) *" value={formulaForm.paintCode} onChange={(e) => setFormulaForm({ ...formulaForm, paintCode: e.target.value })} required className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  <input placeholder="ชื่อสี *" value={formulaForm.colorName} onChange={(e) => setFormulaForm({ ...formulaForm, colorName: e.target.value })} required className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  <input placeholder="สูตรสีจริง" value={formulaForm.baseMix} onChange={(e) => setFormulaForm({ ...formulaForm, baseMix: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  <input type="number" placeholder="ต้นทุน/ลิตร (บาท)" value={formulaForm.costPerLiterBaht} onChange={(e) => setFormulaForm({ ...formulaForm, costPerLiterBaht: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setFormulaModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
                  <button type="submit" disabled={savingFormula} className="rounded-lg bg-[#2563EB] px-4 py-2 text-white disabled:opacity-50">
                    {savingFormula ? 'กำลังบันทึก...' : 'บันทึก'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {usageModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
              <h3 className="text-base font-bold mb-3">บันทึกการใช้สีต่อใบงาน</h3>
              <form onSubmit={handleSavePaintUsage} className="space-y-3 text-xs">
                <select value={usageForm.jobId} onChange={(e) => setUsageForm({ ...usageForm, jobId: e.target.value })} required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                  <option value="">-- เลือกใบสั่งซ่อม --</option>
                  {jobsState.data.map((j) => (
                    <option key={j.id} value={j.id}>{j.jobNumber} · {j.plateNumber}</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-3">
                  <input placeholder="รหัสสี" value={usageForm.paintCode} onChange={(e) => setUsageForm({ ...usageForm, paintCode: e.target.value })} required className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  <input placeholder="ชื่อสี" value={usageForm.colorName} onChange={(e) => setUsageForm({ ...usageForm, colorName: e.target.value })} required className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  <input placeholder="ชิ้นส่วนที่พ่น" value={usageForm.panelsPainted} onChange={(e) => setUsageForm({ ...usageForm, panelsPainted: e.target.value })} required className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  <input type="number" placeholder="ต้นทุนสี (บาท)" value={usageForm.materialCostBaht} onChange={(e) => setUsageForm({ ...usageForm, materialCostBaht: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  <input type="number" placeholder="สีจริง (ml)" value={usageForm.baseMl} onChange={(e) => setUsageForm({ ...usageForm, baseMl: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  <input type="number" placeholder="เคลียร์ (ml)" value={usageForm.clearMl} onChange={(e) => setUsageForm({ ...usageForm, clearMl: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setUsageModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
                  <button type="submit" disabled={savingUsage} className="rounded-lg bg-[#2563EB] px-4 py-2 text-white disabled:opacity-50">
                    {savingUsage ? 'กำลังบันทึก...' : 'บันทึก'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 5. Technician Tasks (My Tasks & Manager Workload)
  return (
    <div className="space-y-4">
      <div className="text-xs text-slate-500">
        รายการงานช่างทั้งหมด ({tasksState.data.length} งาน) · บันทึกเวลาทำงานจริงและคำนวณต้นทุนค่าแรงเข้าใบงานอัตโนมัติ
      </div>
      {tasksState.data.length === 0 ? (
        <EmptyState
          title="ยังไม่มีงานที่มอบหมายให้ช่าง"
          description="ไปที่เมนู ใบสั่งซ่อม แล้วกด '+ มอบหมายช่าง' เพื่อสร้างงานย่อยและจับเวลาทำงานจริง"
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {tasksState.data.map((t) => (
            <div key={t.id} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-bold text-[#2563EB]">{t.jobNumber} · {t.plateNumber}</span>
                <span className="font-semibold text-[#F59E0B]">{t.taskState}</span>
              </div>
              <div className="text-sm font-bold">{t.title}</div>
              <div className="text-xs text-slate-500">
                ผู้รับผิดชอบ: {t.assigneeName} · มาตรฐาน {t.standardMinutes} นาที · ทำจริง {t.actualMinutes} นาที
              </div>
              {t.issueNote && (
                <div className="text-xs text-[#EF4444]">ปัญหาที่พบ: {t.issueNote}</div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <div className="flex flex-wrap gap-1.5">
                  {t.taskState === 'assigned' && (
                    <button onClick={() => void handleTaskAction(t, 'accept')} className="rounded bg-[#2563EB] px-2.5 py-1 text-white">รับงาน</button>
                  )}
                  {(t.taskState === 'accepted' || t.taskState === 'paused') && (
                    <button onClick={() => void handleTaskAction(t, 'start')} className="inline-flex items-center gap-1 rounded bg-[#22C55E] px-2.5 py-1 text-white">
                      <Play className="h-3 w-3" /> {t.taskState === 'paused' ? 'ทำต่อ' : 'เริ่มงาน'}
                    </button>
                  )}
                  {t.taskState === 'in_progress' && (
                    <button onClick={() => void handleTaskAction(t, 'pause')} className="inline-flex items-center gap-1 rounded bg-[#F59E0B] px-2.5 py-1 text-slate-950">
                      <Pause className="h-3 w-3" /> พักงาน
                    </button>
                  )}
                  {t.taskState !== 'completed' && (
                    <>
                      <button onClick={() => void handleTaskAction(t, 'complete')} className="inline-flex items-center gap-1 rounded border border-[#22C55E] px-2.5 py-1 text-[#22C55E]">
                        <CheckCircle2 className="h-3 w-3" /> เสร็จสิ้น
                      </button>
                      <button onClick={() => void handleTaskAction(t, 'issue')} className="rounded border border-[#EF4444] px-2.5 py-1 text-[#EF4444]">
                        แจ้งปัญหา
                      </button>
                    </>
                  )}
                </div>
                {(can('technician_tasks', 'edit') || can('technician_tasks', 'delete')) && (
                  <div className="flex items-center gap-1.5">
                    {can('technician_tasks', 'edit') && (
                      <button
                        type="button"
                        onClick={() => {
                          const parentJob = jobsState.data.find((j) => j.id === t.jobId);
                          if (!parentJob) return;
                          setEditingTaskId(t.id);
                          setTaskTitle(t.title);
                          setTaskDept(t.department);
                          setTaskMinutes(t.standardMinutes);
                          const matchedEmp = employeesState.data.find(
                            (e) => e.userId === t.assigneeId || e.id === t.assigneeId,
                          );
                          setTaskAssigneeId(matchedEmp?.id || '');
                          setTaskModalJob(parentJob);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium hover:border-[#2563EB] hover:text-[#2563EB]"
                      >
                        <Edit3 className="h-3 w-3" /> แก้ไข
                      </button>
                    )}
                    {can('technician_tasks', 'delete') && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteTask(t)}
                        className="inline-flex items-center gap-1 rounded border border-red-200 dark:border-red-900/50 px-2 py-1 text-[11px] font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3 w-3" /> ลบ
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
