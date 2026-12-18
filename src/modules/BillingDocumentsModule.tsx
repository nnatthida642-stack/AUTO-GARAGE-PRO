import React, { useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import {
  FileText, Plus, Trash2, Printer, Save, Copy, Sparkles, Search, Download, X, FileSpreadsheet, Edit3,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useFirestoreCollection } from '../hooks/useFirestoreCollection';
import { DEFAULT_BRANCH_ID, DEFAULT_ORG_ID } from '../lib/constants';
import {
  exportRowsToExcel,
  formatTHB,
  formatThaiBillDate,
  fromSatang,
  normalizeThaiSearch,
  toSatang,
  todayBangkokISO,
} from '../lib/formatters';
import { createAuditDoc, generateDocumentNumber, makeDocId, updateAuditDoc } from '../services/firestoreService';
import type {
  BillingDocType,
  BillingLineItem,
  Customer,
  Invoice,
  JobOrder,
  Quotation,
  Vehicle,
} from '../types/garage';
import { EmptyState, ErrorState, LoadingState } from '../components/common/StateViews';
import {
  BILLING_DOC_TYPE_LABELS,
  DEFAULT_NATCHAROENYONT_ISSUER,
  ThaiBillTemplate,
  type ThaiBillData,
} from '../components/common/ThaiBillTemplate';
import { ResponsivePaperFrame } from '../components/common/ResponsivePaperFrame';

interface DraftLineRow {
  id: string;
  code: string;
  description: string;
  qty: number;
  unit: string;
  unitPriceBaht: number;
}

const DOC_TYPE_TABS: Array<{ key: BillingDocType; label: string; prefix: string; defaultVatMode: 'none' | 'exclude' | 'include' }> = [
  { key: 'cash_bill', label: 'บิลเงินสด', prefix: 'CB', defaultVatMode: 'none' },
  { key: 'receipt', label: 'ใบเสร็จรับเงิน', prefix: 'REC', defaultVatMode: 'none' },
  { key: 'tax_invoice', label: 'บิล VAT / ใบกำกับภาษี', prefix: 'TAX', defaultVatMode: 'exclude' },
  { key: 'receipt_tax_invoice', label: 'ใบเสร็จ / ใบกำกับภาษี', prefix: 'RTV', defaultVatMode: 'exclude' },
  { key: 'invoice', label: 'ใบแจ้งหนี้', prefix: 'INV', defaultVatMode: 'exclude' },
  { key: 'billing_note', label: 'ใบวางบิล', prefix: 'BN', defaultVatMode: 'exclude' },
  { key: 'credit_note', label: 'ใบลดหนี้', prefix: 'CN', defaultVatMode: 'exclude' },
];

export const BillingDocumentsModule: React.FC = () => {
  const { userProfile, activeBranchId, settings, can } = useAuth();
  const orgId = userProfile?.organizationId || DEFAULT_ORG_ID;
  const branchId = !activeBranchId || activeBranchId === 'all' ? DEFAULT_BRANCH_ID : activeBranchId;
  const calendar = settings?.dateCalendar || 'BE';

  const invoicesState = useFirestoreCollection<Invoice>('invoices', { realtime: true });
  const customersState = useFirestoreCollection<Customer>('customers');
  const vehiclesState = useFirestoreCollection<Vehicle>('vehicles');
  const jobsState = useFirestoreCollection<JobOrder>('job_orders');
  const quotationsState = useFirestoreCollection<Quotation>('quotations');

  const [viewMode, setViewMode] = useState<'create' | 'history'>('create');
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [docType, setDocType] = useState<BillingDocType>('cash_bill');
  const [bookNumber, setBookNumber] = useState(DEFAULT_NATCHAROENYONT_ISSUER.bookNumber);
  const [invoiceNumber, setInvoiceNumber] = useState('2102');
  const [docDate, setDocDate] = useState(todayBangkokISO());
  const [dueDate, setDueDate] = useState(todayBangkokISO());

  // Issuer (Default to the uploaded photo's Natcharoenyont header, editable anytime)
  const [issuerName, setIssuerName] = useState(DEFAULT_NATCHAROENYONT_ISSUER.issuerName);
  const [issuerAddress, setIssuerAddress] = useState(DEFAULT_NATCHAROENYONT_ISSUER.issuerAddress);
  const [issuerPhone, setIssuerPhone] = useState(DEFAULT_NATCHAROENYONT_ISSUER.issuerPhone);
  const [issuerTaxId, setIssuerTaxId] = useState(DEFAULT_NATCHAROENYONT_ISSUER.issuerTaxId);

  // Customer & Vehicle
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedJobId, setSelectedJobId] = useState('');
  const [customerBranchType, setCustomerBranchType] = useState<'hq' | 'branch'>('hq');
  const [customerBranchCode, setCustomerBranchCode] = useState('');
  const [customerTaxId, setCustomerTaxId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [vehicleSummary, setVehicleSummary] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<NonNullable<ThaiBillData['paymentMethod']>>('cash');
  const [vatMode, setVatMode] = useState<'none' | 'exclude' | 'include'>('none');
  const [vatRate, setVatRate] = useState(7);
  const [discountBaht, setDiscountBaht] = useState(0);
  const [notes, setNotes] = useState('');

  const [rows, setRows] = useState<DraftLineRow[]>([
    { id: 'r_1', code: '', description: 'ค่าบริการซ่อมบำรุงและตรวจเช็คสภาพรถยนต์', qty: 1, unit: 'รายการ', unitPriceBaht: 1500 },
  ]);

  const [saving, setSaving] = useState(false);
  const [printPreviewModal, setPrintPreviewModal] = useState<{
    bill: ThaiBillData;
    bothCopies: boolean;
  } | null>(null);

  // History Filters
  const [historyFilterType, setHistoryFilterType] = useState<string>('all');
  const [historyQuery, setHistoryQuery] = useState('');

  const handleSelectDocType = (nextType: BillingDocType) => {
    setDocType(nextType);
    if (nextType === 'cash_bill' && issuerTaxId.trim() === '0123565004371') {
      setIssuerTaxId('');
    }
    const meta = DOC_TYPE_TABS.find((t) => t.key === nextType);
    if (meta) {
      setVatMode(meta.defaultVatMode);
    }
  };

  const handleLoadPhotoPreset = () => {
    setEditingInvoiceId(null);
    setDocType('cash_bill');
    setIssuerName(DEFAULT_NATCHAROENYONT_ISSUER.issuerName);
    setIssuerAddress(DEFAULT_NATCHAROENYONT_ISSUER.issuerAddress);
    setIssuerPhone(DEFAULT_NATCHAROENYONT_ISSUER.issuerPhone);
    setIssuerTaxId('');
    setBookNumber('043');
    setInvoiceNumber('2102');
    setDocDate('2026-12-02');
    setCustomerBranchType('hq');
    setCustomerBranchCode('');
    setCustomerTaxId('0105556095724');
    setCustomerName('ที่ทำการไปรษณีย์ปากเกร็ด');
    setCustomerAddress('131/11 หมู่ 2 ตำบลปากเกร็ด อำเภอปากเกร็ด จังหวัดนนทบุรี');
    setPlateNumber('');
    setVehicleSummary('');
    setVatMode('none');
    setPaymentMethod('cash');
    setDiscountBaht(0);
    setRows([
      { id: 'p_1', code: '', description: 'ค่าซ่อมบำรุงและเปลี่ยนอะไหล่รถยนต์ตามรายการ', qty: 1, unit: 'รายการ', unitPriceBaht: 2500 },
    ]);
  };

  const handlePickCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    const cust = customersState.data.find((c) => c.id === custId);
    if (!cust) return;
    setCustomerName(cust.companyName ? `${cust.companyName} (${cust.fullName})` : cust.fullName);
    setCustomerAddress(cust.address || '');
    setCustomerTaxId(cust.taxId || '');
    if (cust.taxBranch && cust.taxBranch !== '00000') {
      setCustomerBranchType('branch');
      setCustomerBranchCode(cust.taxBranch);
    } else {
      setCustomerBranchType('hq');
      setCustomerBranchCode('');
    }
    const veh = vehiclesState.data.find((v) => v.customerId === cust.id);
    if (veh) {
      setPlateNumber(veh.plateNumber);
      setVehicleSummary(`${veh.brand} ${veh.model}`);
    }
  };

  const handlePickJob = (jobId: string) => {
    setSelectedJobId(jobId);
    const job = jobsState.data.find((j) => j.id === jobId);
    if (!job) return;
    handlePickCustomer(job.customerId);
    setPlateNumber(job.plateNumber);
    setVehicleSummary(job.vehicleSummary);

    const linkedQt = quotationsState.data.find((q) => q.id === job.quotationId || q.convertedJobId === job.id);
    if (linkedQt && linkedQt.items?.length) {
      setRows(
        linkedQt.items.map((it, idx) => ({
          id: `qt_${idx}_${Date.now()}`,
          code: it.code || '',
          description: it.description,
          qty: it.qty,
          unit: it.unit,
          unitPriceBaht: fromSatang(it.unitPriceSatang),
        })),
      );
      setDiscountBaht(fromSatang(linkedQt.discountSatang || 0));
    } else {
      setRows([
        {
          id: `job_${Date.now()}`,
          code: job.jobNumber,
          description: job.repairSummary || `ค่าซ่อมบำรุงรถยนต์ (${job.vehicleSummary})`,
          qty: 1,
          unit: 'งาน',
          unitPriceBaht: fromSatang(job.actualRevenueSatang || job.estimatedRevenueSatang || 0),
        },
      ]);
    }
  };

  const computedBill = useMemo<ThaiBillData>(() => {
    const items: BillingLineItem[] = rows
      .filter((r) => r.description.trim() !== '')
      .map((r) => {
        const unitSatang = toSatang(r.unitPriceBaht);
        const totalSatang = Math.round(r.qty * unitSatang);
        return {
          id: r.id,
          code: r.code || undefined,
          description: r.description.trim(),
          qty: Number(r.qty) || 0,
          unit: r.unit || 'รายการ',
          unitPriceSatang: unitSatang,
          totalSatang,
        };
      });

    const rawTotalSatang = items.reduce((sum, it) => sum + it.totalSatang, 0);
    const discountSatang = Math.min(rawTotalSatang, Math.max(0, toSatang(discountBaht)));
    const netAmountSatang = Math.max(0, rawTotalSatang - discountSatang);

    let subtotalSatang = netAmountSatang;
    let vatSatang = 0;
    let grandTotalSatang = netAmountSatang;

    if (vatMode === 'exclude') {
      subtotalSatang = netAmountSatang;
      vatSatang = Math.round((netAmountSatang * Number(vatRate || 0)) / 100);
      grandTotalSatang = subtotalSatang + vatSatang;
    } else if (vatMode === 'include') {
      grandTotalSatang = netAmountSatang;
      subtotalSatang = Math.round((netAmountSatang * 100) / (100 + Number(vatRate || 0)));
      vatSatang = grandTotalSatang - subtotalSatang;
    }

    return {
      docType,
      bookNumber: bookNumber.trim() || '043',
      invoiceNumber: invoiceNumber.trim() || '0001',
      docDate,
      dueDate,
      issuerName: issuerName.trim() || DEFAULT_NATCHAROENYONT_ISSUER.issuerName,
      issuerAddress: issuerAddress.trim() || DEFAULT_NATCHAROENYONT_ISSUER.issuerAddress,
      issuerPhone: issuerPhone.trim() || DEFAULT_NATCHAROENYONT_ISSUER.issuerPhone,
      issuerTaxId: docType === 'cash_bill' ? '' : issuerTaxId.trim(),
      customerName: customerName.trim(),
      customerAddress: customerAddress.trim(),
      customerTaxId: customerTaxId.trim(),
      customerBranchType,
      customerBranchCode: customerBranchCode.trim(),
      plateNumber: plateNumber.trim(),
      vehicleSummary: vehicleSummary.trim(),
      items,
      subtotalSatang,
      discountSatang,
      vatMode,
      vatRate: vatMode === 'none' ? 0 : Number(vatRate || 0),
      vatSatang,
      grandTotalSatang,
      paymentMethod,
      notes: notes.trim(),
    };
  }, [
    rows, discountBaht, vatMode, vatRate, docType, bookNumber, invoiceNumber, docDate, dueDate,
    issuerName, issuerAddress, issuerPhone, issuerTaxId, customerName, customerAddress,
    customerTaxId, customerBranchType, customerBranchCode, plateNumber, vehicleSummary,
    paymentMethod, notes,
  ]);

  const handleGenerateNextNumber = async () => {
    if (!userProfile) return;
    const prefix = DOC_TYPE_TABS.find((t) => t.key === docType)?.prefix || 'DOC';
    const nextNo = await generateDocumentNumber(orgId, branchId, userProfile.id, prefix);
    setInvoiceNumber(nextNo);
  };

  const handleSaveDocument = async (openPrintAfter = false) => {
    if (!userProfile || saving) return;
    if (!computedBill.customerName) {
      await Swal.fire({ icon: 'warning', title: 'กรุณาระบุชื่อลูกค้า / นามผู้รับบิล' });
      return;
    }
    if (computedBill.items.length === 0) {
      await Swal.fire({ icon: 'warning', title: 'กรุณาเพิ่มรายการอย่างน้อย 1 รายการ' });
      return;
    }
    if (!editingInvoiceId) {
      const dupInv = invoicesState.data.find(
        (i) =>
          i.paymentStatus !== 'voided' &&
          i.docType === docType &&
          (i.bookNumber || DEFAULT_NATCHAROENYONT_ISSUER.bookNumber).trim() === computedBill.bookNumber &&
          i.invoiceNumber.trim().toLowerCase() === computedBill.invoiceNumber.toLowerCase(),
      );
      if (dupInv) {
        const confirmDup = await Swal.fire({
          icon: 'warning',
          title: 'พบเลขที่เอกสารซ้ำในระบบ',
          text: `${BILLING_DOC_TYPE_LABELS[docType]} เล่มที่ ${computedBill.bookNumber} เลขที่ ${computedBill.invoiceNumber} (${dupInv.customerName}) ถูกบันทึกไว้แล้ว ต้องการบันทึกซ้ำหรือไม่?`,
          showCancelButton: true,
          confirmButtonText: 'บันทึกเพิ่ม',
          cancelButtonText: 'ยกเลิก',
        });
        if (!confirmDup.isConfirmed) return;
      }
    }
    setSaving(true);
    try {
      const isPaidDoc = docType === 'cash_bill' || docType === 'receipt' || docType === 'receipt_tax_invoice';
      const job = jobsState.data.find((j) => j.id === selectedJobId);
      const cust = customersState.data.find((c) => c.id === selectedCustomerId);
      const existingInv = editingInvoiceId
        ? invoicesState.data.find((i) => i.id === editingInvoiceId)
        : undefined;

      const payload = {
        invoiceNumber: computedBill.invoiceNumber,
        bookNumber: computedBill.bookNumber,
        docType,
        docDate: computedBill.docDate,
        jobId: job?.id ?? existingInv?.jobId,
        jobNumber: job?.jobNumber ?? existingInv?.jobNumber,
        customerId: cust?.id || existingInv?.customerId || 'walk_in',
        customerName: computedBill.customerName,
        customerAddress: computedBill.customerAddress,
        customerTaxId: computedBill.customerTaxId,
        customerBranchType: computedBill.customerBranchType,
        customerBranchCode: computedBill.customerBranchCode,
        vehicleId: job?.vehicleId ?? existingInv?.vehicleId,
        plateNumber: computedBill.plateNumber,
        vehicleSummary: computedBill.vehicleSummary,
        issuerName: computedBill.issuerName,
        issuerAddress: computedBill.issuerAddress,
        issuerPhone: computedBill.issuerPhone,
        issuerTaxId: computedBill.issuerTaxId,
        vatMode: computedBill.vatMode,
        items: computedBill.items,
        discountSatang: computedBill.discountSatang,
        subtotalSatang: computedBill.subtotalSatang,
        vatRate: computedBill.vatRate,
        vatSatang: computedBill.vatSatang,
        grandTotalSatang: computedBill.grandTotalSatang,
        paidSatang: isPaidDoc ? computedBill.grandTotalSatang : 0,
        balanceDueSatang: isPaidDoc ? 0 : computedBill.grandTotalSatang,
        dueDate: computedBill.dueDate || computedBill.docDate,
        paymentMethod: computedBill.paymentMethod,
        paymentStatus: isPaidDoc ? 'paid' : 'unpaid',
        notes: computedBill.notes || '',
        searchNormalized: normalizeThaiSearch(
          computedBill.invoiceNumber,
          computedBill.bookNumber,
          computedBill.customerName,
          computedBill.plateNumber,
        ),
      };

      if (editingInvoiceId) {
        await updateAuditDoc('invoices', editingInvoiceId, userProfile.id, payload);
        setEditingInvoiceId(null);
      } else {
        const invId = makeDocId('bill');
        await createAuditDoc(
          'invoices',
          invId,
          orgId,
          branchId,
          userProfile.id,
          payload,
          'posted',
        );
      }

      await Swal.fire({
        icon: 'success',
        title: editingInvoiceId
          ? `แก้ไข ${BILLING_DOC_TYPE_LABELS[docType]} สำเร็จ`
          : `บันทึก ${BILLING_DOC_TYPE_LABELS[docType]} สำเร็จ`,
        text: `เล่มที่ ${computedBill.bookNumber} เลขที่ ${computedBill.invoiceNumber}`,
        timer: 1500,
        showConfirmButton: false,
      });

      if (openPrintAfter) {
        setPrintPreviewModal({ bill: computedBill, bothCopies: false });
      }
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'บันทึกเอกสารไม่สำเร็จ',
        text: err instanceof Error ? err.message : '',
      });
    } finally {
      setSaving(false);
    }
  };

  const invoiceToThaiBill = (inv: Invoice): ThaiBillData => {
    const items: BillingLineItem[] = inv.items?.length
      ? inv.items
      : [
          {
            id: 'fallback_1',
            code: inv.jobNumber,
            description: `${BILLING_DOC_TYPE_LABELS[inv.docType] || 'ค่าบริการซ่อมรถยนต์'}${inv.plateNumber ? ` (${inv.plateNumber})` : ''}`,
            qty: 1,
            unit: 'รายการ',
            unitPriceSatang: inv.subtotalSatang,
            totalSatang: inv.subtotalSatang,
          },
        ];
    return {
      docType: inv.docType,
      bookNumber: inv.bookNumber || DEFAULT_NATCHAROENYONT_ISSUER.bookNumber,
      invoiceNumber: inv.invoiceNumber,
      docDate: inv.docDate || inv.dueDate || todayBangkokISO(),
      dueDate: inv.dueDate,
      issuerName: inv.issuerName || DEFAULT_NATCHAROENYONT_ISSUER.issuerName,
      issuerAddress: inv.issuerAddress || DEFAULT_NATCHAROENYONT_ISSUER.issuerAddress,
      issuerPhone: inv.issuerPhone || DEFAULT_NATCHAROENYONT_ISSUER.issuerPhone,
      issuerTaxId: inv.docType === 'cash_bill' || inv.issuerTaxId === '0123565004371' ? '' : inv.issuerTaxId || '',
      customerName: inv.customerName,
      customerAddress: inv.customerAddress || '',
      customerTaxId: inv.customerTaxId || '',
      customerBranchType: inv.customerBranchType || 'hq',
      customerBranchCode: inv.customerBranchCode || '',
      plateNumber: inv.plateNumber || '',
      vehicleSummary: inv.vehicleSummary || '',
      items,
      subtotalSatang: inv.subtotalSatang,
      discountSatang: inv.discountSatang || 0,
      vatMode: inv.vatMode || (inv.vatSatang > 0 ? 'exclude' : 'none'),
      vatRate: inv.vatRate || 0,
      vatSatang: inv.vatSatang || 0,
      grandTotalSatang: inv.grandTotalSatang,
      paymentMethod: inv.paymentMethod || 'cash',
      notes: inv.notes,
    };
  };

  const populateEditorFromSaved = (inv: Invoice) => {
    const b = invoiceToThaiBill(inv);
    setDocType(b.docType);
    setBookNumber(b.bookNumber);
    setInvoiceNumber(b.invoiceNumber);
    setDocDate(b.docDate);
    setDueDate(b.dueDate || b.docDate);
    setIssuerName(b.issuerName);
    setIssuerAddress(b.issuerAddress);
    setIssuerPhone(b.issuerPhone);
    setIssuerTaxId(b.issuerTaxId);
    setCustomerName(b.customerName);
    setCustomerAddress(b.customerAddress);
    setCustomerTaxId(b.customerTaxId);
    setCustomerBranchType(b.customerBranchType);
    setCustomerBranchCode(b.customerBranchCode);
    setPlateNumber(b.plateNumber);
    setVehicleSummary(b.vehicleSummary || '');
    setVatMode(b.vatMode);
    setVatRate(b.vatRate || 7);
    setDiscountBaht(fromSatang(b.discountSatang));
    setPaymentMethod(b.paymentMethod || 'cash');
    setNotes(b.notes || '');
    setRows(
      b.items.map((it, idx) => ({
        id: it.id || `dup_${idx}`,
        code: it.code || '',
        description: it.description,
        qty: it.qty,
        unit: it.unit,
        unitPriceBaht: fromSatang(it.unitPriceSatang),
      })),
    );
    setViewMode('create');
  };

  const handleLoadFromSaved = (inv: Invoice) => {
    setEditingInvoiceId(null);
    populateEditorFromSaved(inv);
  };

  const handleEditSaved = (inv: Invoice) => {
    setEditingInvoiceId(inv.id);
    populateEditorFromSaved(inv);
  };

  const handleDeleteSaved = async (inv: Invoice) => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบเอกสารเลขที่ ${inv.invoiceNumber}?`,
      text: `${BILLING_DOC_TYPE_LABELS[inv.docType] || inv.docType} · ${inv.customerName}`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบเอกสาร',
      cancelButtonText: 'ยกเลิก',
    });
    if (!confirm.isConfirmed) return;
    try {
      await updateAuditDoc('invoices', inv.id, userProfile.id, {
        isDeleted: true,
        status: 'voided',
        paymentStatus: 'voided',
        balanceDueSatang: 0,
      });
      if (editingInvoiceId === inv.id) {
        setEditingInvoiceId(null);
      }
      await Swal.fire({ icon: 'success', title: 'ลบเอกสารเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ลบเอกสารไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  const filteredHistory = useMemo(() => {
    const q = normalizeThaiSearch(historyQuery);
    return invoicesState.data.filter((inv) => {
      if (historyFilterType !== 'all' && inv.docType !== historyFilterType) return false;
      if (!q) return true;
      return normalizeThaiSearch(
        inv.invoiceNumber,
        inv.bookNumber,
        inv.customerName,
        inv.plateNumber,
      ).includes(q);
    });
  }, [invoicesState.data, historyFilterType, historyQuery]);

  if (invoicesState.loading) return <LoadingState label="กำลังโหลดระบบออกเอกสาร..." />;
  if (invoicesState.error) return <ErrorState message={invoicesState.error} />;

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0F172A] dark:text-white flex items-center gap-2">
            <FileText className="h-5 w-5 text-[#2563EB]" /> ระบบออกบิล ใบเสร็จ บิล VAT และใบแจ้งหนี้
          </h2>
          <p className="text-xs text-slate-500">
            ออกบิลเงินสด ใบเสร็จรับเงิน ใบกำกับภาษี (VAT 7%) ใบแจ้งหนี้ ใบวางบิล พร้อมแบบฟอร์มมาตรฐานเล่มที่/เลขที่ สั่งพิมพ์ได้ทันที
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('create')}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                viewMode === 'create' ? 'bg-white dark:bg-slate-900 text-[#2563EB] shadow-sm' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              ออกบิล & ตัวอย่างพิมพ์
            </button>
            <button
              type="button"
              onClick={() => setViewMode('history')}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                viewMode === 'history' ? 'bg-white dark:bg-slate-900 text-[#2563EB] shadow-sm' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              ประวัติเอกสาร ({invoicesState.data.length})
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'create' ? (
        <div className="no-print space-y-4">
          {/* Document Type Pills + Preset Button */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3">
            <div className="flex flex-wrap gap-1.5">
              {DOC_TYPE_TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => handleSelectDocType(t.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    docType === t.key
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleLoadPhotoPreset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-100"
            >
              <Sparkles className="h-3.5 w-3.5" /> โหลดตัวอย่างบิลตามรูป (ณัฐเจริญยนต์)
            </button>
          </div>

          {/* Editing Banner */}
          {editingInvoiceId && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-xs">
              <div className="font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <Edit3 className="h-4 w-4" /> กำลังแก้ไขเอกสารเดิม: เล่มที่ {bookNumber} เลขที่ {invoiceNumber}
              </div>
              <button
                type="button"
                onClick={() => setEditingInvoiceId(null)}
                className="rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-3 py-1 font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-100"
              >
                ยกเลิกการแก้ไข (บันทึกเป็นใบใหม่)
              </button>
            </div>
          )}

          {/* Main Split: Left Form + Right Live Paper Preview */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Left Editor */}
            <div className="xl:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-4 text-xs">
              {/* Quick Autofill from CRM / Job */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block font-semibold mb-1 text-slate-600 dark:text-slate-300">ดึงจากใบสั่งซ่อม</label>
                  <select
                    value={selectedJobId}
                    onChange={(e) => handlePickJob(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  >
                    <option value="">-- เลือกใบสั่งซ่อม (ถ้ามี) --</option>
                    {jobsState.data.map((j) => (
                      <option key={j.id} value={j.id}>{j.jobNumber} · {j.plateNumber}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-600 dark:text-slate-300">ดึงจากทะเบียนลูกค้า</label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => handlePickCustomer(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  >
                    <option value="">-- เลือกลูกค้า --</option>
                    {customersState.data.map((c) => (
                      <option key={c.id} value={c.id}>{c.fullName}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Book / Number / Date */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block font-medium mb-1">เล่มที่</label>
                  <input value={bookNumber} onChange={(e) => setBookNumber(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block font-medium mb-1 flex items-center justify-between">
                    <span>เลขที่</span>
                    <button type="button" onClick={() => void handleGenerateNextNumber()} className="text-[10px] text-[#2563EB] hover:underline">
                      รันเลข
                    </button>
                  </label>
                  <input value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono" />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block font-medium mb-1">วันที่</label>
                  <input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5" />
                </div>
              </div>

              {/* Issuer / Shop Info */}
              <details className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                <summary className="cursor-pointer font-semibold text-slate-700 dark:text-slate-300">
                  ข้อมูลหัวบิลผู้ประกอบการ ({issuerName})
                </summary>
                <div className="mt-2.5 space-y-2">
                  <input value={issuerName} onChange={(e) => setIssuerName(e.target.value)} placeholder="ชื่อร้าน / บริษัท" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5" />
                  <input value={issuerAddress} onChange={(e) => setIssuerAddress(e.target.value)} placeholder="ที่อยู่" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5" />
                  <div className="grid grid-cols-2 gap-2">
                    <input value={issuerPhone} onChange={(e) => setIssuerPhone(e.target.value)} placeholder="เบอร์โทร" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5" />
                    <input
                      value={docType === 'cash_bill' ? '' : issuerTaxId}
                      onChange={(e) => setIssuerTaxId(e.target.value)}
                      disabled={docType === 'cash_bill'}
                      placeholder={docType === 'cash_bill' ? 'ไม่แสดงเลขภาษีบนบิลเงินสด' : 'เลขผู้เสียภาษี (ถ้ามี)'}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>
              </details>

              {/* Customer Info */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" checked={customerBranchType === 'hq'} onChange={() => setCustomerBranchType('hq')} />
                    สำนักงานใหญ่
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" checked={customerBranchType === 'branch'} onChange={() => setCustomerBranchType('branch')} />
                    สาขา
                  </label>
                  {customerBranchType === 'branch' && (
                    <input
                      value={customerBranchCode}
                      onChange={(e) => setCustomerBranchCode(e.target.value)}
                      placeholder="รหัส/ชื่อสาขา"
                      className="w-28 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                    />
                  )}
                  <input
                    value={customerTaxId}
                    onChange={(e) => setCustomerTaxId(e.target.value)}
                    placeholder="เลขประจำตัวผู้เสียภาษีลูกค้า"
                    className="flex-1 min-w-[160px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">นามลูกค้า / หน่วยงาน *</label>
                  <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="ชื่อ-สกุล หรือ ชื่อบริษัท/หน่วยงาน" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block font-medium mb-1">ที่อยู่ลูกค้า</label>
                  <input value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} placeholder="ที่อยู่..." className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium mb-1">ทะเบียนรถ</label>
                    <input value={plateNumber} onChange={(e) => setPlateNumber(e.target.value)} placeholder="เช่น 7กข 4521" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5" />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">รุ่นรถ (ไม่บังคับ)</label>
                    <input value={vehicleSummary} onChange={(e) => setVehicleSummary(e.target.value)} placeholder="Toyota Camry" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5" />
                  </div>
                </div>
              </div>

              {/* Line Items */}
              <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold">รายการสินค้า / ค่าบริการ</span>
                  <button
                    type="button"
                    onClick={() =>
                      setRows((prev) => [
                        ...prev,
                        { id: `r_${Date.now()}`, code: '', description: '', qty: 1, unit: 'รายการ', unitPriceBaht: 0 },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 font-semibold text-[#2563EB]"
                  >
                    <Plus className="h-3 w-3" /> เพิ่มแถว
                  </button>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {rows.map((r, idx) => (
                    <div key={r.id} className="grid grid-cols-12 gap-1.5 items-center rounded-lg border border-slate-200 dark:border-slate-800 p-2">
                      <input
                        value={r.description}
                        onChange={(e) =>
                          setRows((prev) => prev.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it)))
                        }
                        placeholder="รายการค่าซ่อม / อะไหล่"
                        className="col-span-12 sm:col-span-5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                      />
                      <input
                        type="number"
                        min={1}
                        step="any"
                        value={r.qty}
                        onChange={(e) =>
                          setRows((prev) => prev.map((it, i) => (i === idx ? { ...it, qty: Number(e.target.value) } : it)))
                        }
                        className="col-span-3 sm:col-span-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-right tabular-nums"
                      />
                      <input
                        value={r.unit}
                        onChange={(e) =>
                          setRows((prev) => prev.map((it, i) => (i === idx ? { ...it, unit: e.target.value } : it)))
                        }
                        className="col-span-3 sm:col-span-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-center"
                      />
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={r.unitPriceBaht}
                        onChange={(e) =>
                          setRows((prev) => prev.map((it, i) => (i === idx ? { ...it, unitPriceBaht: Number(e.target.value) } : it)))
                        }
                        className="col-span-5 sm:col-span-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-right tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => setRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))}
                        className="col-span-1 text-slate-400 hover:text-[#EF4444] flex justify-center"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* VAT, Discount, Payment Method */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                <div className="col-span-2">
                  <label className="block font-medium mb-1">การคำนวณ VAT</label>
                  <select
                    value={vatMode}
                    onChange={(e) => setVatMode(e.target.value as ThaiBillData['vatMode'])}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                  >
                    <option value="none">ไม่คิด VAT (บิลเงินสด / ทั่วไป)</option>
                    <option value="exclude">เพิ่ม VAT {vatRate}% (แยกนอก)</option>
                    <option value="include">รวม VAT {vatRate}% แล้ว (ถอด VAT ใน)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">ส่วนลด (บาท)</label>
                  <input
                    type="number"
                    min={0}
                    value={discountBaht}
                    onChange={(e) => setDiscountBaht(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-right tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">ชำระโดย</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as NonNullable<ThaiBillData['paymentMethod']>)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                  >
                    <option value="cash">เงินสด</option>
                    <option value="transfer">โอนเงิน</option>
                    <option value="qr">QR พร้อมเพย์</option>
                    <option value="credit_card">บัตรเครดิต</option>
                    <option value="credit">เครดิต / วางบิล</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium mb-1">หมายเหตุท้ายบิล</label>
                <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="หมายเหตุเพิ่มเติม (ถ้ามี)" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5" />
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-2 pt-2">
                {((editingInvoiceId && can('billing_docs', 'edit')) || (!editingInvoiceId && can('billing_docs', 'create'))) && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveDocument(false)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" />{' '}
                    {saving ? 'กำลังบันทึก...' : editingInvoiceId ? 'บันทึกการแก้ไขเอกสาร' : 'บันทึกเอกสาร'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPrintPreviewModal({ bill: computedBill, bothCopies: false })}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F172A] dark:bg-slate-700 px-4 py-2.5 font-semibold text-white hover:bg-slate-800"
                >
                  <Printer className="h-4 w-4" /> พิมพ์บิล
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewModal({ bill: computedBill, bothCopies: true })}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2.5 font-semibold"
                >
                  ต้นฉบับ + สำเนา
                </button>
              </div>
            </div>

            {/* Right Live Paper Bill Preview */}
            <div className="xl:col-span-7 space-y-2 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
                <span>ตัวอย่างหน้าตาบิลจริง (Live Preview — อัปเดตอัตโนมัติตามข้อมูล)</span>
                <span className="font-bold text-[#2563EB] tabular-nums">ยอดสุทธิ {formatTHB(computedBill.grandTotalSatang)}</span>
              </div>
              <ResponsivePaperFrame>
                <ThaiBillTemplate bill={computedBill} copyLabel="ต้นฉบับ" calendar={calendar} />
              </ResponsivePaperFrame>
            </div>
          </div>
        </div>
      ) : (
        /* Saved Document History */
        <div className="no-print space-y-4">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="ค้นหาเลขที่บิล, เล่มที่, ชื่อลูกค้า, ทะเบียนรถ..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-3 py-2 text-xs"
                />
              </div>
              <select
                value={historyFilterType}
                onChange={(e) => setHistoryFilterType(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
              >
                <option value="all">ทุกประเภทเอกสาร</option>
                {DOC_TYPE_TABS.map((t) => (
                  <option key={t.key} value={t.key}>{t.label}</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel(
                  filteredHistory.map((i) => ({
                    ประเภท: BILLING_DOC_TYPE_LABELS[i.docType] || i.docType,
                    เล่มที่: i.bookNumber || '-',
                    เลขที่: i.invoiceNumber,
                    วันที่: formatThaiBillDate(i.docDate || i.dueDate, calendar),
                    ลูกค้า: i.customerName,
                    ทะเบียนรถ: i.plateNumber || '-',
                    ก่อนภาษี: fromSatang(i.subtotalSatang),
                    VAT: fromSatang(i.vatSatang),
                    รวมสุทธิ: fromSatang(i.grandTotalSatang),
                    สถานะ: i.paymentStatus,
                  })),
                  `garage_bills_${todayBangkokISO()}`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium"
            >
              <Download className="h-4 w-4 text-[#22C55E]" /> ส่งออก Excel
            </button>
          </div>

          {filteredHistory.length === 0 ? (
            <EmptyState
              title="ยังไม่มีประวัติเอกสารที่ค้นหา"
              description="กดปุ่มออกบิล & ตัวอย่างพิมพ์ เพื่อสร้างบิลเงินสด ใบเสร็จ หรือบิล VAT รายการแรก"
              actionLabel="ไปหน้าออกบิล"
              onAction={() => setViewMode('create')}
            />
          ) : (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4 text-left font-semibold">เล่มที่ / เลขที่</th>
                    <th className="py-3 px-4 text-left font-semibold">ประเภทเอกสาร</th>
                    <th className="py-3 px-4 text-left font-semibold">วันที่</th>
                    <th className="py-3 px-4 text-left font-semibold">ลูกค้า / ทะเบียน</th>
                    <th className="py-3 px-4 text-right font-semibold">VAT</th>
                    <th className="py-3 px-4 text-right font-semibold">รวมสุทธิ</th>
                    <th className="py-3 px-4 text-left font-semibold">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredHistory.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono font-semibold text-[#2563EB]">
                        {inv.bookNumber ? `${inv.bookNumber}/` : ''}
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-3 px-4 font-medium">
                        {BILLING_DOC_TYPE_LABELS[inv.docType] || inv.docType}
                      </td>
                      <td className="py-3 px-4 text-slate-500">
                        {formatThaiBillDate(inv.docDate || inv.dueDate, calendar)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium">{inv.customerName}</div>
                        {inv.plateNumber && <div className="text-[11px] text-slate-500">ทะเบียน {inv.plateNumber}</div>}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-500">
                        {inv.vatSatang > 0 ? formatTHB(inv.vatSatang) : '-'}
                      </td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums">
                        {formatTHB(inv.grandTotalSatang)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPrintPreviewModal({ bill: invoiceToThaiBill(inv), bothCopies: false })}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-1 hover:border-[#2563EB]"
                          >
                            <Printer className="h-3.5 w-3.5" /> พิมพ์
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLoadFromSaved(inv)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-1 hover:border-[#22C55E]"
                          >
                            <Copy className="h-3.5 w-3.5" /> คัดลอกแก้ไข
                          </button>
                          {can('billing_docs', 'edit') && (
                            <button
                              type="button"
                              onClick={() => handleEditSaved(inv)}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-1 font-medium text-slate-700 dark:text-slate-200 hover:border-[#2563EB] hover:text-[#2563EB]"
                            >
                              <Edit3 className="h-3.5 w-3.5" /> แก้ไข
                            </button>
                          )}
                          {can('billing_docs', 'delete') && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteSaved(inv)}
                              className="inline-flex items-center gap-1 rounded border border-red-200 dark:border-red-900/50 px-2 py-1 font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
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
        </div>
      )}

      {/* Print Modal (Clean full-page print output, fits desktop/tablet/mobile nicely) */}
      {printPreviewModal && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/60 p-2 sm:p-4 overflow-y-auto print:static print:bg-white print:p-0">
          <div className="w-full max-w-4xl rounded-xl bg-white shadow-2xl overflow-hidden my-auto max-h-[95vh] flex flex-col print:max-h-none print:shadow-none print:rounded-none">
            <div className="no-print shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 sm:px-5 py-2.5 sm:py-3">
              <div className="text-xs sm:text-sm font-bold text-[#0F172A] flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-[#2563EB] shrink-0" />
                <span className="truncate">
                  พิมพ์เอกสาร · {BILLING_DOC_TYPE_LABELS[printPreviewModal.bill.docType]} เลขที่ {printPreviewModal.bill.invoiceNumber}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 mr-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printPreviewModal.bothCopies}
                    onChange={(e) =>
                      setPrintPreviewModal({ ...printPreviewModal, bothCopies: e.target.checked })
                    }
                  />
                  พิมพ์คู่ (ต้นฉบับ + สำเนา)
                </label>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Printer className="h-4 w-4" /> สั่งพิมพ์ / บันทึก PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewModal(null)}
                  className="rounded-lg p-1.5 sm:p-2 text-slate-500 hover:bg-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto flex-1 p-2 sm:p-6 space-y-6 bg-slate-100/70 print:overflow-visible print:p-0 print:bg-white">
              <ResponsivePaperFrame>
                <ThaiBillTemplate bill={printPreviewModal.bill} copyLabel="ต้นฉบับ" calendar={calendar} />
              </ResponsivePaperFrame>
              {printPreviewModal.bothCopies && (
                <div className="print-page-break pt-2 print:pt-0">
                  <ResponsivePaperFrame>
                    <ThaiBillTemplate bill={printPreviewModal.bill} copyLabel="สำเนา" calendar={calendar} />
                  </ResponsivePaperFrame>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
