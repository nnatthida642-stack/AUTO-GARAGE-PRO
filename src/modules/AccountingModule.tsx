import React, { useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import {
  Wallet, Plus, Printer, CheckCircle2, FileSpreadsheet, Receipt, FileX, Edit3, Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useFirestoreCollection } from '../hooks/useFirestoreCollection';
import { DEFAULT_BRANCH_ID, DEFAULT_ORG_ID } from '../lib/constants';
import {
  calcJobProfitability,
  exportRowsToExcel,
  formatTHB,
  formatThaiDate,
  fromSatang,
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
import type { Customer, ExpenseRecord, Invoice, JobOrder, PaymentRecord } from '../types/garage';
import { EmptyState, ErrorState, LoadingState } from '../components/common/StateViews';
import { A4DocumentModal, type A4DocumentPayload } from '../components/common/A4DocumentModal';
import { BILLING_DOC_TYPE_LABELS } from '../components/common/ThaiBillTemplate';

export const AccountingModule: React.FC = () => {
  const { userProfile, activeBranchId, organization, settings, can } = useAuth();
  const orgId = userProfile?.organizationId || DEFAULT_ORG_ID;
  const branchId = !activeBranchId || activeBranchId === 'all' ? DEFAULT_BRANCH_ID : activeBranchId;
  const calendar = settings?.dateCalendar || 'BE';
  const defaultVat = organization?.vatRate ?? settings?.vatRate ?? 7;

  const invoicesState = useFirestoreCollection<Invoice>('invoices', { realtime: true });
  const paymentsState = useFirestoreCollection<PaymentRecord>('payments', { realtime: true });
  const expensesState = useFirestoreCollection<ExpenseRecord>('expenses', { realtime: true });
  const jobsState = useFirestoreCollection<JobOrder>('job_orders');
  const customersState = useFirestoreCollection<Customer>('customers');

  const [tab, setTab] = useState<'invoices' | 'payments' | 'expenses' | 'profitability'>('invoices');
  const [a4Doc, setA4Doc] = useState<A4DocumentPayload | null>(null);

  // Invoice Modal
  const [invModalOpen, setInvModalOpen] = useState(false);
  const [savingInv, setSavingInv] = useState(false);
  const [invForm, setInvForm] = useState({
    docType: 'tax_invoice' as Invoice['docType'],
    jobId: '',
    customerId: '',
    subtotalBaht: 0,
    vatRate: defaultVat,
    dueDate: todayBangkokISO(),
  });

  // Payment Modal (Always requires explicit staff verification before clearing balance)
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [savingPay, setSavingPay] = useState(false);
  const [payForm, setPayForm] = useState({
    invoiceId: '',
    payerType: 'customer' as PaymentRecord['payerType'],
    method: 'transfer' as PaymentRecord['method'],
    amountBaht: 0,
    slipUrl: '',
    verifyImmediately: true,
  });

  // Expense Modal
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [editingExpId, setEditingExpId] = useState<string | null>(null);
  const [savingExp, setSavingExp] = useState(false);
  const [expForm, setExpForm] = useState({
    category: 'ค่าอะไหล่/วัสดุสิ้นเปลือง',
    payee: '',
    amountBaht: 0,
    expenseDate: todayBangkokISO(),
    jobId: '',
    description: '',
  });

  const totals = useMemo(() => {
    const totalInvoiced = invoicesState.data
      .filter((i) => i.paymentStatus !== 'voided' && i.docType !== 'credit_note')
      .reduce((s, i) => s + Number(i.grandTotalSatang || 0), 0);
    const totalCollected = paymentsState.data
      .filter((p) => p.verifiedByStaff)
      .reduce((s, p) => s + Number(p.amountSatang || 0), 0);
    const totalReceivable = invoicesState.data
      .filter((i) => i.paymentStatus !== 'voided' && i.docType !== 'credit_note')
      .reduce((s, i) => s + Number(i.balanceDueSatang || 0), 0);
    const totalExpenses = expensesState.data.reduce((s, e) => s + Number(e.amountSatang || 0), 0);
    return { totalInvoiced, totalCollected, totalReceivable, totalExpenses };
  }, [invoicesState.data, paymentsState.data, expensesState.data]);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingInv) return;
    const job = jobsState.data.find((j) => j.id === invForm.jobId);
    const cust = customersState.data.find((c) => c.id === (job?.customerId || invForm.customerId));
    if (!cust) {
      await Swal.fire({ icon: 'warning', title: 'กรุณาเลือกลูกค้าหรือใบสั่งซ่อม' });
      return;
    }
    if (job) {
      const existingInv = invoicesState.data.find(
        (i) => i.jobId === job.id && i.docType === invForm.docType && i.paymentStatus !== 'voided',
      );
      if (existingInv) {
        const confirmDup = await Swal.fire({
          icon: 'warning',
          title: 'พบเอกสารประเภทเดียวกันสำหรับใบงานนี้แล้ว',
          text: `ใบงาน ${job.jobNumber} มีเอกสารเลขที่ ${existingInv.invoiceNumber} อยู่แล้ว ต้องการออกเพิ่มอีกฉบับหรือไม่?`,
          showCancelButton: true,
          confirmButtonText: 'ออกเอกสารเพิ่ม',
          cancelButtonText: 'ยกเลิก',
        });
        if (!confirmDup.isConfirmed) return;
      }
    }

    setSavingInv(true);
    try {
      const subtotalSatang = toSatang(invForm.subtotalBaht);
      const vatSatang = Math.round((subtotalSatang * Number(invForm.vatRate || 0)) / 100);
      const grandTotalSatang = subtotalSatang + vatSatang;

      const prefixMap: Record<Invoice['docType'], string> = {
        cash_bill: 'CB',
        receipt: 'REC',
        tax_invoice: 'TAX',
        receipt_tax_invoice: 'RTV',
        invoice: 'INV',
        billing_note: 'BN',
        deposit: 'DEP',
        credit_note: 'CN',
      };

      const invId = makeDocId('inv');
      const invoiceNumber = await generateDocumentNumber(orgId, branchId, userProfile.id, prefixMap[invForm.docType]);
      await createAuditDoc(
        'invoices',
        invId,
        orgId,
        branchId,
        userProfile.id,
        {
          invoiceNumber,
          docType: invForm.docType,
          jobId: job?.id,
          jobNumber: job?.jobNumber,
          customerId: cust.id,
          customerName: cust.fullName,
          vehicleId: job?.vehicleId,
          plateNumber: job?.plateNumber,
          subtotalSatang,
          vatRate: Number(invForm.vatRate || 0),
          vatSatang,
          grandTotalSatang,
          paidSatang: 0,
          balanceDueSatang: grandTotalSatang,
          dueDate: invForm.dueDate,
          paymentStatus: 'unpaid',
        },
        'posted',
      );

      if (job) {
        await updateAuditDoc('job_orders', job.id, userProfile.id, {
          actualRevenueSatang: subtotalSatang,
        });
      }

      setInvModalOpen(false);
      await Swal.fire({ icon: 'success', title: 'ออกเอกสารบัญชีสำเร็จ', text: `เลขที่ ${invoiceNumber}` });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ออกเอกสารบัญชีไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setSavingInv(false);
    }
  };

  const applyVerifiedPaymentToInvoice = async (invoice: Invoice, amountSatang: number) => {
    if (!userProfile) return;
    const newPaid = Math.min(invoice.grandTotalSatang, Number(invoice.paidSatang || 0) + amountSatang);
    const newBalance = Math.max(0, invoice.grandTotalSatang - newPaid);
    const paymentStatus: Invoice['paymentStatus'] =
      newBalance === 0 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';
    await updateAuditDoc('invoices', invoice.id, userProfile.id, {
      paidSatang: newPaid,
      balanceDueSatang: newBalance,
      paymentStatus,
    });
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingPay) return;
    const inv = invoicesState.data.find((i) => i.id === payForm.invoiceId);
    if (!inv) {
      await Swal.fire({ icon: 'warning', title: 'กรุณาเลือกใบแจ้งหนี้' });
      return;
    }
    const amountSatang = toSatang(payForm.amountBaht);
    if (amountSatang <= 0) return;

    setSavingPay(true);
    try {
      const payId = makeDocId('pay');
      const receiptNumber = await generateDocumentNumber(orgId, branchId, userProfile.id, 'REC');
      const verified = Boolean(payForm.verifyImmediately && can('accounting', 'approve'));

      await createAuditDoc(
        'payments',
        payId,
        orgId,
        branchId,
        userProfile.id,
        {
          receiptNumber,
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          jobId: inv.jobId,
          payerType: payForm.payerType,
          payerName: payForm.payerType === 'insurance' ? `บริษัทประกัน (${inv.customerName})` : inv.customerName,
          method: payForm.method,
          amountSatang,
          paidAt: new Date().toISOString(),
          slipUrl: payForm.slipUrl,
          verifiedByStaff: verified,
          verifiedByName: verified ? userProfile.displayName : undefined,
        },
        verified ? 'posted' : 'pending_verify',
      );

      if (verified) {
        await applyVerifiedPaymentToInvoice(inv, amountSatang);
      }

      setPayModalOpen(false);
      await Swal.fire({
        icon: 'success',
        title: verified ? 'รับชำระเงินและออกใบเสร็จสำเร็จ' : 'บันทึกสลิปแล้ว (รอเจ้าหน้าที่ตรวจสอบยอด)',
        text: `เลขที่ใบเสร็จ ${receiptNumber}`,
      });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'บันทึกรับชำระไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setSavingPay(false);
    }
  };

  const handleVerifyPendingPayment = async (p: PaymentRecord) => {
    if (!userProfile) return;
    const inv = invoicesState.data.find((i) => i.id === p.invoiceId);
    if (!inv) return;
    try {
      await updateAuditDoc('payments', p.id, userProfile.id, {
        verifiedByStaff: true,
        verifiedByName: userProfile.displayName,
        status: 'posted',
      });
      await applyVerifiedPaymentToInvoice(inv, p.amountSatang);
      await Swal.fire({ icon: 'success', title: 'ยืนยันยอดรับชำระเรียบร้อยแล้ว' });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ยืนยันยอดไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  const handleIssueCreditNote = async (inv: Invoice) => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: `ออกใบลดหนี้ (Credit Note) ยกเลิก ${inv.invoiceNumber}?`,
      text: 'เอกสารบัญชีที่อนุมัติแล้วไม่สามารถแก้ไขทับได้ ระบบจะออกใบลดหนี้เพื่อปรับยอดทางบัญชี',
      showCancelButton: true,
      confirmButtonText: 'ออกใบลดหนี้',
      cancelButtonText: 'ยกเลิก',
    });
    if (!confirm.isConfirmed) return;

    try {
      const cnNumber = await generateDocumentNumber(orgId, branchId, userProfile.id, 'CN');
      await createAuditDoc(
        'credit_notes',
        makeDocId('cn'),
        orgId,
        branchId,
        userProfile.id,
        {
          creditNoteNumber: cnNumber,
          referenceInvoiceId: inv.id,
          referenceInvoiceNumber: inv.invoiceNumber,
          customerId: inv.customerId,
          customerName: inv.customerName,
          amountSatang: inv.grandTotalSatang,
        },
        'posted',
      );
      await updateAuditDoc('invoices', inv.id, userProfile.id, {
        paymentStatus: 'voided',
        balanceDueSatang: 0,
        status: 'voided',
      });
      await Swal.fire({ icon: 'success', title: 'ออกใบลดหนี้สำเร็จ', text: `เลขที่ ${cnNumber}` });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ออกใบลดหนี้ไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  const handleDeleteInvoice = async (inv: Invoice) => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบเอกสาร ${inv.invoiceNumber}?`,
      text: `${inv.customerName} · ยอด ${formatTHB(inv.grandTotalSatang)}`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบเอกสาร',
      cancelButtonText: 'ยกเลิก',
    });
    if (!confirm.isConfirmed) return;
    try {
      await softDeleteAuditDoc('invoices', inv.id, orgId, branchId, userProfile.id, `ลบเอกสารบัญชี ${inv.invoiceNumber}`);
      await Swal.fire({ icon: 'success', title: 'ลบเอกสารเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ลบเอกสารไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  const openNewExpense = () => {
    setEditingExpId(null);
    setExpForm({
      category: 'ค่าอะไหล่/วัสดุสิ้นเปลือง',
      payee: '',
      amountBaht: 0,
      expenseDate: todayBangkokISO(),
      jobId: '',
      description: '',
    });
    setExpModalOpen(true);
  };

  const openEditExpense = (ex: ExpenseRecord) => {
    setEditingExpId(ex.id);
    setExpForm({
      category: ex.category,
      payee: ex.payee,
      amountBaht: fromSatang(ex.amountSatang || 0),
      expenseDate: ex.expenseDate || todayBangkokISO(),
      jobId: ex.jobId || '',
      description: ex.description || '',
    });
    setExpModalOpen(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingExp) return;
    if (!editingExpId) {
      const amtSatang = toSatang(expForm.amountBaht);
      const dupExp = expensesState.data.find(
        (ex) =>
          ex.expenseDate === expForm.expenseDate &&
          ex.payee.trim() === expForm.payee.trim() &&
          ex.amountSatang === amtSatang,
      );
      if (dupExp) {
        const confirmDup = await Swal.fire({
          icon: 'warning',
          title: 'พบรายการค่าใช้จ่ายที่เหมือนกันในวันเดียวกัน',
          text: `${dupExp.voucherNumber} · ${dupExp.payee} (${formatTHB(dupExp.amountSatang)}) ต้องการบันทึกเพิ่มใช่หรือไม่?`,
          showCancelButton: true,
          confirmButtonText: 'บันทึกเพิ่ม',
          cancelButtonText: 'ยกเลิก',
        });
        if (!confirmDup.isConfirmed) return;
      }
    }

    setSavingExp(true);
    try {
      if (editingExpId) {
        await updateAuditDoc('expenses', editingExpId, userProfile.id, {
          category: expForm.category,
          payee: expForm.payee,
          amountSatang: toSatang(expForm.amountBaht),
          expenseDate: expForm.expenseDate,
          jobId: expForm.jobId || undefined,
          description: expForm.description,
        });
        setExpModalOpen(false);
        setEditingExpId(null);
        await Swal.fire({ icon: 'success', title: 'แก้ไขค่าใช้จ่ายสำเร็จ', timer: 1300, showConfirmButton: false });
      } else {
        const voucherNumber = await generateDocumentNumber(orgId, branchId, userProfile.id, 'EXP');
        await createAuditDoc(
          'expenses',
          makeDocId('exp'),
          orgId,
          branchId,
          userProfile.id,
          {
            voucherNumber,
            category: expForm.category,
            payee: expForm.payee,
            amountSatang: toSatang(expForm.amountBaht),
            expenseDate: expForm.expenseDate,
            jobId: expForm.jobId || undefined,
            description: expForm.description,
          },
          'posted',
        );
        setExpModalOpen(false);
        await Swal.fire({ icon: 'success', title: 'บันทึกค่าใช้จ่ายสำเร็จ', text: `เลขที่ ${voucherNumber}` });
      }
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'บันทึกค่าใช้จ่ายไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setSavingExp(false);
    }
  };

  const handleDeleteExpense = async (ex: ExpenseRecord) => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบใบสำคัญจ่าย ${ex.voucherNumber}?`,
      text: `${ex.payee} · ${formatTHB(ex.amountSatang)}`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบรายการ',
      cancelButtonText: 'ยกเลิก',
    });
    if (!confirm.isConfirmed) return;
    try {
      await softDeleteAuditDoc('expenses', ex.id, orgId, branchId, userProfile.id, `ลบค่าใช้จ่าย ${ex.voucherNumber}`);
      await Swal.fire({ icon: 'success', title: 'ลบค่าใช้จ่ายเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ลบค่าใช้จ่ายไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  if (invoicesState.loading || paymentsState.loading || expensesState.loading) {
    return <LoadingState />;
  }
  if (invoicesState.error || paymentsState.error || expensesState.error) {
    return <ErrorState message={invoicesState.error || paymentsState.error || expensesState.error || 'เกิดข้อผิดพลาด'} />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">ระบบบัญชีและการเงินครบวงจร</h2>
          <p className="text-xs text-slate-500">ใบแจ้งหนี้/ใบกำกับภาษี · รับชำระแบ่งจ่าย · ตรวจสอบสลิป · ค่าใช้จ่าย และวิเคราะห์กำไรต่อใบงาน</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() =>
              exportRowsToExcel(
                invoicesState.data.map((i) => ({
                  เลขที่เอกสาร: i.invoiceNumber,
                  ประเภท: i.docType,
                  ลูกค้า: i.customerName,
                  ทะเบียน: i.plateNumber || '-',
                  ก่อนภาษี: fromSatang(i.subtotalSatang),
                  VAT: fromSatang(i.vatSatang),
                  ยอดสุทธิ: fromSatang(i.grandTotalSatang),
                  ชำระแล้ว: fromSatang(i.paidSatang),
                  ค้างชำระ: fromSatang(i.balanceDueSatang),
                  สถานะ: i.paymentStatus,
                })),
                `accounting_invoices_${todayBangkokISO()}`,
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#22C55E]" /> Export Excel
          </button>
          {can('accounting', 'create') && (
            <>
              <button
                onClick={openNewExpense}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
              >
                + บันทึกค่าใช้จ่าย
              </button>
              <button
                onClick={() => {
                  const firstUnpaid = invoicesState.data.find((i) => i.balanceDueSatang > 0);
                  setPayForm({
                    invoiceId: firstUnpaid?.id || '',
                    payerType: 'customer',
                    method: 'transfer',
                    amountBaht: firstUnpaid ? fromSatang(firstUnpaid.balanceDueSatang) : 0,
                    slipUrl: '',
                    verifyImmediately: true,
                  });
                  setPayModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2563EB] text-[#2563EB] px-3 py-2 text-xs font-medium"
              >
                <Receipt className="h-4 w-4" /> รับชำระเงิน
              </button>
              <button
                onClick={() => setInvModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" /> ออกใบแจ้งหนี้ / ใบกำกับภาษี
              </button>
            </>
          )}
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">ยอดวางบิล/แจ้งหนี้รวม</div>
          <div className="text-xl font-bold mt-1 tabular-nums">{formatTHB(totals.totalInvoiced)}</div>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">รับชำระเงินยืนยันแล้ว</div>
          <div className="text-xl font-bold mt-1 text-[#22C55E] tabular-nums">{formatTHB(totals.totalCollected)}</div>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">ยอดค้างรับ (ลูกหนี้/ประกัน)</div>
          <div className="text-xl font-bold mt-1 text-[#F59E0B] tabular-nums">{formatTHB(totals.totalReceivable)}</div>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">ค่าใช้จ่ายดำเนินงาน</div>
          <div className="text-xl font-bold mt-1 text-[#EF4444] tabular-nums">{formatTHB(totals.totalExpenses)}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'invoices' as const, label: 'ใบแจ้งหนี้ / ใบกำกับภาษี' },
          { id: 'payments' as const, label: 'ประวัติรับชำระเงิน' },
          { id: 'expenses' as const, label: 'ใบสำคัญจ่าย / ค่าใช้จ่าย' },
          { id: 'profitability' as const, label: 'ต้นทุนและกำไรต่อใบงาน' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium ${
              tab === t.id
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'invoices' && (
        invoicesState.data.length === 0 ? (
          <EmptyState
            title="ยังไม่มีใบแจ้งหนี้ / ใบกำกับภาษี"
            description="สร้างใบแจ้งหนี้จากใบสั่งซ่อมเพื่อติดตามการรับชำระเงินทั้งเงินสดและเครดิตประกัน"
            actionLabel={can('accounting', 'create') ? 'ออกใบแจ้งหนี้' : undefined}
            onAction={() => setInvModalOpen(true)}
          />
        ) : (
          <div className="overflow-x-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4 text-left font-semibold">เลขที่เอกสาร</th>
                  <th className="py-3 px-4 text-left font-semibold">ลูกค้า / ทะเบียน</th>
                  <th className="py-3 px-4 text-right font-semibold">ยอดรวมสุทธิ</th>
                  <th className="py-3 px-4 text-right font-semibold">ชำระแล้ว</th>
                  <th className="py-3 px-4 text-right font-semibold">ค้างชำระ</th>
                  <th className="py-3 px-4 text-left font-semibold">สถานะ</th>
                  <th className="py-3 px-4 text-right font-semibold">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {invoicesState.data.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-[#2563EB]">{inv.invoiceNumber}</div>
                      <div className="text-[11px] text-slate-500">{inv.jobNumber || '-'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium">{inv.customerName}</div>
                      <div className="text-[11px] text-slate-500">{inv.plateNumber || '-'}</div>
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold">{formatTHB(inv.grandTotalSatang)}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#22C55E]">{formatTHB(inv.paidSatang)}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#F59E0B]">{formatTHB(inv.balanceDueSatang)}</td>
                    <td className="py-3 px-4">
                      <span className={
                        inv.paymentStatus === 'paid' ? 'text-[#22C55E] font-semibold'
                        : inv.paymentStatus === 'voided' ? 'text-slate-400 line-through'
                        : 'text-[#F59E0B] font-semibold'
                      }>
                        {inv.paymentStatus === 'paid' ? 'ชำระครบ' : inv.paymentStatus === 'partial' ? 'ชำระบางส่วน' : inv.paymentStatus === 'voided' ? 'ยกเลิก (CN)' : 'รอชำระ'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                      <button
                        onClick={() =>
                          setA4Doc({
                            docTitle: BILLING_DOC_TYPE_LABELS[inv.docType] || 'ใบแจ้งหนี้ / ใบวางบิล',
                            docNumber: inv.invoiceNumber,
                            docDate: inv.dueDate,
                            customerName: inv.customerName,
                            vehiclePlate: inv.plateNumber,
                            vehicleSummary: inv.jobNumber ? `ใบงาน ${inv.jobNumber}` : '-',
                            items: [
                              {
                                code: inv.jobNumber,
                                description: 'ค่าบริการซ่อมบำรุง เคาะตัวถัง พ่นสี และอะไหล่ตามใบสั่งซ่อม',
                                qty: 1,
                                unit: 'งาน',
                                unitPriceSatang: inv.subtotalSatang,
                                totalSatang: inv.subtotalSatang,
                              },
                            ],
                            subtotalSatang: inv.subtotalSatang,
                            discountSatang: 0,
                            vatRate: inv.vatRate,
                            vatSatang: inv.vatSatang,
                            grandTotalSatang: inv.grandTotalSatang,
                            referenceCollection: 'invoices',
                            referenceId: inv.id,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px]"
                      >
                        <Printer className="h-3 w-3" /> พิมพ์ A4
                      </button>
                      {inv.paymentStatus !== 'voided' && can('accounting', 'approve') && (
                        <button
                          onClick={() => void handleIssueCreditNote(inv)}
                          className="inline-flex items-center gap-1 rounded border border-amber-200 text-amber-600 px-2 py-1 text-[11px]"
                        >
                          <FileX className="h-3 w-3" /> ใบลดหนี้
                        </button>
                      )}
                      {can('accounting', 'delete') && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteInvoice(inv)}
                          className="inline-flex items-center gap-1 rounded border border-red-200 dark:border-red-900/50 text-[#EF4444] px-2 py-1 text-[11px] hover:bg-red-50 dark:hover:bg-red-950/30"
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
        )
      )}

      {tab === 'payments' && (
        paymentsState.data.length === 0 ? (
          <EmptyState title="ยังไม่มีประวัติการรับชำระเงิน" description="บันทึกรายการรับเงินสด โอน QR บัตรเครดิต หรือการจ่ายจากบริษัทประกันภัย" />
        ) : (
          <div className="overflow-x-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4 text-left font-semibold">เลขที่ใบเสร็จ</th>
                  <th className="py-3 px-4 text-left font-semibold">อ้างอิงใบแจ้งหนี้</th>
                  <th className="py-3 px-4 text-left font-semibold">ผู้ชำระ / ช่องทาง</th>
                  <th className="py-3 px-4 text-right font-semibold">จำนวนเงิน</th>
                  <th className="py-3 px-4 text-left font-semibold">สถานะตรวจสอบ</th>
                  <th className="py-3 px-4 text-right font-semibold">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paymentsState.data.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-4 font-mono font-semibold text-[#2563EB]">{p.receiptNumber}</td>
                    <td className="py-3 px-4 font-mono">{p.invoiceNumber}</td>
                    <td className="py-3 px-4">{p.payerName} · {p.method}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-bold text-[#22C55E]">{formatTHB(p.amountSatang)}</td>
                    <td className="py-3 px-4">
                      {p.verifiedByStaff ? (
                        <span className="text-[#22C55E] font-medium">ยืนยันแล้ว ({p.verifiedByName})</span>
                      ) : (
                        <span className="text-[#F59E0B] font-medium">รอเจ้าหน้าที่ตรวจยอดสลิป</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {!p.verifiedByStaff && can('accounting', 'approve') && (
                        <button
                          onClick={() => void handleVerifyPendingPayment(p)}
                          className="inline-flex items-center gap-1 rounded bg-[#22C55E] px-2.5 py-1 text-[11px] text-white"
                        >
                          <CheckCircle2 className="h-3 w-3" /> ยืนยันยอดเงิน
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {tab === 'expenses' && (
        expensesState.data.length === 0 ? (
          <EmptyState
            title="ยังไม่มีรายการค่าใช้จ่าย"
            description="บันทึกค่าใช้จ่ายดำเนินงาน ค่าน้ำ ค่าไฟ ค่าแรงภายนอก หรือค่าซ่อมแซมเครื่องมือ"
            actionLabel={can('accounting', 'create') ? 'บันทึกค่าใช้จ่าย' : undefined}
            onAction={openNewExpense}
          />
        ) : (
          <div className="overflow-x-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4 text-left font-semibold">เลขที่ใบสำคัญจ่าย</th>
                  <th className="py-3 px-4 text-left font-semibold">วันที่</th>
                  <th className="py-3 px-4 text-left font-semibold">หมวดหมู่</th>
                  <th className="py-3 px-4 text-left font-semibold">ผู้รับเงิน / รายละเอียด</th>
                  <th className="py-3 px-4 text-right font-semibold">จำนวนเงิน</th>
                  <th className="py-3 px-4 text-right font-semibold">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {expensesState.data.map((ex) => (
                  <tr key={ex.id}>
                    <td className="py-3 px-4 font-mono font-semibold text-[#2563EB]">{ex.voucherNumber}</td>
                    <td className="py-3 px-4">{formatThaiDate(ex.expenseDate, calendar)}</td>
                    <td className="py-3 px-4">{ex.category}</td>
                    <td className="py-3 px-4">{ex.payee} · <span className="text-slate-500">{ex.description}</span></td>
                    <td className="py-3 px-4 text-right tabular-nums font-bold text-[#EF4444]">{formatTHB(ex.amountSatang)}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {can('accounting', 'edit') && (
                          <button
                            type="button"
                            onClick={() => openEditExpense(ex)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#2563EB] hover:text-[#2563EB]"
                          >
                            <Edit3 className="h-3 w-3" /> แก้ไข
                          </button>
                        )}
                        {can('accounting', 'delete') && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteExpense(ex)}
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
        )
      )}

      {tab === 'profitability' && (
        <div className="overflow-x-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4 text-left font-semibold">ใบงาน / ทะเบียน</th>
                <th className="py-3 px-4 text-right font-semibold">รายได้ (ก่อน VAT)</th>
                <th className="py-3 px-4 text-right font-semibold">ต้นทุนอะไหล่</th>
                <th className="py-3 px-4 text-right font-semibold">ต้นทุนสี</th>
                <th className="py-3 px-4 text-right font-semibold">ต้นทุนค่าแรง</th>
                <th className="py-3 px-4 text-right font-semibold">กำไรขั้นต้น</th>
                <th className="py-3 px-4 text-right font-semibold">Margin %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {jobsState.data.map((j) => {
                const rev = j.actualRevenueSatang || j.estimatedRevenueSatang;
                const prof = calcJobProfitability({
                  revenueBeforeVatSatang: rev,
                  partsCostSatang: j.partsCostSatang || 0,
                  paintCostSatang: j.paintCostSatang || 0,
                  laborCostSatang: j.laborCostSatang || 0,
                  subcontractCostSatang: j.subcontractCostSatang || 0,
                  reworkCostSatang: j.reworkCostSatang || 0,
                });
                return (
                  <tr key={j.id}>
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-[#2563EB]">{j.jobNumber}</div>
                      <div className="text-[11px] text-slate-500">{j.plateNumber}</div>
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">{formatTHB(rev)}</td>
                    <td className="py-3 px-4 text-right tabular-nums">{formatTHB(j.partsCostSatang || 0)}</td>
                    <td className="py-3 px-4 text-right tabular-nums">{formatTHB(j.paintCostSatang || 0)}</td>
                    <td className="py-3 px-4 text-right tabular-nums">{formatTHB(j.laborCostSatang || 0)}</td>
                    <td className={`py-3 px-4 text-right tabular-nums font-bold ${prof.grossProfitSatang >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                      {formatTHB(prof.grossProfitSatang)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold">{prof.grossMarginPercent}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Invoice Modal */}
      {invModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleCreateInvoice} className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">ออกเอกสารแจ้งหนี้ / ใบกำกับภาษี</h3>
              <button type="button" onClick={() => setInvModalOpen(false)} className="text-slate-500">ปิด</button>
            </div>
            <div>
              <label className="block font-medium mb-1">ประเภทเอกสาร</label>
              <select value={invForm.docType} onChange={(e) => setInvForm({ ...invForm, docType: e.target.value as Invoice['docType'] })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                <option value="cash_bill">บิลเงินสด</option>
                <option value="receipt">ใบเสร็จรับเงิน</option>
                <option value="tax_invoice">ใบกำกับภาษี (บิล VAT)</option>
                <option value="receipt_tax_invoice">ใบเสร็จรับเงิน / ใบกำกับภาษี</option>
                <option value="invoice">ใบแจ้งหนี้</option>
                <option value="billing_note">ใบวางบิล</option>
                <option value="deposit">ใบรับมัดจำ</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">อ้างอิงใบสั่งซ่อม</label>
              <select
                value={invForm.jobId}
                onChange={(e) => {
                  const j = jobsState.data.find((item) => item.id === e.target.value);
                  setInvForm({
                    ...invForm,
                    jobId: e.target.value,
                    customerId: j?.customerId || '',
                    subtotalBaht: j ? fromSatang(j.estimatedRevenueSatang) : invForm.subtotalBaht,
                  });
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              >
                <option value="">-- เลือกใบสั่งซ่อม --</option>
                {jobsState.data.map((j) => (
                  <option key={j.id} value={j.id}>{j.jobNumber} · {j.plateNumber} · {j.customerName}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">ลูกค้า *</label>
              <select required value={invForm.customerId} onChange={(e) => setInvForm({ ...invForm, customerId: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                <option value="">-- เลือกลูกค้า --</option>
                {customersState.data.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">ยอดก่อน VAT (บาท)</label>
                <input type="number" step="0.01" min={0} required value={invForm.subtotalBaht} onChange={(e) => setInvForm({ ...invForm, subtotalBaht: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
              </div>
              <div>
                <label className="block font-medium mb-1">VAT (%)</label>
                <input type="number" min={0} max={20} value={invForm.vatRate} onChange={(e) => setInvForm({ ...invForm, vatRate: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">วันครบกำหนดชำระ</label>
              <input type="date" required value={invForm.dueDate} onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setInvModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
              <button type="submit" disabled={savingInv} className="rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white disabled:opacity-50">
                {savingInv ? 'กำลังบันทึก...' : 'บันทึกเอกสาร'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Payment Modal */}
      {payModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleRecordPayment} className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">บันทึกรับชำระเงิน</h3>
              <button type="button" onClick={() => setPayModalOpen(false)} className="text-slate-500">ปิด</button>
            </div>
            <div>
              <label className="block font-medium mb-1">ใบแจ้งหนี้ *</label>
              <select
                required
                value={payForm.invoiceId}
                onChange={(e) => {
                  const inv = invoicesState.data.find((i) => i.id === e.target.value);
                  setPayForm({
                    ...payForm,
                    invoiceId: e.target.value,
                    amountBaht: inv ? fromSatang(inv.balanceDueSatang) : 0,
                  });
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              >
                <option value="">-- เลือกใบแจ้งหนี้ --</option>
                {invoicesState.data.filter((i) => i.balanceDueSatang > 0 && i.paymentStatus !== 'voided').map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.invoiceNumber} · {i.customerName} (ค้าง {formatTHB(i.balanceDueSatang)})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">ผู้ชำระ</label>
                <select value={payForm.payerType} onChange={(e) => setPayForm({ ...payForm, payerType: e.target.value as PaymentRecord['payerType'] })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                  <option value="customer">ลูกค้าชำระเอง</option>
                  <option value="insurance">บริษัทประกันภัยโอนจ่าย</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">ช่องทางชำระ</label>
                <select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value as PaymentRecord['method'] })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                  <option value="transfer">โอนเงินธนาคาร</option>
                  <option value="qr">PromptPay QR</option>
                  <option value="cash">เงินสด</option>
                  <option value="credit_card">บัตรเครดิต</option>
                  <option value="cheque">เช็ค</option>
                  <option value="insurance">เคลมวางบิลประกัน</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">จำนวนเงิน (บาท)</label>
              <input type="number" step="0.01" min={0.01} required value={payForm.amountBaht} onChange={(e) => setPayForm({ ...payForm, amountBaht: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
            </div>
            <label className="flex items-center gap-2 pt-1 cursor-pointer">
              <input type="checkbox" checked={payForm.verifyImmediately} onChange={(e) => setPayForm({ ...payForm, verifyImmediately: e.target.checked })} />
              <span>เจ้าหน้าที่การเงินตรวจสอบยอดเข้าบัญชีแล้ว (ยืนยันทันที)</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPayModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
              <button type="submit" disabled={savingPay} className="rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white disabled:opacity-50">
                {savingPay ? 'กำลังบันทึก...' : 'บันทึกการรับชำระ'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Expense Modal */}
      {expModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleSaveExpense} className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{editingExpId ? 'แก้ไขค่าใช้จ่าย / ใบสำคัญจ่าย' : 'บันทึกค่าใช้จ่าย / ใบสำคัญจ่าย'}</h3>
              <button type="button" onClick={() => setExpModalOpen(false)} className="text-slate-500">ปิด</button>
            </div>
            <div>
              <label className="block font-medium mb-1">หมวดค่าใช้จ่าย</label>
              <input required value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">ผู้รับเงิน / ร้านค้า *</label>
              <input required value={expForm.payee} onChange={(e) => setExpForm({ ...expForm, payee: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">จำนวนเงิน (บาท)</label>
                <input type="number" step="0.01" min={0.01} required value={expForm.amountBaht} onChange={(e) => setExpForm({ ...expForm, amountBaht: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
              </div>
              <div>
                <label className="block font-medium mb-1">วันที่จ่าย</label>
                <input type="date" required value={expForm.expenseDate} onChange={(e) => setExpForm({ ...expForm, expenseDate: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">รายละเอียด</label>
              <input required value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setExpModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
              <button type="submit" disabled={savingExp} className="rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white disabled:opacity-50">
                {savingExp ? 'กำลังบันทึก...' : editingExpId ? 'บันทึกการแก้ไข' : 'บันทึกค่าใช้จ่าย'}
              </button>
            </div>
          </form>
        </div>
      )}

      <A4DocumentModal docData={a4Doc} onClose={() => setA4Doc(null)} />
    </div>
  );
};
