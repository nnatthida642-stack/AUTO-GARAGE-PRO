import React, { useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import {
  CheckSquare, KeyRound, Award, AlertTriangle, Printer, Star, RotateCcw, ShieldCheck, Edit3, Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useFirestoreCollection } from '../hooks/useFirestoreCollection';
import { DEFAULT_BRANCH_ID, DEFAULT_ORG_ID, QC_BODY_PAINT_ITEMS, QC_MECHANICAL_ITEMS } from '../lib/constants';
import { formatThaiDate, normalizeThaiSearch, todayBangkokISO } from '../lib/formatters';
import {
  createAuditDoc,
  generateDocumentNumber,
  makeDocId,
  softDeleteAuditDoc,
  transitionJobWorkflow,
  updateAuditDoc,
} from '../services/firestoreService';
import type {
  Invoice,
  JobOrder,
  QCInspection,
  VehicleDelivery,
  Warranty,
} from '../types/garage';
import { EmptyState, ErrorState, LoadingState } from '../components/common/StateViews';
import { SignaturePad } from '../components/common/SignaturePad';
import { A4DocumentModal, type A4DocumentPayload } from '../components/common/A4DocumentModal';

type QcDeliveryMode = 'qc' | 'deliveries' | 'warranties';

interface ReworkOrder {
  id: string;
  organizationId: string;
  branchId: string;
  status: string;
  isDeleted: boolean;
  createdAt: unknown;
  createdBy: string;
  updatedAt: unknown;
  updatedBy: string;
  reworkNumber: string;
  jobId: string;
  jobNumber: string;
  plateNumber: string;
  qcId: string;
  failedItems: string[];
  reason: string;
}

export const QcDeliveryWarrantyModule: React.FC<{ mode: QcDeliveryMode }> = ({ mode }) => {
  const { userProfile, activeBranchId, settings, can } = useAuth();
  const orgId = userProfile?.organizationId || DEFAULT_ORG_ID;
  const branchId = !activeBranchId || activeBranchId === 'all' ? DEFAULT_BRANCH_ID : activeBranchId;
  const calendar = settings?.dateCalendar || 'BE';

  const jobsState = useFirestoreCollection<JobOrder>('job_orders', { realtime: true });
  const qcState = useFirestoreCollection<QCInspection>('qc_inspections', { realtime: true });
  const reworkState = useFirestoreCollection<ReworkOrder>('rework_orders', { realtime: true });
  const deliveriesState = useFirestoreCollection<VehicleDelivery>('vehicle_deliveries', { realtime: true });
  const warrantiesState = useFirestoreCollection<Warranty>('warranties', { realtime: true });
  const invoicesState = useFirestoreCollection<Invoice>('invoices');

  const [a4Doc, setA4Doc] = useState<A4DocumentPayload | null>(null);
  const [search, setSearch] = useState('');

  // QC Modal State
  const [qcModalOpen, setQcModalOpen] = useState(false);
  const [editingQcId, setEditingQcId] = useState<string | null>(null);
  const [savingQc, setSavingQc] = useState(false);
  const [qcJobId, setQcJobId] = useState('');
  const [qcType, setQcType] = useState<'body_paint' | 'mechanical'>('body_paint');
  const [qcResults, setQcResults] = useState<Record<string, 'pass' | 'fail' | 'na'>>({});
  const [qcNotes, setQcNotes] = useState<Record<string, string>>({});
  const [roadTestNote, setRoadTestNote] = useState('');
  const [inspectorSignature, setInspectorSignature] = useState('');

  // Delivery Modal State
  const [delModalOpen, setDelModalOpen] = useState(false);
  const [editingDelId, setEditingDelId] = useState<string | null>(null);
  const [savingDel, setSavingDel] = useState(false);
  const [delJobId, setDelJobId] = useState('');
  const [mileageOut, setMileageOut] = useState(0);
  const [receivedByName, setReceivedByName] = useState('');
  const [insuranceCreditApproved, setInsuranceCreditApproved] = useState(false);
  const [satisfactionScore, setSatisfactionScore] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [warrantyMonths, setWarrantyMonths] = useState(settings?.defaultWarrantyMonths || 6);
  const [customerSignature, setCustomerSignature] = useState('');
  const [reworkingWarrantyId, setReworkingWarrantyId] = useState<string | null>(null);

  const openQcForm = (type: 'body_paint' | 'mechanical' = 'body_paint', preselectJobId = '') => {
    const baseItems = type === 'body_paint' ? QC_BODY_PAINT_ITEMS : QC_MECHANICAL_ITEMS;
    const init: Record<string, 'pass' | 'fail' | 'na'> = {};
    for (const item of baseItems) init[item.key] = 'pass';
    setEditingQcId(null);
    setQcType(type);
    setQcResults(init);
    setQcNotes({});
    setRoadTestNote('');
    setInspectorSignature('');
    setQcJobId(preselectJobId);
    setQcModalOpen(true);
  };

  const openEditQc = (q: QCInspection) => {
    setEditingQcId(q.id);
    setQcType(q.inspectionType);
    const resMap: Record<string, 'pass' | 'fail' | 'na'> = {};
    const noteMap: Record<string, string> = {};
    for (const it of q.items || []) {
      resMap[it.key] = it.result;
      noteMap[it.key] = it.note || '';
    }
    setQcResults(resMap);
    setQcNotes(noteMap);
    setRoadTestNote(q.roadTestNote || '');
    setInspectorSignature(q.inspectorSignature || '');
    setQcJobId(q.jobId);
    setQcModalOpen(true);
  };

  const handleSaveQc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingQc) return;
    const job = jobsState.data.find((j) => j.id === qcJobId);
    if (!job) {
      await Swal.fire({ icon: 'warning', title: 'กรุณาเลือกใบงานที่ต้องการตรวจ QC' });
      return;
    }

    if (!editingQcId) {
      const existingPassed = qcState.data.find(
        (q) => q.jobId === job.id && q.inspectionType === qcType && q.overallPassed,
      );
      if (existingPassed) {
        const confirmDup = await Swal.fire({
          icon: 'warning',
          title: 'ใบงานนี้ผ่านการตรวจ QC ประเภทนี้แล้ว',
          text: `${job.jobNumber} (${job.plateNumber}) ผ่านการตรวจแล้ว ต้องการตรวจ QC เพิ่มอีกครั้งหรือไม่?`,
          showCancelButton: true,
          confirmButtonText: 'บันทึกตรวจเพิ่ม',
          cancelButtonText: 'ยกเลิก',
        });
        if (!confirmDup.isConfirmed) return;
      }
    }

    setSavingQc(true);
    try {
    const baseItems = qcType === 'body_paint' ? QC_BODY_PAINT_ITEMS : QC_MECHANICAL_ITEMS;
    const items = baseItems.map((it) => ({
      key: it.key,
      label: it.label,
      result: qcResults[it.key] || 'pass',
      note: qcNotes[it.key] || '',
    }));
    const failed = items.filter((i) => i.result === 'fail');
    const overallPassed = failed.length === 0;

    if (editingQcId) {
      await updateAuditDoc('qc_inspections', editingQcId, userProfile.id, {
        items,
        overallPassed,
        roadTestNote,
        inspectorSignature,
        status: overallPassed ? 'passed' : 'failed',
      });
      await updateAuditDoc('job_orders', job.id, userProfile.id, { qcPassed: overallPassed });
      setQcModalOpen(false);
      setEditingQcId(null);
      await Swal.fire({ icon: 'success', title: 'แก้ไขผลตรวจ QC สำเร็จ', timer: 1400, showConfirmButton: false });
      return;
    }

    const qcId = makeDocId('qc');
    await createAuditDoc(
      'qc_inspections',
      qcId,
      orgId,
      branchId,
      userProfile.id,
      {
        jobId: job.id,
        jobNumber: job.jobNumber,
        plateNumber: job.plateNumber,
        inspectionType: qcType,
        inspectorId: userProfile.id,
        inspectorName: userProfile.displayName,
        items,
        overallPassed,
        roadTestNote,
        inspectorSignature,
      },
      overallPassed ? 'passed' : 'failed',
    );

    if (overallPassed) {
      await updateAuditDoc('job_orders', job.id, userProfile.id, { qcPassed: true });
      await transitionJobWorkflow({
        job: { ...job, qcPassed: true },
        nextStep: 'washing',
        userId: userProfile.id,
        userName: userProfile.displayName,
        note: `ผ่านการตรวจ QC (${qcType === 'body_paint' ? 'งานเคาะ/สี' : 'เครื่องยนต์'})`,
      });
      await Swal.fire({
        icon: 'success',
        title: 'ผ่านการตรวจ QC',
        text: `ใบงาน ${job.jobNumber} ปลดล็อกขั้นตอนส่งมอบเรียบร้อยแล้ว`,
        timer: 1800,
        showConfirmButton: false,
      });
    } else {
      const reworkId = makeDocId('rw');
      const reworkNumber = await generateDocumentNumber(orgId, branchId, userProfile.id, 'RW');
      await createAuditDoc(
        'rework_orders',
        reworkId,
        orgId,
        branchId,
        userProfile.id,
        {
          reworkNumber,
          jobId: job.id,
          jobNumber: job.jobNumber,
          plateNumber: job.plateNumber,
          qcId,
          failedItems: failed.map((f) => f.label),
          reason: failed.map((f) => `${f.label}${f.note ? `: ${f.note}` : ''}`).join(', '),
        },
        'open',
      );
      await updateAuditDoc('job_orders', job.id, userProfile.id, { qcPassed: false });
      await transitionJobWorkflow({
        job,
        nextStep: 'rework',
        userId: userProfile.id,
        userName: userProfile.displayName,
        note: `ไม่ผ่าน QC ส่งแก้ไขงาน (${reworkNumber})`,
      });
      await Swal.fire({
        icon: 'warning',
        title: 'ไม่ผ่านการตรวจ QC — สร้างใบแก้ไขงานแล้ว',
        text: `สร้างใบ Rework ${reworkNumber} และย้ายใบงานไปขั้นตอนแก้ไขงาน`,
      });
    }
    setQcModalOpen(false);
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'บันทึกผลตรวจ QC ไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setSavingQc(false);
    }
  };

  const handleDeleteQc = async (q: QCInspection) => {
    if (!userProfile) return;
    const res = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบประวัติตรวจ QC ${q.jobNumber}?`,
      text: `ทะเบียน ${q.plateNumber}`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบรายการ',
      cancelButtonText: 'ยกเลิก',
    });
    if (!res.isConfirmed) return;
    try {
      await softDeleteAuditDoc('qc_inspections', q.id, orgId, branchId, userProfile.id, `ลบประวัติ QC ${q.jobNumber}`);
      await Swal.fire({ icon: 'success', title: 'ลบรายการเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ลบรายการไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  const selectedDeliveryJob = useMemo(
    () => jobsState.data.find((j) => j.id === delJobId) || null,
    [jobsState.data, delJobId],
  );

  const selectedJobInvoiceStatus = useMemo(() => {
    if (!selectedDeliveryJob) return { hasUnpaid: false, unpaidTotal: 0 };
    const jobInvoices = invoicesState.data.filter((inv) => inv.jobId === selectedDeliveryJob.id && inv.paymentStatus !== 'voided');
    const unpaidTotal = jobInvoices.reduce((s, inv) => s + Number(inv.balanceDueSatang || 0), 0);
    return {
      hasUnpaid: unpaidTotal > 0,
      unpaidTotal,
    };
  }, [invoicesState.data, selectedDeliveryJob]);

  const openEditDelivery = (d: VehicleDelivery) => {
    setEditingDelId(d.id);
    setDelJobId(d.jobId);
    setMileageOut(d.mileageOut || 0);
    setReceivedByName(d.receivedByName || d.customerName);
    setInsuranceCreditApproved(Boolean(d.insuranceCreditApproved));
    setSatisfactionScore(d.satisfactionScore || 5);
    setFeedbackComment(d.feedbackComment || '');
    setWarrantyMonths(d.warrantyMonths || settings?.defaultWarrantyMonths || 6);
    setCustomerSignature(d.customerSignature || '');
    setDelModalOpen(true);
  };

  const handleSaveDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingDel) return;

    if (editingDelId) {
      setSavingDel(true);
      try {
        await updateAuditDoc('vehicle_deliveries', editingDelId, userProfile.id, {
          mileageOut,
          receivedByName,
          insuranceCreditApproved,
          satisfactionScore,
          feedbackComment,
          warrantyMonths,
          customerSignature,
        });
        setDelModalOpen(false);
        setEditingDelId(null);
        await Swal.fire({ icon: 'success', title: 'แก้ไขใบส่งมอบรถสำเร็จ', timer: 1400, showConfirmButton: false });
      } catch (err) {
        await Swal.fire({
          icon: 'error',
          title: 'แก้ไขใบส่งมอบรถไม่สำเร็จ',
          text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
        });
      } finally {
        setSavingDel(false);
      }
      return;
    }

    if (!selectedDeliveryJob) return;

    const alreadyDelivered = deliveriesState.data.find((d) => d.jobId === selectedDeliveryJob.id);
    if (alreadyDelivered) {
      await Swal.fire({
        icon: 'warning',
        title: 'ใบงานนี้บันทึกการส่งมอบรถแล้ว',
        text: `เลขที่ส่งมอบ ${alreadyDelivered.deliveryNumber} (${alreadyDelivered.plateNumber})`,
      });
      return;
    }

    if (!selectedDeliveryJob.qcPassed) {
      await Swal.fire({
        icon: 'error',
        title: 'ยังไม่ผ่าน QC',
        text: 'กรุณาบันทึกการตรวจ QC ให้ผ่านก่อนดำเนินการส่งมอบรถ',
      });
      return;
    }

    if (selectedJobInvoiceStatus.hasUnpaid && !insuranceCreditApproved) {
      await Swal.fire({
        icon: 'warning',
        title: 'มียอดค้างชำระในใบแจ้งหนี้',
        text: 'กรุณารับชำระเงินให้ครบก่อนส่งมอบ หรือติ๊กอนุมัติเครดิตบริษัทประกันภัย',
      });
      return;
    }

    setSavingDel(true);
    try {
      const delId = makeDocId('del');
      const deliveryNumber = await generateDocumentNumber(orgId, branchId, userProfile.id, 'DEL');
      const deliveryAt = new Date().toISOString();

      await createAuditDoc(
        'vehicle_deliveries',
        delId,
        orgId,
        branchId,
        userProfile.id,
        {
          deliveryNumber,
          jobId: selectedDeliveryJob.id,
          jobNumber: selectedDeliveryJob.jobNumber,
          customerId: selectedDeliveryJob.customerId,
          customerName: selectedDeliveryJob.customerName,
          vehicleId: selectedDeliveryJob.vehicleId,
          plateNumber: selectedDeliveryJob.plateNumber,
          deliveryAt,
          mileageOut,
          deliveredByName: userProfile.displayName,
          receivedByName: receivedByName || selectedDeliveryJob.customerName,
          paymentCleared: !selectedJobInvoiceStatus.hasUnpaid,
          insuranceCreditApproved,
          customerSignature,
          satisfactionScore,
          feedbackComment,
          warrantyMonths,
        },
        'delivered',
      );

      // Record customer satisfaction feedback
      await createAuditDoc(
        'customer_feedback',
        makeDocId('fb'),
        orgId,
        branchId,
        userProfile.id,
        {
          jobId: selectedDeliveryJob.id,
          jobNumber: selectedDeliveryJob.jobNumber,
          customerId: selectedDeliveryJob.customerId,
          customerName: selectedDeliveryJob.customerName,
          plateNumber: selectedDeliveryJob.plateNumber,
          score: satisfactionScore,
          comment: feedbackComment,
        },
        'submitted',
      );

      // Auto-issue warranty certificate
      const startDate = todayBangkokISO();
      const exp = new Date();
      exp.setMonth(exp.getMonth() + Number(warrantyMonths || 6));
      const expiryDate = exp.toISOString().slice(0, 10);
      const warNumber = await generateDocumentNumber(orgId, branchId, userProfile.id, 'WAR');

      await createAuditDoc(
        'warranties',
        makeDocId('war'),
        orgId,
        branchId,
        userProfile.id,
        {
          warrantyNumber: warNumber,
          jobId: selectedDeliveryJob.id,
          jobNumber: selectedDeliveryJob.jobNumber,
          customerId: selectedDeliveryJob.customerId,
          customerName: selectedDeliveryJob.customerName,
          vehicleId: selectedDeliveryJob.vehicleId,
          plateNumber: selectedDeliveryJob.plateNumber,
          workCategory:
            selectedDeliveryJob.repairType === 'body_paint'
              ? 'งานเคาะตัวถังและพ่นสี'
              : selectedDeliveryJob.repairType === 'insurance'
              ? 'งานซ่อมเคลมประกันภัย'
              : 'งานซ่อมเครื่องยนต์และบำรุงรักษา',
          startDate,
          expiryDate,
          coverageTerms: `รับประกันคุณภาพงานซ่อมและสี ${warrantyMonths} เดือน นับจากวันส่งมอบ (ไม่รวมความเสียหายจากอุบัติเหตุใหม่)`,
          claimCount: 0,
        },
        'active',
      );

      await transitionJobWorkflow({
        job: selectedDeliveryJob,
        nextStep: 'delivered',
        userId: userProfile.id,
        userName: userProfile.displayName,
        note: `ส่งมอบรถเรียบร้อย (${deliveryNumber}) · ออกใบรับประกัน ${warNumber}`,
      });

      setDelModalOpen(false);
      await Swal.fire({
        icon: 'success',
        title: 'ส่งมอบรถและออกใบรับประกันสำเร็จ',
        text: `เลขที่ส่งมอบ ${deliveryNumber} · ใบรับประกัน ${warNumber}`,
      });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ส่งมอบรถไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setSavingDel(false);
    }
  };

  const handleDeleteDelivery = async (d: VehicleDelivery) => {
    if (!userProfile) return;
    const res = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบใบส่งมอบ ${d.deliveryNumber}?`,
      text: `${d.plateNumber} · ${d.customerName}`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบรายการ',
      cancelButtonText: 'ยกเลิก',
    });
    if (!res.isConfirmed) return;
    try {
      await softDeleteAuditDoc('vehicle_deliveries', d.id, orgId, branchId, userProfile.id, `ลบใบส่งมอบ ${d.deliveryNumber}`);
      await Swal.fire({ icon: 'success', title: 'ลบใบส่งมอบเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ลบใบส่งมอบไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  const handleOpenWarrantyRework = async (w: Warranty) => {
    if (!userProfile || reworkingWarrantyId) return;
    const existingRework = jobsState.data.find(
      (j) => j.parentJobId === w.jobId && j.isRework && j.status !== 'closed',
    );
    if (existingRework) {
      const confirmDup = await Swal.fire({
        icon: 'warning',
        title: 'พบใบงานเคลมรับประกันที่กำลังเปิดอยู่แล้ว',
        text: `ใบงาน ${existingRework.jobNumber} (${existingRework.plateNumber}) ยังไม่ปิดงาน ต้องการเปิดใบงานเพิ่มหรือไม่?`,
        showCancelButton: true,
        confirmButtonText: 'เปิดใบงานเพิ่ม',
        cancelButtonText: 'ยกเลิก',
      });
      if (!confirmDup.isConfirmed) return;
    } else {
      const confirm = await Swal.fire({
        icon: 'question',
        title: 'เปิดใบงานเคลมรับประกันงานซ่อม?',
        text: `อ้างอิงใบรับประกัน ${w.warrantyNumber} (${w.plateNumber})`,
        showCancelButton: true,
        confirmButtonText: 'เปิดใบงานแก้ไข',
        cancelButtonText: 'ยกเลิก',
      });
      if (!confirm.isConfirmed) return;
    }

    setReworkingWarrantyId(w.id);
    try {
      const jobId = makeDocId('job');
      const jobNumber = await generateDocumentNumber(orgId, branchId, userProfile.id, 'RWJ');
      await createAuditDoc(
        'job_orders',
        jobId,
        orgId,
        branchId,
        userProfile.id,
        {
          jobNumber,
          customerId: w.customerId,
          customerName: w.customerName,
          vehicleId: w.vehicleId,
          plateNumber: w.plateNumber,
          vehicleSummary: w.workCategory,
          repairType: 'body_paint',
          urgency: 'high',
          workflowStep: 'rework',
          completedSteps: ['checkin', 'rework'],
          progressPercent: 25,
          startDate: todayBangkokISO(),
          dueDate: todayBangkokISO(),
          standardHours: 4,
          actualHours: 0,
          estimatedRevenueSatang: 0,
          actualRevenueSatang: 0,
          estimatedCostSatang: 0,
          partsCostSatang: 0,
          paintCostSatang: 0,
          laborCostSatang: 0,
          subcontractCostSatang: 0,
          reworkCostSatang: 0,
          qcPassed: false,
          isRework: true,
          parentJobId: w.jobId,
          repairSummary: `งานเคลมรับประกัน ${w.warrantyNumber} (อ้างอิง ${w.jobNumber})`,
        },
        'active',
      );
      await updateAuditDoc('warranties', w.id, userProfile.id, {
        claimCount: Number(w.claimCount || 0) + 1,
      });
      await Swal.fire({
        icon: 'success',
        title: 'เปิดใบงานเคลมรับประกันแล้ว',
        text: `เลขที่ใบงานใหม่: ${jobNumber}`,
      });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'เปิดใบงานเคลมไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setReworkingWarrantyId(null);
    }
  };

  const handleDeleteWarranty = async (w: Warranty) => {
    if (!userProfile) return;
    const res = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบใบรับประกัน ${w.warrantyNumber}?`,
      text: `${w.plateNumber} · ${w.customerName}`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบใบรับประกัน',
      cancelButtonText: 'ยกเลิก',
    });
    if (!res.isConfirmed) return;
    try {
      await softDeleteAuditDoc('warranties', w.id, orgId, branchId, userProfile.id, `ลบใบรับประกัน ${w.warrantyNumber}`);
      await Swal.fire({ icon: 'success', title: 'ลบใบรับประกันเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ลบใบรับประกันไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  const printDeliveryDoc = (del: VehicleDelivery) => {
    setA4Doc({
      docTitle: 'ใบส่งมอบรถยนต์และรับประกันงานซ่อม',
      docNumber: del.deliveryNumber,
      docDate: del.deliveryAt,
      customerName: del.receivedByName || del.customerName,
      vehiclePlate: del.plateNumber,
      vehicleSummary: `อ้างอิงใบงาน ${del.jobNumber}`,
      mileage: del.mileageOut,
      items: [
        {
          code: del.jobNumber,
          description: `ส่งมอบรถยนต์หลังซ่อมและผ่านการตรวจสอบคุณภาพ QC (รับประกัน ${del.warrantyMonths} เดือน)`,
          qty: 1,
          unit: 'คัน',
          unitPriceSatang: 0,
          totalSatang: 0,
        },
      ],
      subtotalSatang: 0,
      discountSatang: 0,
      vatRate: 0,
      vatSatang: 0,
      grandTotalSatang: 0,
      notes: del.feedbackComment || `คะแนนความพึงพอใจ: ${del.satisfactionScore}/5`,
      customerSignature: del.customerSignature,
      referenceCollection: 'vehicle_deliveries',
      referenceId: del.id,
    });
  };

  if (jobsState.loading || qcState.loading || deliveriesState.loading || warrantiesState.loading) {
    return <LoadingState />;
  }
  if (qcState.error || deliveriesState.error || warrantiesState.error) {
    return <ErrorState message={qcState.error || deliveriesState.error || warrantiesState.error || 'เกิดข้อผิดพลาด'} />;
  }

  // ---------------- QC VIEW ----------------
  if (mode === 'qc') {
    const filtered = qcState.data.filter((q) => {
      if (!search.trim()) return true;
      return normalizeThaiSearch(q.jobNumber, q.plateNumber, q.inspectorName).includes(normalizeThaiSearch(search));
    });

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">ตรวจสอบคุณภาพหลังซ่อม (QC)</h2>
            <p className="text-xs text-slate-500">ตรวจสอบสี/ตัวถัง 10 รายการ และเครื่องยนต์/ทดลองขับ 7 รายการ พร้อมปลดล็อกส่งมอบ</p>
          </div>
          <div className="flex items-center gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาเลขใบงาน / ทะเบียน..."
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            />
            {can('qc', 'create') && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => openQcForm('body_paint')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap"
                >
                  <CheckSquare className="h-4 w-4" />
                  ตรวจ QC สีและตัวถัง
                </button>
                <button
                  onClick={() => openQcForm('mechanical')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium whitespace-nowrap"
                >
                  ตรวจ QC เครื่องยนต์
                </button>
              </div>
            )}
          </div>
        </div>

        {reworkState.data.filter((r) => r.status === 'open').length > 0 && (
          <div className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#EF4444]">
              <AlertTriangle className="h-4 w-4" />
              ใบงานแก้ไข (Rework) ที่กำลังดำเนินการ ({reworkState.data.filter((r) => r.status === 'open').length})
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {reworkState.data
                .filter((r) => r.status === 'open')
                .map((rw) => (
                  <div key={rw.id} className="rounded-lg bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/40 p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold">{rw.reworkNumber} · {rw.plateNumber} ({rw.jobNumber})</div>
                      <div className="text-slate-500 mt-0.5">{rw.reason}</div>
                    </div>
                    <button
                      onClick={async () => {
                        if (!userProfile) return;
                        await updateAuditDoc('rework_orders', rw.id, userProfile.id, { status: 'resolved' });
                        openQcForm('body_paint', rw.jobId);
                      }}
                      className="rounded-lg bg-[#2563EB] px-2.5 py-1.5 text-white text-[11px] font-medium whitespace-nowrap"
                    >
                      ตรวจ QC ซ้ำ
                    </button>
                  </div>
                ))}
            </div>
          </div>
        )}

        {filtered.length === 0 ? (
          <EmptyState
            title="ยังไม่มีประวัติการตรวจ QC"
            description="บันทึกการตรวจ QC เมื่อช่างประกอบชิ้นส่วนและทำสีเสร็จ เพื่อปลดล็อกขั้นตอนส่งมอบรถ"
            actionLabel={can('qc', 'create') ? 'บันทึกตรวจ QC ใหม่' : undefined}
            onAction={() => openQcForm('body_paint')}
          />
        ) : (
          <div className="overflow-x-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="py-3 px-4 text-left font-semibold">เลขที่ใบงาน</th>
                  <th className="py-3 px-4 text-left font-semibold">ทะเบียน</th>
                  <th className="py-3 px-4 text-left font-semibold">ประเภทตรวจ</th>
                  <th className="py-3 px-4 text-left font-semibold">ผู้ตรวจสอบ</th>
                  <th className="py-3 px-4 text-left font-semibold">ผลตรวจ</th>
                  <th className="py-3 px-4 text-left font-semibold">บันทึกทดลองขับ / หมายเหตุ</th>
                  <th className="py-3 px-4 text-left font-semibold">วันที่ตรวจ</th>
                  <th className="py-3 px-4 text-right font-semibold">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((q) => (
                  <tr key={q.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono font-semibold text-[#2563EB]">{q.jobNumber}</td>
                    <td className="py-3 px-4 font-medium">{q.plateNumber}</td>
                    <td className="py-3 px-4">
                      {q.inspectionType === 'body_paint' ? 'งานเคาะตัวถังและพ่นสี (10 ข้อ)' : 'งานเครื่องยนต์/ช่วงล่าง (7 ข้อ)'}
                    </td>
                    <td className="py-3 px-4">{q.inspectorName}</td>
                    <td className="py-3 px-4">
                      <span className={`font-semibold ${q.overallPassed ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                        {q.overallPassed ? 'ผ่านมาตรฐาน QC' : 'ไม่ผ่าน (เปิดใบแก้ไข)'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-500 max-w-xs truncate">{q.roadTestNote || '-'}</td>
                    <td className="py-3 px-4 text-slate-500">{formatThaiDate(q.createdAt as string, calendar, true)}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {can('qc', 'edit') && (
                          <button
                            type="button"
                            onClick={() => openEditQc(q)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#2563EB] hover:text-[#2563EB]"
                          >
                            <Edit3 className="h-3 w-3" /> แก้ไข
                          </button>
                        )}
                        {can('qc', 'delete') && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteQc(q)}
                            className="inline-flex items-center gap-1 rounded border border-red-200 dark:border-red-900/50 px-2 py-1 text-[11px] font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-3 w-3" /> ลบ
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {qcModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
            <form onSubmit={handleSaveQc} className="w-full max-w-2xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 my-auto max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">
                  {editingQcId ? 'แก้ไขผลตรวจ QC' : 'บันทึกตรวจสอบคุณภาพ QC'} ({qcType === 'body_paint' ? 'งานตัวถังและสี' : 'งานเครื่องยนต์'})
                </h3>
                <button type="button" onClick={() => setQcModalOpen(false)} className="text-xs text-slate-500">ปิด</button>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">เลือกใบสั่งซ่อม</label>
                <select
                  required
                  disabled={Boolean(editingQcId)}
                  value={qcJobId}
                  onChange={(e) => setQcJobId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs disabled:opacity-60"
                >
                  <option value="">-- เลือกใบงาน --</option>
                  {jobsState.data
                    .filter((j) => Boolean(editingQcId) || j.status !== 'closed')
                    .map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.jobNumber} · {j.plateNumber} · {j.customerName}
                      </option>
                    ))}
                </select>
              </div>

              <div className="space-y-2 border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                {(qcType === 'body_paint' ? QC_BODY_PAINT_ITEMS : QC_MECHANICAL_ITEMS).map((item) => (
                  <div key={item.key} className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 py-1.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-xs">
                    <div className="sm:col-span-5 font-medium">{item.label}</div>
                    <div className="sm:col-span-3 flex items-center gap-1">
                      {(['pass', 'fail', 'na'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setQcResults((prev) => ({ ...prev, [item.key]: st }))}
                          className={`rounded px-2 py-1 text-[11px] font-medium ${
                            qcResults[item.key] === st
                              ? st === 'pass'
                                ? 'bg-[#22C55E] text-white'
                                : st === 'fail'
                                ? 'bg-[#EF4444] text-white'
                                : 'bg-slate-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {st === 'pass' ? 'ผ่าน' : st === 'fail' ? 'ไม่ผ่าน' : 'N/A'}
                        </button>
                      ))}
                    </div>
                    <div className="sm:col-span-4">
                      <input
                        placeholder="หมายเหตุ..."
                        value={qcNotes[item.key] || ''}
                        onChange={(e) => setQcNotes((prev) => ({ ...prev, [item.key]: e.target.value }))}
                        className="w-full rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">บันทึกผลทดลองขับ / ข้อสังเกตเพิ่มเติม</label>
                <textarea
                  rows={2}
                  value={roadTestNote}
                  onChange={(e) => setRoadTestNote(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </div>

              <SignaturePad label="ลายเซ็นผู้ตรวจสอบคุณภาพ (QC Inspector)" value={inspectorSignature} onChange={setInspectorSignature} />

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setQcModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs">
                  ยกเลิก
                </button>
                <button type="submit" disabled={savingQc} className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                  {savingQc ? 'กำลังบันทึก...' : editingQcId ? 'บันทึกการแก้ไข' : 'บันทึกผลตรวจ QC'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ---------------- DELIVERIES VIEW ----------------
  if (mode === 'deliveries') {
    const readyJobs = jobsState.data.filter((j) => j.qcPassed && j.workflowStep !== 'delivered' && j.workflowStep !== 'closed');

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">ส่งมอบรถยนต์</h2>
            <p className="text-xs text-slate-500">ตรวจสอบ QC ผ่าน · ยอดชำระเงิน · เซ็นรับรถ · ประเมินความพึงพอใจ และออกใบรับประกันอัตโนมัติ</p>
          </div>
          {can('deliveries', 'create') && (
            <button
              onClick={() => {
                setEditingDelId(null);
                setDelJobId(readyJobs[0]?.id || '');
                setMileageOut(0);
                setReceivedByName('');
                setInsuranceCreditApproved(false);
                setSatisfactionScore(5);
                setFeedbackComment('');
                setCustomerSignature('');
                setDelModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap"
            >
              <KeyRound className="h-4 w-4" />
              บันทึกส่งมอบรถ
            </button>
          )}
        </div>

        {readyJobs.length > 0 && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 p-4">
            <div className="text-xs font-semibold text-[#16A34A] mb-2">
              รถที่ผ่าน QC และพร้อมส่งมอบ ({readyJobs.length} คัน)
            </div>
            <div className="flex flex-wrap gap-2">
              {readyJobs.map((j) => (
                <button
                  key={j.id}
                  onClick={() => {
                    setEditingDelId(null);
                    setDelJobId(j.id);
                    setReceivedByName(j.customerName);
                    setDelModalOpen(true);
                  }}
                  className="rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs text-left hover:border-[#2563EB]"
                >
                  <div className="font-semibold">{j.plateNumber} · {j.jobNumber}</div>
                  <div className="text-[11px] text-slate-500">{j.customerName}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {deliveriesState.data.length === 0 ? (
          <EmptyState
            title="ยังไม่มีประวัติการส่งมอบรถ"
            description="เมื่อรถผ่าน QC และชำระเงินหรืออนุมัติเครดิตประกันภัยแล้ว สามารถบันทึกการส่งมอบและเซ็นรับรถได้ที่นี่"
            actionLabel={can('deliveries', 'create') ? 'บันทึกส่งมอบรถ' : undefined}
            onAction={() => setDelModalOpen(true)}
          />
        ) : (
          <div className="overflow-x-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4 text-left font-semibold">เลขที่ส่งมอบ</th>
                  <th className="py-3 px-4 text-left font-semibold">ใบงาน / ทะเบียน</th>
                  <th className="py-3 px-4 text-left font-semibold">ผู้รับรถ</th>
                  <th className="py-3 px-4 text-right font-semibold">เลขไมล์ส่งมอบ</th>
                  <th className="py-3 px-4 text-center font-semibold">ความพึงพอใจ</th>
                  <th className="py-3 px-4 text-left font-semibold">วันที่ส่งมอบ</th>
                  <th className="py-3 px-4 text-right font-semibold">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {deliveriesState.data.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono font-semibold text-[#2563EB]">{d.deliveryNumber}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium">{d.plateNumber}</div>
                      <div className="text-[11px] text-slate-500">{d.jobNumber}</div>
                    </td>
                    <td className="py-3 px-4">{d.receivedByName || d.customerName}</td>
                    <td className="py-3 px-4 text-right tabular-nums">{d.mileageOut.toLocaleString()} กม.</td>
                    <td className="py-3 px-4 text-center">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#F59E0B] tabular-nums">
                        <Star className="h-3.5 w-3.5 fill-current" /> {d.satisfactionScore}/5
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-500">{formatThaiDate(d.deliveryAt, calendar, true)}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => printDeliveryDoc(d)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Printer className="h-3.5 w-3.5" /> พิมพ์ใบส่งมอบ
                        </button>
                        {can('deliveries', 'edit') && (
                          <button
                            type="button"
                            onClick={() => openEditDelivery(d)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#2563EB] hover:text-[#2563EB]"
                          >
                            <Edit3 className="h-3 w-3" /> แก้ไข
                          </button>
                        )}
                        {can('deliveries', 'delete') && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteDelivery(d)}
                            className="inline-flex items-center gap-1 rounded border border-red-200 dark:border-red-900/50 px-2 py-1 text-[11px] font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-3 w-3" /> ลบ
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {delModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
            <form onSubmit={handleSaveDelivery} className="w-full max-w-xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 my-auto">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">{editingDelId ? 'แก้ไขข้อมูลใบส่งมอบรถ' : 'ส่งมอบรถยนต์และออกใบรับประกัน'}</h3>
                <button type="button" onClick={() => setDelModalOpen(false)} className="text-xs text-slate-500">ปิด</button>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">ใบสั่งซ่อมที่ผ่าน QC แล้ว</label>
                <select
                  required
                  disabled={Boolean(editingDelId)}
                  value={delJobId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setDelJobId(id);
                    const j = jobsState.data.find((item) => item.id === id);
                    if (j) setReceivedByName(j.customerName);
                  }}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs disabled:opacity-60"
                >
                  <option value="">-- เลือกใบงาน --</option>
                  {jobsState.data
                    .filter((j) => Boolean(editingDelId) || (j.qcPassed && j.workflowStep !== 'delivered' && j.workflowStep !== 'closed'))
                    .map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.jobNumber} · {j.plateNumber} · {j.customerName}
                      </option>
                    ))}
                </select>
              </div>

              {selectedDeliveryJob && selectedJobInvoiceStatus.hasUnpaid && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 p-3 text-xs space-y-2">
                  <div className="font-semibold text-[#D97706]">ใบงานนี้มียอดค้างชำระในใบแจ้งหนี้</div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={insuranceCreditApproved}
                      onChange={(e) => setInsuranceCreditApproved(e.target.checked)}
                    />
                    <span>อนุมัติส่งมอบแบบเครดิตบริษัทประกันภัย (รอวางบิลเก็บเงินประกัน)</span>
                  </label>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">ชื่อผู้รับรถ</label>
                  <input
                    required
                    value={receivedByName}
                    onChange={(e) => setReceivedByName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">เลขไมล์วันส่งมอบ (กม.)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={mileageOut}
                    onChange={(e) => setMileageOut(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">ระยะรับประกันงานซ่อม (เดือน)</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={warrantyMonths}
                    onChange={(e) => setWarrantyMonths(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">ความพึงพอใจลูกค้า (1-5)</label>
                  <select
                    value={satisfactionScore}
                    onChange={(e) => setSatisfactionScore(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                  >
                    {[5, 4, 3, 2, 1].map((s) => (
                      <option key={s} value={s}>{s} ดาว</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">ข้อเสนอแนะจากลูกค้า</label>
                <input
                  value={feedbackComment}
                  onChange={(e) => setFeedbackComment(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </div>

              <SignaturePad label="ลายเซ็นลูกค้าผู้รับรถ" value={customerSignature} onChange={setCustomerSignature} />

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setDelModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs">
                  ยกเลิก
                </button>
                <button type="submit" disabled={savingDel} className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                  {savingDel ? 'กำลังบันทึก...' : editingDelId ? 'บันทึกการแก้ไข' : 'ยืนยันส่งมอบรถ'}
                </button>
              </div>
            </form>
          </div>
        )}

        <A4DocumentModal docData={a4Doc} onClose={() => setA4Doc(null)} />
      </div>
    );
  }

  // ---------------- WARRANTIES VIEW ----------------
  const filteredWarranties = warrantiesState.data.filter((w) => {
    if (!search.trim()) return true;
    return normalizeThaiSearch(w.warrantyNumber, w.plateNumber, w.customerName, w.jobNumber).includes(
      normalizeThaiSearch(search),
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">การรับประกันงานซ่อม</h2>
          <p className="text-xs text-slate-500">ติดตามวันหมดอายุการรับประกันงานซ่อม/พ่นสี และเปิดใบงานเคลมประกันผลงานอู่</p>
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ค้นหาเลขใบรับประกัน / ทะเบียน..."
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
        />
      </div>

      {filteredWarranties.length === 0 ? (
        <EmptyState
          title="ยังไม่มีรายการรับประกันงานซ่อม"
          description="ใบรับประกันงานซ่อมจะถูกสร้างอัตโนมัติเมื่อดำเนินการส่งมอบรถยนต์ให้ลูกค้า"
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredWarranties.map((w) => {
            const isExpired = w.expiryDate < todayBangkokISO();
            return (
              <div key={w.id} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono font-semibold text-[#2563EB]">{w.warrantyNumber}</div>
                    <h3 className="text-sm font-bold mt-0.5">{w.plateNumber} · {w.customerName}</h3>
                  </div>
                  <Award className={`h-5 w-5 shrink-0 ${isExpired ? 'text-slate-400' : 'text-[#22C55E]'}`} />
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  <div>หมวดงาน: {w.workCategory}</div>
                  <div>ใบงานอ้างอิง: {w.jobNumber}</div>
                  <div>วันเริ่มต้น: {formatThaiDate(w.startDate, calendar)}</div>
                  <div className={isExpired ? 'text-[#EF4444] font-semibold' : 'text-[#22C55E] font-semibold'}>
                    วันหมดประกัน: {formatThaiDate(w.expiryDate, calendar)} ({isExpired ? 'หมดอายุ' : 'อยู่ในประกัน'})
                  </div>
                  <div className="text-[11px] text-slate-500 pt-1">{w.coverageTerms}</div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <span className="text-slate-500 inline-flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5" /> เคลมแล้ว {w.claimCount || 0} ครั้ง
                  </span>
                  <div className="inline-flex items-center gap-1.5">
                    {can('warranties', 'create') && (
                      <button
                        disabled={reworkingWarrantyId === w.id}
                        onClick={() => void handleOpenWarrantyRework(w)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium hover:border-[#2563EB] hover:text-[#2563EB] disabled:opacity-50"
                      >
                        <RotateCcw className="h-3 w-3" /> {reworkingWarrantyId === w.id ? 'กำลังเปิด...' : 'เปิดงานเคลมรับประกัน'}
                      </button>
                    )}
                    {can('warranties', 'delete') && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteWarranty(w)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/50 px-2 py-1 text-[11px] font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3 w-3" /> ลบ
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
