import React, { useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import { Plus, FileSpreadsheet, ShieldCheck, Printer, ArrowRightCircle, Trash2, Edit3 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useFirestoreCollection } from '../hooks/useFirestoreCollection';
import { CLAIM_STAGES, DEFAULT_BRANCH_ID, DEFAULT_ORG_ID, QUOTATION_CATEGORY_LABELS } from '../lib/constants';
import {
  calcQuotationTotals,
  formatTHB,
  formatThaiDate,
  fromSatang,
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
  ClaimStage,
  Customer,
  InsuranceClaim,
  InsuranceCompany,
  JobOrder,
  Quotation,
  QuotationItem,
  QuotationItemCategory,
  Vehicle,
} from '../types/garage';
import { EmptyState, ErrorState, LoadingState } from '../components/common/StateViews';
import { SignaturePad } from '../components/common/SignaturePad';
import { A4DocumentModal, type A4DocumentPayload } from '../components/common/A4DocumentModal';

export const QuotationsInsuranceModule: React.FC<{ mode: 'quotations' | 'insurance' }> = ({ mode }) => {
  const { userProfile, activeBranchId, can, settings } = useAuth();
  const orgId = userProfile?.organizationId || DEFAULT_ORG_ID;
  const branchId = !activeBranchId || activeBranchId === 'all' ? DEFAULT_BRANCH_ID : activeBranchId;
  const calendar = settings?.dateCalendar || 'BE';
  const defaultVat = settings?.vatRate ?? 7;

  const quotationsState = useFirestoreCollection<Quotation>('quotations', { realtime: true });
  const claimsState = useFirestoreCollection<InsuranceClaim>('insurance_claims', { realtime: true });
  const companiesState = useFirestoreCollection<InsuranceCompany>('insurance_companies', { realtime: true });
  const vehiclesState = useFirestoreCollection<Vehicle>('vehicles');
  const customersState = useFirestoreCollection<Customer>('customers');
  const jobsState = useFirestoreCollection<JobOrder>('job_orders');

  const [qtModalOpen, setQtModalOpen] = useState(false);
  const [editingQtId, setEditingQtId] = useState<string | null>(null);
  const [savingQt, setSavingQt] = useState(false);
  const [savingApprove, setSavingApprove] = useState(false);
  const [convertingQtId, setConvertingQtId] = useState<string | null>(null);
  const [qtVehicleId, setQtVehicleId] = useState('');
  const [qtDiscountBaht, setQtDiscountBaht] = useState('0');
  const [qtVatRate, setQtVatRate] = useState(String(defaultVat));
  const [qtValidUntil, setQtValidUntil] = useState(todayBangkokISO());
  const [qtItems, setQtItems] = useState<Array<{
    code: string;
    category: QuotationItemCategory;
    description: string;
    qty: number;
    unit: string;
    costBaht: number;
    priceBaht: number;
    discountBaht: number;
  }>>([
    { code: 'LBR-01', category: 'labor_body', description: 'ค่าแรงเคาะตัวถัง', qty: 1, unit: 'งาน', costBaht: 1500, priceBaht: 3500, discountBaht: 0 },
  ]);
  const [approvalModalQt, setApprovalModalQt] = useState<Quotation | null>(null);
  const [customerSig, setCustomerSig] = useState('');
  const [a4Doc, setA4Doc] = useState<A4DocumentPayload | null>(null);

  // Insurance states
  const [insModalOpen, setInsModalOpen] = useState(false);
  const [editingClaimId, setEditingClaimId] = useState<string | null>(null);
  const [savingClaim, setSavingClaim] = useState(false);
  const [advancingClaimId, setAdvancingClaimId] = useState<string | null>(null);
  const [coModalOpen, setCoModalOpen] = useState(false);
  const [savingCo, setSavingCo] = useState(false);
  const [coForm, setCoForm] = useState({ code: '', name: '', contactName: '', phone: '', creditDays: 30 });
  const [claimForm, setClaimForm] = useState({
    vehicleId: '',
    insuranceCompanyId: '',
    claimNumber: '',
    policyNumber: '',
    insuranceType: 'class_1' as InsuranceClaim['insuranceType'],
    incidentDate: todayBangkokISO(),
    surveyorName: '',
    officerName: '',
    coordinatorPhone: '',
    accidentDetails: '',
    coverageBaht: 500000,
    deductibleBaht: 0,
    estimatedBaht: 0,
  });

  const qtComputed = useMemo(() => {
    const mapped: QuotationItem[] = qtItems.map((it, idx) => {
      const unitPriceSatang = toSatang(it.priceBaht);
      const discountSatang = toSatang(it.discountBaht);
      const lineTotalSatang = Math.max(0, Math.round(it.qty * unitPriceSatang) - discountSatang);
      return {
        id: `it_${idx}`,
        code: it.code,
        category: it.category,
        description: it.description,
        qty: it.qty,
        unit: it.unit,
        costSatang: toSatang(it.costBaht),
        unitPriceSatang,
        discountSatang,
        vatExempt: false,
        lineTotalSatang,
      };
    });
    const totals = calcQuotationTotals(mapped, Number(qtVatRate) || 0, toSatang(Number(qtDiscountBaht) || 0));
    return { mapped, totals };
  }, [qtItems, qtVatRate, qtDiscountBaht]);

  const openNewQuotation = () => {
    setEditingQtId(null);
    setQtVehicleId(vehiclesState.data[0]?.id || '');
    setQtDiscountBaht('0');
    setQtVatRate(String(defaultVat));
    setQtValidUntil(todayBangkokISO());
    setQtItems([
      { code: 'LBR-01', category: 'labor_body', description: 'ค่าแรงเคาะตัวถัง', qty: 1, unit: 'งาน', costBaht: 1500, priceBaht: 3500, discountBaht: 0 },
    ]);
    setQtModalOpen(true);
  };

  const openEditQuotation = (qt: Quotation) => {
    setEditingQtId(qt.id);
    setQtVehicleId(qt.vehicleId);
    setQtDiscountBaht(String(fromSatang(qt.discountSatang || 0)));
    setQtVatRate(String(qt.vatRate ?? defaultVat));
    setQtValidUntil(qt.validUntil || todayBangkokISO());
    setQtItems(
      qt.items.length > 0
        ? qt.items.map((it) => ({
            code: it.code || '',
            category: it.category,
            description: it.description,
            qty: it.qty,
            unit: it.unit || 'งาน',
            costBaht: fromSatang(it.costSatang || 0),
            priceBaht: fromSatang(it.unitPriceSatang || 0),
            discountBaht: fromSatang(it.discountSatang || 0),
          }))
        : [{ code: 'LBR-01', category: 'labor_body', description: '', qty: 1, unit: 'งาน', costBaht: 0, priceBaht: 0, discountBaht: 0 }],
    );
    setQtModalOpen(true);
  };

  const handleSaveQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingQt) return;
    const veh = vehiclesState.data.find((v) => v.id === qtVehicleId);
    if (!veh) {
      await Swal.fire({ icon: 'warning', title: 'กรุณาเลือกรถยนต์' });
      return;
    }

    if (!editingQtId) {
      const existingPending = quotationsState.data.find(
        (q) =>
          q.vehicleId === veh.id &&
          q.status === 'pending_approval' &&
          !q.convertedJobId,
      );
      if (existingPending) {
        const confirmDup = await Swal.fire({
          icon: 'warning',
          title: 'พบใบเสนอราคารออนุมัติของรถคันนี้อยู่แล้ว',
          text: `รถทะเบียน ${veh.plateNumber} มีใบเสนอราคาเลขที่ ${existingPending.quotationNumber} ที่ยังรออนุมัติอยู่ ต้องการสร้างใบเสนอราคาเพิ่มอีกฉบับหรือไม่?`,
          showCancelButton: true,
          confirmButtonText: 'สร้างเพิ่ม',
          cancelButtonText: 'ยกเลิก',
        });
        if (!confirmDup.isConfirmed) return;
      }
    }

    setSavingQt(true);
    try {
      if (editingQtId) {
        const existing = quotationsState.data.find((q) => q.id === editingQtId);
        const nextRev = Number(existing?.revision || 1) + 1;
        await updateAuditDoc('quotations', editingQtId, userProfile.id, {
          revision: nextRev,
          customerId: veh.customerId,
          customerName: veh.customerName,
          vehicleId: veh.id,
          plateNumber: veh.plateNumber,
          vehicleSummary: `${veh.brand} ${veh.model}`,
          items: qtComputed.mapped,
          vatRate: Number(qtVatRate) || 0,
          ...qtComputed.totals,
          validUntil: qtValidUntil,
          searchNormalized: normalizeThaiSearch(existing?.quotationNumber || '', veh.plateNumber, veh.customerName),
        });
        await createAuditDoc('quotation_revisions', makeDocId('qrev'), orgId, branchId, userProfile.id, {
          quotationId: editingQtId,
          quotationNumber: existing?.quotationNumber || '',
          revision: nextRev,
          grandTotalSatang: qtComputed.totals.grandTotalSatang,
        });
        setQtModalOpen(false);
        setEditingQtId(null);
        await Swal.fire({
          icon: 'success',
          title: 'แก้ไขใบเสนอราคาสำเร็จ',
          text: `${existing?.quotationNumber || ''} (Rev.${nextRev})`,
          timer: 1500,
          showConfirmButton: false,
        });
      } else {
        const qtId = makeDocId('qt');
        const qtNum = await generateDocumentNumber(orgId, branchId, userProfile.id, 'QT');
        await createAuditDoc(
          'quotations',
          qtId,
          orgId,
          branchId,
          userProfile.id,
          {
            quotationNumber: qtNum,
            revision: 1,
            customerId: veh.customerId,
            customerName: veh.customerName,
            vehicleId: veh.id,
            plateNumber: veh.plateNumber,
            vehicleSummary: `${veh.brand} ${veh.model}`,
            items: qtComputed.mapped,
            vatRate: Number(qtVatRate) || 0,
            ...qtComputed.totals,
            validUntil: qtValidUntil,
            searchNormalized: normalizeThaiSearch(qtNum, veh.plateNumber, veh.customerName),
          },
          'pending_approval',
        );
        await createAuditDoc('quotation_revisions', makeDocId('qrev'), orgId, branchId, userProfile.id, {
          quotationId: qtId,
          quotationNumber: qtNum,
          revision: 1,
          grandTotalSatang: qtComputed.totals.grandTotalSatang,
        });
        setQtModalOpen(false);
        await Swal.fire({ icon: 'success', title: 'สร้างใบเสนอราคาสำเร็จ', text: qtNum, timer: 1500, showConfirmButton: false });
      }
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'บันทึกใบเสนอราคาไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setSavingQt(false);
    }
  };

  const handleDeleteQuotation = async (qt: Quotation) => {
    if (!userProfile) return;
    const res = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบใบเสนอราคา ${qt.quotationNumber}?`,
      text: `${qt.plateNumber} · ${qt.customerName}`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบรายการ',
      cancelButtonText: 'ยกเลิก',
    });
    if (!res.isConfirmed) return;
    try {
      await softDeleteAuditDoc('quotations', qt.id, orgId, branchId, userProfile.id, `ลบใบเสนอราคา ${qt.quotationNumber}`);
      await Swal.fire({ icon: 'success', title: 'ลบใบเสนอราคาเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ลบใบเสนอราคาไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  const handleApproveQuotation = async () => {
    if (!approvalModalQt || !userProfile || savingApprove) return;
    setSavingApprove(true);
    try {
      await updateAuditDoc('quotations', approvalModalQt.id, userProfile.id, {
        status: 'approved',
        approvedAt: new Date().toISOString(),
        approvedByCustomer: approvalModalQt.customerName,
        customerSignature: customerSig,
      });
      setApprovalModalQt(null);
      await Swal.fire({ icon: 'success', title: 'อนุมัติใบเสนอราคาแล้ว', timer: 1400, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'อนุมัติใบเสนอราคาไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setSavingApprove(false);
    }
  };

  const handleConvertToJobOrder = async (qt: Quotation) => {
    if (!userProfile || convertingQtId) return;
    const existingConvertedJob = jobsState.data.find(
      (j) => j.quotationId === qt.id || j.id === qt.convertedJobId,
    );
    if (qt.convertedJobId || existingConvertedJob) {
      await Swal.fire({
        icon: 'info',
        title: 'ใบเสนอราคานี้สร้างใบสั่งซ่อมแล้ว',
        text: existingConvertedJob ? `อ้างอิงใบงาน ${existingConvertedJob.jobNumber}` : undefined,
      });
      return;
    }

    const activeVehicleJob = jobsState.data.find(
      (j) =>
        j.vehicleId === qt.vehicleId &&
        j.workflowStep !== 'delivered' &&
        j.workflowStep !== 'closed' &&
        j.status !== 'closed',
    );
    if (activeVehicleJob) {
      const confirmDup = await Swal.fire({
        icon: 'warning',
        title: 'รถคันนี้มีใบสั่งซ่อมที่ยังไม่ปิดงานอยู่แล้ว',
        text: `ทะเบียน ${qt.plateNumber} มีใบงาน ${activeVehicleJob.jobNumber} กำลังดำเนินการอยู่ ต้องการเปิดใบงานใหม่อีกใบหรือไม่?`,
        showCancelButton: true,
        confirmButtonText: 'เปิดใบงานเพิ่ม',
        cancelButtonText: 'ยกเลิก',
      });
      if (!confirmDup.isConfirmed) return;
    }

    setConvertingQtId(qt.id);
    try {
      const jobId = makeDocId('job');
      const jobNumber = await generateDocumentNumber(orgId, branchId, userProfile.id, 'JOB');
      const hasBodyOrPaint = qt.items.some((i) => i.category === 'labor_body' || i.category === 'labor_paint' || i.category === 'paint_material');
      await createAuditDoc('job_orders', jobId, orgId, branchId, userProfile.id, {
        jobNumber,
        quotationId: qt.id,
        customerId: qt.customerId,
        customerName: qt.customerName,
        vehicleId: qt.vehicleId,
        plateNumber: qt.plateNumber,
        vehicleSummary: qt.vehicleSummary,
        repairType: hasBodyOrPaint ? 'body_paint' : 'engine',
        urgency: 'normal',
        workflowStep: 'approved',
        completedSteps: ['appointment', 'checkin', 'damage_inspect', 'estimating', 'approved'],
        progressPercent: 25,
        startDate: todayBangkokISO(),
        dueDate: qt.validUntil || todayBangkokISO(),
        standardHours: 8,
        actualHours: 0,
        estimatedRevenueSatang: qt.subtotalSatang,
        actualRevenueSatang: qt.subtotalSatang,
        estimatedCostSatang: qt.totalCostSatang,
        partsCostSatang: 0,
        paintCostSatang: 0,
        laborCostSatang: 0,
        subcontractCostSatang: 0,
        reworkCostSatang: 0,
        qcPassed: false,
        repairSummary: qt.items.map((i) => i.description).join(', '),
        searchNormalized: normalizeThaiSearch(jobNumber, qt.plateNumber, qt.customerName),
      });
      await updateAuditDoc('quotations', qt.id, userProfile.id, { convertedJobId: jobId });
      await Swal.fire({ icon: 'success', title: 'เปิดใบสั่งซ่อมเรียบร้อย', text: `เลขที่ใบงาน ${jobNumber}`, timer: 1800, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'เปิดใบสั่งซ่อมไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setConvertingQtId(null);
    }
  };

  const handleSaveInsuranceCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingCo) return;
    const normCode = coForm.code.trim().toUpperCase();
    const normName = normalizeThaiSearch(coForm.name);
    const dup = companiesState.data.find(
      (c) =>
        (normCode && c.code.trim().toUpperCase() === normCode) ||
        (normName && normalizeThaiSearch(c.name) === normName),
    );
    if (dup) {
      await Swal.fire({
        icon: 'warning',
        title: 'มีบริษัทประกันภัยนี้อยู่ในระบบแล้ว',
        text: `${dup.code} · ${dup.name}`,
      });
      return;
    }

    setSavingCo(true);
    try {
      await createAuditDoc('insurance_companies', makeDocId('ins_co'), orgId, branchId, userProfile.id, {
        ...coForm,
        code: normCode || coForm.code.trim(),
        name: coForm.name.trim(),
      });
      setCoModalOpen(false);
      setCoForm({ code: '', name: '', contactName: '', phone: '', creditDays: 30 });
      await Swal.fire({ icon: 'success', title: 'เพิ่มบริษัทประกันภัยสำเร็จ', timer: 1300, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'เพิ่มบริษัทประกันภัยไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setSavingCo(false);
    }
  };

  const openNewClaim = () => {
    setEditingClaimId(null);
    setClaimForm({
      vehicleId: vehiclesState.data[0]?.id || '',
      insuranceCompanyId: companiesState.data[0]?.id || '',
      claimNumber: '',
      policyNumber: '',
      insuranceType: 'class_1',
      incidentDate: todayBangkokISO(),
      surveyorName: '',
      officerName: '',
      coordinatorPhone: '',
      accidentDetails: '',
      coverageBaht: 500000,
      deductibleBaht: 0,
      estimatedBaht: 0,
    });
    setInsModalOpen(true);
  };

  const openEditClaim = (clm: InsuranceClaim) => {
    setEditingClaimId(clm.id);
    setClaimForm({
      vehicleId: clm.vehicleId,
      insuranceCompanyId: clm.insuranceCompanyId,
      claimNumber: clm.claimNumber,
      policyNumber: clm.policyNumber || '',
      insuranceType: clm.insuranceType || 'class_1',
      incidentDate: clm.incidentDate || todayBangkokISO(),
      surveyorName: clm.surveyorName || '',
      officerName: clm.officerName || '',
      coordinatorPhone: clm.coordinatorPhone || '',
      accidentDetails: clm.accidentDetails || '',
      coverageBaht: fromSatang(clm.coverageLimitSatang || 0),
      deductibleBaht: fromSatang(clm.deductibleSatang || 0),
      estimatedBaht: fromSatang(clm.estimatedSatang || 0),
    });
    setInsModalOpen(true);
  };

  const handleSaveClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingClaim) return;
    const veh = vehiclesState.data.find((v) => v.id === claimForm.vehicleId);
    const co = companiesState.data.find((c) => c.id === claimForm.insuranceCompanyId);
    if (!veh || !co) {
      await Swal.fire({ icon: 'warning', title: 'กรุณาเลือกรถยนต์และบริษัทประกันภัย' });
      return;
    }

    const inputClaimNo = claimForm.claimNumber.trim();
    if (inputClaimNo) {
      const dupClaimNo = claimsState.data.find(
        (c) => c.id !== editingClaimId && c.claimNumber.trim().toUpperCase() === inputClaimNo.toUpperCase(),
      );
      if (dupClaimNo) {
        await Swal.fire({
          icon: 'warning',
          title: 'เลขที่ใบเคลมซ้ำในระบบ',
          text: `พบเลขที่เคลม ${dupClaimNo.claimNumber} (${dupClaimNo.plateNumber}) อยู่แล้ว`,
        });
        return;
      }
    }

    if (!editingClaimId) {
      const sameDayClaim = claimsState.data.find(
        (c) =>
          c.vehicleId === veh.id &&
          c.incidentDate === claimForm.incidentDate &&
          c.stage !== 'closed',
      );
      if (sameDayClaim) {
        const confirmDup = await Swal.fire({
          icon: 'warning',
          title: 'พบใบเคลมของรถคันนี้ในวันเกิดเหตุเดียวกัน',
          text: `รถทะเบียน ${veh.plateNumber} มีใบเคลม ${sameDayClaim.claimNumber} (${sameDayClaim.insuranceCompanyName}) ต้องการบันทึกเพิ่มใช่หรือไม่?`,
          showCancelButton: true,
          confirmButtonText: 'บันทึกเพิ่ม',
          cancelButtonText: 'ยกเลิก',
        });
        if (!confirmDup.isConfirmed) return;
      }
    }

    setSavingClaim(true);
    try {
      const estSatang = toSatang(claimForm.estimatedBaht);
      if (editingClaimId) {
        const existing = claimsState.data.find((c) => c.id === editingClaimId);
        const claimNum = inputClaimNo || existing?.claimNumber || '';
        const paidSatang = existing?.paidSatang || 0;
        const approvedSatang = existing?.approvedSatang || 0;
        const receivableSatang = Math.max(0, (approvedSatang || estSatang) - paidSatang);
        await updateAuditDoc('insurance_claims', editingClaimId, userProfile.id, {
          claimNumber: claimNum,
          policyNumber: claimForm.policyNumber || veh.policyNumber || '-',
          insuranceCompanyId: co.id,
          insuranceCompanyName: co.name,
          insuranceType: claimForm.insuranceType,
          incidentDate: claimForm.incidentDate,
          surveyorName: claimForm.surveyorName,
          officerName: claimForm.officerName,
          coordinatorPhone: claimForm.coordinatorPhone,
          accidentDetails: claimForm.accidentDetails,
          coverageLimitSatang: toSatang(claimForm.coverageBaht),
          deductibleSatang: toSatang(claimForm.deductibleBaht),
          estimatedSatang: estSatang,
          receivableSatang,
          customerId: veh.customerId,
          customerName: veh.customerName,
          vehicleId: veh.id,
          plateNumber: veh.plateNumber,
          searchNormalized: normalizeThaiSearch(claimNum, veh.plateNumber, veh.customerName, co.name),
        });
        setInsModalOpen(false);
        setEditingClaimId(null);
        await Swal.fire({ icon: 'success', title: 'แก้ไขใบเคลมสำเร็จ', text: claimNum, timer: 1400, showConfirmButton: false });
      } else {
        const clmId = makeDocId('clm');
        const claimNum = inputClaimNo || (await generateDocumentNumber(orgId, branchId, userProfile.id, 'CLM'));
        await createAuditDoc('insurance_claims', clmId, orgId, branchId, userProfile.id, {
          claimNumber: claimNum,
          policyNumber: claimForm.policyNumber || veh.policyNumber || '-',
          insuranceCompanyId: co.id,
          insuranceCompanyName: co.name,
          insuranceType: claimForm.insuranceType,
          incidentDate: claimForm.incidentDate,
          reportedDate: todayBangkokISO(),
          surveyorName: claimForm.surveyorName,
          officerName: claimForm.officerName,
          coordinatorPhone: claimForm.coordinatorPhone,
          accidentDetails: claimForm.accidentDetails,
          coverageLimitSatang: toSatang(claimForm.coverageBaht),
          deductibleSatang: toSatang(claimForm.deductibleBaht),
          estimatedSatang: estSatang,
          approvedSatang: 0,
          customerExcessSatang: 0,
          billedSatang: 0,
          receivableSatang: estSatang,
          paidSatang: 0,
          customerId: veh.customerId,
          customerName: veh.customerName,
          vehicleId: veh.id,
          plateNumber: veh.plateNumber,
          stage: 'reported' as ClaimStage,
          searchNormalized: normalizeThaiSearch(claimNum, veh.plateNumber, veh.customerName, co.name),
        });
        setInsModalOpen(false);
        await Swal.fire({ icon: 'success', title: 'บันทึกใบเคลมสำเร็จ', text: claimNum, timer: 1400, showConfirmButton: false });
      }
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'บันทึกใบเคลมไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setSavingClaim(false);
    }
  };

  const handleDeleteClaim = async (clm: InsuranceClaim) => {
    if (!userProfile) return;
    const res = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบใบเคลม ${clm.claimNumber}?`,
      text: `${clm.plateNumber} · ${clm.insuranceCompanyName}`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบใบเคลม',
      cancelButtonText: 'ยกเลิก',
    });
    if (!res.isConfirmed) return;
    try {
      await softDeleteAuditDoc('insurance_claims', clm.id, orgId, branchId, userProfile.id, `ลบใบเคลม ${clm.claimNumber}`);
      await Swal.fire({ icon: 'success', title: 'ลบใบเคลมเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ลบใบเคลมไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  const advanceClaimStage = async (claim: InsuranceClaim) => {
    if (!userProfile || advancingClaimId) return;
    const idx = CLAIM_STAGES.findIndex((s) => s.key === claim.stage);
    if (idx < 0 || idx >= CLAIM_STAGES.length - 1) return;
    const next = CLAIM_STAGES[idx + 1];

    let extraUpdates: Record<string, unknown> = { stage: next.key };
    if (next.key === 'approved') {
      const { value: approvedBaht } = await Swal.fire({
        title: 'ระบุยอดอนุมัติซ่อมจากประกัน (บาท)',
        input: 'number',
        inputValue: fromSatang(claim.estimatedSatang),
        showCancelButton: true,
      });
      if (approvedBaht === undefined) return;
      const appSatang = toSatang(Number(approvedBaht) || 0);
      extraUpdates = {
        ...extraUpdates,
        approvedSatang: appSatang,
        receivableSatang: appSatang,
        customerExcessSatang: Math.max(0, claim.estimatedSatang - appSatang),
      };
    } else if (next.key === 'paid') {
      extraUpdates = {
        ...extraUpdates,
        paidSatang: claim.approvedSatang || claim.estimatedSatang,
        receivableSatang: 0,
        paidDate: todayBangkokISO(),
      };
    } else if (next.key === 'closed') {
      extraUpdates = { ...extraUpdates, status: 'closed' };
    }

    setAdvancingClaimId(claim.id);
    try {
      await updateAuditDoc('insurance_claims', claim.id, userProfile.id, extraUpdates);
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'อัปเดตสถานะเคลมไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setAdvancingClaimId(null);
    }
  };

  const state = mode === 'quotations' ? quotationsState : claimsState;
  if (state.loading) return <LoadingState />;
  if (state.error) return <ErrorState message={state.error} onRetry={() => void state.reload()} />;

  if (mode === 'quotations') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-xs text-slate-500">ใบเสนอราคาทั้งหมด {quotationsState.data.length} ฉบับ</div>
          {can('quotations', 'create') && (
            <button
              onClick={openNewQuotation}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              สร้างใบเสนอราคาใหม่
            </button>
          )}
        </div>

        {quotationsState.data.length === 0 ? (
          <EmptyState
            title="ยังไม่มีใบเสนอราคา"
            description="สร้างใบประเมินราคาค่าแรง ค่าอะไหล่ ค่าทำสี พร้อมคำนวณ VAT อัตโนมัติและแปลงเป็นใบสั่งซ่อมในคลิกเดียว"
            actionLabel={can('quotations', 'create') ? 'สร้างใบเสนอราคาแรก' : undefined}
            onAction={openNewQuotation}
          />
        ) : (
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">เลขที่เอกสาร</th>
                  <th className="py-3 px-4">ลูกค้า / รถยนต์</th>
                  <th className="py-3 px-4 text-right">ต้นทุนประเมิน</th>
                  <th className="py-3 px-4 text-right">ยอดสุทธิ (รวม VAT)</th>
                  <th className="py-3 px-4">สถานะ</th>
                  <th className="py-3 px-4 text-right">ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {quotationsState.data.map((qt) => (
                  <tr key={qt.id}>
                    <td className="py-3 px-4 font-mono font-semibold text-[#2563EB]">
                      {qt.quotationNumber} (Rev.{qt.revision})
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold">{qt.plateNumber} · {qt.vehicleSummary}</div>
                      <div className="text-slate-500">{qt.customerName}</div>
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-slate-500">{formatTHB(qt.totalCostSatang)}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-bold">{formatTHB(qt.grandTotalSatang)}</td>
                    <td className="py-3 px-4">
                      <span className={`font-medium ${qt.status === 'approved' ? 'text-[#22C55E]' : 'text-[#F59E0B]'}`}>
                        {qt.status === 'approved' ? 'อนุมัติแล้ว' : qt.status === 'pending_approval' ? 'รออนุมัติ' : qt.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                        {qt.status !== 'approved' && (
                          <button
                            onClick={() => {
                              setCustomerSig('');
                              setApprovalModalQt(qt);
                            }}
                            className="rounded border border-[#22C55E] px-2.5 py-1 text-[#22C55E] hover:bg-green-50 dark:hover:bg-green-950/30"
                          >
                            ลูกค้าอนุมัติ
                          </button>
                        )}
                        {qt.status === 'approved' && !qt.convertedJobId && (
                          <button
                            disabled={convertingQtId === qt.id}
                            onClick={() => void handleConvertToJobOrder(qt)}
                            className="inline-flex items-center gap-1 rounded bg-[#2563EB] px-2.5 py-1 text-white disabled:opacity-50"
                          >
                            <ArrowRightCircle className="h-3.5 w-3.5" />
                            {convertingQtId === qt.id ? 'กำลังสร้าง...' : 'เปิดใบสั่งซ่อม'}
                          </button>
                        )}
                        <button
                          onClick={() => {
                            const cust = customersState.data.find((c) => c.id === qt.customerId);
                            setA4Doc({
                              docTitle: 'ใบเสนอราคา / QUOTATION',
                              docNumber: `${qt.quotationNumber} (Rev.${qt.revision})`,
                              docDate: todayBangkokISO(),
                              customerName: qt.customerName,
                              customerPhone: cust?.phone,
                              customerAddress: cust?.address,
                              customerTaxId: cust?.taxId,
                              vehiclePlate: qt.plateNumber,
                              vehicleSummary: qt.vehicleSummary,
                              items: qt.items.map((i) => ({
                                code: i.code,
                                description: i.description,
                                qty: i.qty,
                                unit: i.unit,
                                unitPriceSatang: i.unitPriceSatang,
                                totalSatang: i.lineTotalSatang,
                              })),
                              subtotalSatang: qt.subtotalSatang,
                              discountSatang: qt.discountSatang,
                              vatRate: qt.vatRate,
                              vatSatang: qt.vatSatang,
                              grandTotalSatang: qt.grandTotalSatang,
                              customerSignature: qt.customerSignature,
                              referenceCollection: 'quotations',
                              referenceId: qt.id,
                            });
                          }}
                          className="p-1.5 text-slate-500 hover:text-[#2563EB]"
                          title="พิมพ์ A4"
                        >
                          <Printer className="h-4 w-4" />
                        </button>
                        {can('quotations', 'edit') && (
                          <button
                            type="button"
                            onClick={() => openEditQuotation(qt)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#2563EB] hover:text-[#2563EB]"
                          >
                            <Edit3 className="h-3.5 w-3.5" /> แก้ไข
                          </button>
                        )}
                        {can('quotations', 'delete') && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteQuotation(qt)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 px-2 py-1 text-[11px] font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> ลบ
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

        {/* Create / Edit Quotation Modal */}
        {qtModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
            <div className="w-full max-w-4xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 my-auto max-h-[92vh] overflow-y-auto">
              <h3 className="text-base font-bold mb-4 flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-[#2563EB]" />
                {editingQtId ? 'แก้ไขใบประเมินราคา / ใบเสนอราคา' : 'สร้างใบประเมินราคา / ใบเสนอราคา'}
              </h3>
              <form onSubmit={handleSaveQuotation} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-medium">รถยนต์ *</label>
                    <select value={qtVehicleId} onChange={(e) => setQtVehicleId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" required>
                      <option value="">-- เลือกรถยนต์ --</option>
                      {vehiclesState.data.map((v) => (
                        <option key={v.id} value={v.id}>{v.plateNumber} · {v.brand} {v.model} ({v.customerName})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">VAT (%)</label>
                    <input type="number" value={qtVatRate} onChange={(e) => setQtVatRate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">ยืนราคาถึงวันที่</label>
                    <input type="date" value={qtValidUntil} onChange={(e) => setQtValidUntil(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">รายการซ่อม / อะไหล่ / ทำสี</span>
                    <button
                      type="button"
                      onClick={() => setQtItems([...qtItems, { code: '', category: 'parts', description: '', qty: 1, unit: 'ชิ้น', costBaht: 0, priceBaht: 0, discountBaht: 0 }])}
                      className="text-[#2563EB] font-medium hover:underline"
                    >
                      + เพิ่มรายการ
                    </button>
                  </div>
                  {qtItems.map((it, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center border border-slate-200 dark:border-slate-800 rounded-lg p-2">
                      <select
                        value={it.category}
                        onChange={(e) => {
                          const next = [...qtItems];
                          next[idx].category = e.target.value as QuotationItemCategory;
                          setQtItems(next);
                        }}
                        className="col-span-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                      >
                        {(Object.keys(QUOTATION_CATEGORY_LABELS) as QuotationItemCategory[]).map((cat) => (
                          <option key={cat} value={cat}>{QUOTATION_CATEGORY_LABELS[cat]}</option>
                        ))}
                      </select>
                      <input
                        placeholder="รายละเอียดรายการ"
                        value={it.description}
                        onChange={(e) => {
                          const next = [...qtItems];
                          next[idx].description = e.target.value;
                          setQtItems(next);
                        }}
                        className="col-span-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                        required
                      />
                      <input
                        type="number"
                        min={1}
                        value={it.qty}
                        onChange={(e) => {
                          const next = [...qtItems];
                          next[idx].qty = Number(e.target.value) || 1;
                          setQtItems(next);
                        }}
                        placeholder="จำนวน"
                        className="col-span-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 tabular-nums"
                      />
                      <input
                        type="number"
                        min={0}
                        value={it.costBaht}
                        onChange={(e) => {
                          const next = [...qtItems];
                          next[idx].costBaht = Number(e.target.value) || 0;
                          setQtItems(next);
                        }}
                        placeholder="ทุน"
                        title="ราคาทุน (บาท)"
                        className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 tabular-nums"
                      />
                      <input
                        type="number"
                        min={0}
                        value={it.priceBaht}
                        onChange={(e) => {
                          const next = [...qtItems];
                          next[idx].priceBaht = Number(e.target.value) || 0;
                          setQtItems(next);
                        }}
                        placeholder="ราคาขาย"
                        title="ราคาขาย (บาท)"
                        className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => setQtItems(qtItems.filter((_, i) => i !== idx))}
                        className="col-span-1 p-1.5 text-slate-400 hover:text-[#EF4444]"
                      >
                        <Trash2 className="h-4 w-4 mx-auto" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row items-end justify-between gap-4 border-t border-slate-200 dark:border-slate-800 pt-4">
                  <div>
                    <label className="block mb-1">ส่วนลดท้ายบิล (บาท)</label>
                    <input type="number" min={0} value={qtDiscountBaht} onChange={(e) => setQtDiscountBaht(e.target.value)} className="w-36 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 tabular-nums" />
                  </div>
                  <div className="text-right space-y-1">
                    <div>รวมก่อน VAT: <span className="tabular-nums font-medium">{formatTHB(qtComputed.totals.subtotalSatang)}</span></div>
                    <div>VAT ({qtVatRate}%): <span className="tabular-nums font-medium">{formatTHB(qtComputed.totals.vatSatang)}</span></div>
                    <div className="text-sm font-bold text-[#2563EB]">ยอดสุทธิ: <span className="tabular-nums">{formatTHB(qtComputed.totals.grandTotalSatang)}</span></div>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <button type="button" onClick={() => setQtModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
                  <button type="submit" disabled={savingQt} className="rounded-lg bg-[#2563EB] px-5 py-2 font-semibold text-white disabled:opacity-50">
                    {savingQt ? 'กำลังบันทึก...' : editingQtId ? 'บันทึกการแก้ไข' : 'บันทึกใบเสนอราคา'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Digital Signature Approval Modal */}
        {approvalModalQt && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <h3 className="text-sm font-bold">อนุมัติใบเสนอราคา · {approvalModalQt.quotationNumber}</h3>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                ลูกค้า: {approvalModalQt.customerName} · ยอดสุทธิ <strong className="text-[#2563EB]">{formatTHB(approvalModalQt.grandTotalSatang)}</strong>
              </div>
              <SignaturePad label="ลายเซ็นลูกค้ายืนยันอนุมัติซ่อม" value={customerSig} onChange={setCustomerSig} />
              <div className="flex justify-end gap-2">
                <button onClick={() => setApprovalModalQt(null)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs">ยกเลิก</button>
                <button disabled={savingApprove} onClick={() => void handleApproveQuotation()} className="rounded-lg bg-[#22C55E] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                  {savingApprove ? 'กำลังบันทึก...' : 'ยืนยันอนุมัติ'}
                </button>
              </div>
            </div>
          </div>
        )}

        <A4DocumentModal docData={a4Doc} onClose={() => setA4Doc(null)} />
      </div>
    );
  }

  // Insurance Claims Mode
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-500">
          บริษัทประกันคู่สัญญา {companiesState.data.length} แห่ง · เคลมทั้งหมด {claimsState.data.length} รายการ
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setCoModalOpen(true)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            + เพิ่มบริษัทประกัน
          </button>
          {can('insurance', 'create') && (
            <button
              onClick={openNewClaim}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white"
            >
              <Plus className="h-4 w-4" />
              เปิดงานเคลมประกัน
            </button>
          )}
        </div>
      </div>

      {claimsState.data.length === 0 ? (
        <EmptyState
          title="ยังไม่มีรายการเคลมประกันภัย"
          description="เพิ่มบริษัทประกันภัยและเปิดงานเคลม เพื่อติดตามสถานะตั้งแต่แจ้งเคลม จนถึงวางบิลและรับเงินครบ"
          actionLabel={can('insurance', 'create') ? 'เปิดงานเคลมประกัน' : undefined}
          onAction={openNewClaim}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {claimsState.data.map((clm) => {
            const stageObj = CLAIM_STAGES.find((s) => s.key === clm.stage);
            return (
              <div key={clm.id} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono font-semibold text-[#2563EB]">{clm.claimNumber} · กรมธรรม์ {clm.policyNumber}</div>
                    <div className="text-sm font-bold">{clm.plateNumber} · {clm.customerName}</div>
                    <div className="text-xs text-slate-500">{clm.insuranceCompanyName} · เกิดเหตุ {formatThaiDate(clm.incidentDate, calendar)}</div>
                  </div>
                  <span className="text-xs font-semibold text-[#F59E0B]">{stageObj?.label || clm.stage}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs border-t border-slate-100 dark:border-slate-800 pt-2">
                  <div>
                    <div className="text-slate-400">ยอดประเมิน</div>
                    <div className="font-semibold tabular-nums">{formatTHB(clm.estimatedSatang)}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">ยอดอนุมัติ</div>
                    <div className="font-semibold tabular-nums text-[#22C55E]">{formatTHB(clm.approvedSatang)}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">ค้างรับประกัน</div>
                    <div className="font-semibold tabular-nums text-[#EF4444]">{formatTHB(clm.receivableSatang)}</div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-1.5">
                    {can('insurance', 'edit') && (
                      <button
                        type="button"
                        onClick={() => openEditClaim(clm)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#2563EB] hover:text-[#2563EB]"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> แก้ไข
                      </button>
                    )}
                    {can('insurance', 'delete') && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteClaim(clm)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 px-2.5 py-1 text-[11px] font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> ลบ
                      </button>
                    )}
                  </div>
                  {clm.stage !== 'closed' && (
                    <button
                      disabled={advancingClaimId === clm.id}
                      onClick={() => void advanceClaimStage(clm)}
                      className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {advancingClaimId === clm.id ? 'กำลังบันทึก...' : 'เลื่อนขั้นตอนถัดไป'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Insurance Company Modal */}
      {coModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <h3 className="text-base font-bold mb-4">เพิ่มบริษัทประกันภัยคู่สัญญา</h3>
            <form onSubmit={handleSaveInsuranceCompany} className="space-y-3 text-xs">
              <input placeholder="รหัส (เช่น VIRIYAH)" value={coForm.code} onChange={(e) => setCoForm({ ...coForm, code: e.target.value })} required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
              <input placeholder="ชื่อบริษัทประกันภัย *" value={coForm.name} onChange={(e) => setCoForm({ ...coForm, name: e.target.value })} required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
              <input placeholder="ผู้ประสานงาน" value={coForm.contactName} onChange={(e) => setCoForm({ ...coForm, contactName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
              <input placeholder="เบอร์โทรศัพท์" value={coForm.phone} onChange={(e) => setCoForm({ ...coForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
              <input type="number" placeholder="เครดิตเทอม (วัน)" value={coForm.creditDays} onChange={(e) => setCoForm({ ...coForm, creditDays: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCoModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
                <button type="submit" disabled={savingCo} className="rounded-lg bg-[#2563EB] px-4 py-2 text-white font-medium disabled:opacity-50">
                  {savingCo ? 'กำลังบันทึก...' : 'บันทึก'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Claim Modal */}
      {insModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <h3 className="text-base font-bold mb-4 flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#2563EB]" />
              {editingClaimId ? 'แก้ไขใบเคลมประกันภัย' : 'เปิดใบเคลมประกันภัย'}
            </h3>
            <form onSubmit={handleSaveClaim} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 font-medium">รถยนต์ *</label>
                  <select value={claimForm.vehicleId} onChange={(e) => setClaimForm({ ...claimForm, vehicleId: e.target.value })} required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    <option value="">-- เลือกรถ --</option>
                    {vehiclesState.data.map((v) => (
                      <option key={v.id} value={v.id}>{v.plateNumber} · {v.customerName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">บริษัทประกันภัย *</label>
                  <select value={claimForm.insuranceCompanyId} onChange={(e) => setClaimForm({ ...claimForm, insuranceCompanyId: e.target.value })} required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    <option value="">-- เลือกบริษัทประกัน --</option>
                    {companiesState.data.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <input placeholder="เลขที่เคลม (ว่างเพื่อสร้างอัตโนมัติ)" value={claimForm.claimNumber} onChange={(e) => setClaimForm({ ...claimForm, claimNumber: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                <input placeholder="เลขกรมธรรม์" value={claimForm.policyNumber} onChange={(e) => setClaimForm({ ...claimForm, policyNumber: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                <input type="date" value={claimForm.incidentDate} onChange={(e) => setClaimForm({ ...claimForm, incidentDate: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                <input type="number" placeholder="ยอดประเมินราคา (บาท)" value={claimForm.estimatedBaht} onChange={(e) => setClaimForm({ ...claimForm, estimatedBaht: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
              </div>
              <textarea rows={2} placeholder="รายละเอียดอุบัติเหตุ" value={claimForm.accidentDetails} onChange={(e) => setClaimForm({ ...claimForm, accidentDetails: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setInsModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
                <button type="submit" disabled={savingClaim} className="rounded-lg bg-[#2563EB] px-4 py-2 text-white font-medium disabled:opacity-50">
                  {savingClaim ? 'กำลังบันทึก...' : editingClaimId ? 'บันทึกการแก้ไข' : 'บันทึกใบเคลม'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

