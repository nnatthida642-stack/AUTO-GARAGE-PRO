import React from 'react';
import { formatTHB, formatThaiBillDate, toThaiBahtText } from '../../lib/formatters';
import type { BillingDocType, BillingLineItem } from '../../types/garage';

export const BILLING_DOC_TYPE_LABELS: Record<BillingDocType, string> = {
  cash_bill: 'บิลเงินสด',
  receipt: 'ใบเสร็จรับเงิน',
  tax_invoice: 'ใบกำกับภาษี (บิล VAT)',
  receipt_tax_invoice: 'ใบเสร็จรับเงิน / ใบกำกับภาษี',
  invoice: 'ใบแจ้งหนี้',
  billing_note: 'ใบวางบิล',
  deposit: 'ใบรับเงินมัดจำ',
  credit_note: 'ใบลดหนี้',
};

export interface ThaiBillData {
  docType: BillingDocType;
  bookNumber: string;
  invoiceNumber: string;
  docDate: string;
  dueDate?: string;
  issuerName: string;
  issuerAddress: string;
  issuerPhone: string;
  issuerTaxId: string;
  customerName: string;
  customerAddress: string;
  customerTaxId: string;
  customerBranchType: 'hq' | 'branch';
  customerBranchCode: string;
  plateNumber: string;
  vehicleSummary?: string;
  items: BillingLineItem[];
  subtotalSatang: number;
  discountSatang: number;
  vatMode: 'none' | 'exclude' | 'include';
  vatRate: number;
  vatSatang: number;
  grandTotalSatang: number;
  paymentMethod?: 'cash' | 'transfer' | 'qr' | 'credit_card' | 'cheque' | 'credit';
  notes?: string;
}

export const DEFAULT_NATCHAROENYONT_ISSUER = {
  issuerName: 'ห้างหุ้นส่วนจำกัด ณัฐเจริญยนต์ (สำนักงานใหญ่)',
  issuerAddress: '7/74 ตำบลบางพูด อำเภอปากเกร็ด จังหวัดนนทบุรี',
  issuerPhone: '080-786-7117',
  issuerTaxId: '0123565004371',
  bookNumber: '043',
};

export const NatcharoenyontGearLogo: React.FC<{ className?: string }> = ({ className = 'w-16 h-16' }) => (
  <svg viewBox="0 0 120 120" className={className} aria-label="Natcharoenyont Logo">
    <g fill="#2C3E7B">
      {/* 12-tooth gear silhouette matching the paper bill */}
      {Array.from({ length: 12 }).map((_, i) => (
        <rect
          key={i}
          x="52"
          y="4"
          width="16"
          height="18"
          rx="2.5"
          transform={`rotate(${i * 30} 60 60)`}
        />
      ))}
      <circle cx="60" cy="60" r="42" />
    </g>
    <circle cx="60" cy="60" r="30" fill="#FFFFFF" />
    <circle cx="60" cy="60" r="27" fill="none" stroke="#2C3E7B" strokeWidth="1.5" />
    <text
      x="60"
      y="74"
      textAnchor="middle"
      fill="#2C3E7B"
      fontSize="44"
      fontWeight="800"
      fontFamily="Georgia, 'Times New Roman', serif"
    >
      N
    </text>
  </svg>
);

export const ThaiBillTemplate: React.FC<{
  bill: ThaiBillData;
  copyLabel?: 'ต้นฉบับ' | 'สำเนา';
  calendar?: 'BE' | 'AD';
  minRows?: number;
}> = ({ bill, copyLabel, calendar = 'BE', minRows = 7 }) => {
  const titleText = BILLING_DOC_TYPE_LABELS[bill.docType] || 'บิลเงินสด';
  const showVatBreakdown = bill.vatMode !== 'none' || bill.vatSatang > 0 || bill.docType === 'tax_invoice' || bill.docType === 'receipt_tax_invoice';
  const blankRowCount = Math.max(0, minRows - bill.items.length);

  return (
    <div className="bg-white text-[#111827] border border-slate-300 rounded-md p-6 sm:p-8 shadow-sm font-['Sarabun',sans-serif] text-[13px] leading-snug">
      {/* Top Header: Gear Logo + Document Title + Company Header */}
      <div className="relative flex items-start gap-4">
        <div className="shrink-0 pt-1">
          <NatcharoenyontGearLogo className="w-16 h-16 sm:w-[72px] sm:h-[72px]" />
        </div>

        <div className="flex-1 text-center pr-0 sm:pr-14">
          <div className="text-base sm:text-lg font-bold tracking-wide text-[#0F172A]">
            {titleText}
          </div>
          <h1 className="text-lg sm:text-[21px] font-bold text-[#0F172A] mt-0.5 leading-tight">
            {bill.issuerName || DEFAULT_NATCHAROENYONT_ISSUER.issuerName}
          </h1>
          <p className="text-xs sm:text-[13px] text-slate-800 mt-1">
            {bill.issuerAddress || DEFAULT_NATCHAROENYONT_ISSUER.issuerAddress}
          </p>
          <p className="text-xs sm:text-[13px] font-semibold text-slate-900 mt-0.5">
            Tel. {bill.issuerPhone || DEFAULT_NATCHAROENYONT_ISSUER.issuerPhone}
          </p>
        </div>

        {copyLabel && (
          <div className="hidden sm:block absolute right-0 top-0 rounded border border-slate-400 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
            {copyLabel}
          </div>
        )}
      </div>

      {/* Book No / Tax ID / Bill No Row (Matching Photo) */}
      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2 text-xs sm:text-[13px]">
        <div className="flex items-baseline gap-2">
          <span className="text-slate-700">เล่มที่</span>
          <span className="font-mono text-base sm:text-lg font-semibold tracking-wider text-slate-900 min-w-[48px]">
            {bill.bookNumber || '043'}
          </span>
        </div>

        <div className="flex items-baseline gap-2">
          <span className="text-slate-700">เลขประจำตัวผู้เสียภาษี</span>
          <span className="font-mono font-semibold text-slate-900 tracking-wide">
            {bill.issuerTaxId || DEFAULT_NATCHAROENYONT_ISSUER.issuerTaxId}
          </span>
        </div>

        <div className="flex items-baseline gap-2">
          <span className="text-slate-700">เลขที่</span>
          <span className="font-mono text-base sm:text-lg font-semibold tracking-wider text-slate-900 min-w-[64px] text-right">
            {bill.invoiceNumber || '2102'}
          </span>
        </div>
      </div>

      {/* Date Row (Right-aligned with dotted underline matching photo) */}
      <div className="mt-2 flex justify-end items-baseline gap-2 text-xs sm:text-[13px]">
        <span className="text-slate-700">วันที่</span>
        <span className="min-w-[165px] border-b border-dotted border-slate-500 text-center pb-0.5 font-medium text-slate-900">
          {formatThaiBillDate(bill.docDate, calendar)}
        </span>
      </div>

      {/* Customer & Vehicle Box (Exact 3-Row Layout from Photo) */}
      <div className="mt-3 space-y-2 text-xs sm:text-[13px]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <label className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-4 w-4 items-center justify-center border border-slate-700 text-[11px] font-bold leading-none">
              {bill.customerBranchType === 'hq' ? '✓' : ''}
            </span>
            <span>สำนักงานใหญ่</span>
          </label>

          <div className="inline-flex items-baseline gap-1.5 flex-1 min-w-[140px]">
            <span className="inline-flex h-4 w-4 items-center justify-center border border-slate-700 text-[11px] font-bold leading-none shrink-0">
              {bill.customerBranchType === 'branch' ? '✓' : ''}
            </span>
            <span>สาขา</span>
            <span className="flex-1 border-b border-dotted border-slate-500 px-2 pb-0.5 font-medium">
              {bill.customerBranchType === 'branch' ? bill.customerBranchCode || '-' : ''}
            </span>
          </div>

          <div className="inline-flex items-baseline gap-1.5 min-w-[210px]">
            <span>เลขประจำตัวผู้เสียภาษี</span>
            <span className="flex-1 border-b border-dotted border-slate-500 px-2 pb-0.5 font-mono font-medium">
              {bill.customerTaxId || ''}
            </span>
          </div>
        </div>

        <div className="flex items-baseline gap-2">
          <span className="shrink-0">นาม</span>
          <span className="flex-1 border-b border-dotted border-slate-500 px-2 pb-0.5 font-semibold text-slate-900">
            {bill.customerName || ''}
          </span>
        </div>

        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5">
          <div className="flex items-baseline gap-2 flex-1 min-w-[240px]">
            <span className="shrink-0">ที่อยู่</span>
            <span className="flex-1 border-b border-dotted border-slate-500 px-2 pb-0.5 text-slate-800">
              {bill.customerAddress || ''}
            </span>
          </div>
          <div className="flex items-baseline gap-2 min-w-[180px]">
            <span className="shrink-0">ทะเบียนรถ</span>
            <span className="flex-1 border-b border-dotted border-slate-500 px-2 pb-0.5 font-semibold text-slate-900">
              {bill.plateNumber ? `${bill.plateNumber}${bill.vehicleSummary ? ` (${bill.vehicleSummary})` : ''}` : ''}
            </span>
          </div>
        </div>
      </div>

      {/* Line Items Table */}
      <div className="mt-4 border border-slate-700">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-700 bg-slate-50 text-slate-900">
              <th className="py-2 px-2 border-r border-slate-400 w-10 text-center font-bold">ที่</th>
              <th className="py-2 px-2.5 border-r border-slate-400 text-left font-bold">รายการ (Description)</th>
              <th className="py-2 px-2 border-r border-slate-400 w-16 text-right font-bold">จำนวน</th>
              <th className="py-2 px-2 border-r border-slate-400 w-16 text-center font-bold">หน่วย</th>
              <th className="py-2 px-2 border-r border-slate-400 w-24 text-right font-bold">หน่วยละ</th>
              <th className="py-2 px-2.5 w-28 text-right font-bold">จำนวนเงิน</th>
            </tr>
          </thead>
          <tbody>
            {bill.items.map((item, idx) => (
              <tr key={item.id || idx} className="border-b border-slate-300">
                <td className="py-1.5 px-2 border-r border-slate-400 text-center tabular-nums">{idx + 1}</td>
                <td className="py-1.5 px-2.5 border-r border-slate-400">
                  {item.code ? <span className="font-mono text-[11px] text-slate-500 mr-1.5">{item.code}</span> : null}
                  {item.description}
                </td>
                <td className="py-1.5 px-2 border-r border-slate-400 text-right tabular-nums">{item.qty}</td>
                <td className="py-1.5 px-2 border-r border-slate-400 text-center">{item.unit}</td>
                <td className="py-1.5 px-2 border-r border-slate-400 text-right tabular-nums">
                  {formatTHB(item.unitPriceSatang).replace('฿', '')}
                </td>
                <td className="py-1.5 px-2.5 text-right tabular-nums font-medium">
                  {formatTHB(item.totalSatang).replace('฿', '')}
                </td>
              </tr>
            ))}

            {Array.from({ length: blankRowCount }).map((_, idx) => (
              <tr key={`blank_${idx}`} className="border-b border-slate-200 h-7">
                <td className="border-r border-slate-400">&nbsp;</td>
                <td className="border-r border-slate-400">&nbsp;</td>
                <td className="border-r border-slate-400">&nbsp;</td>
                <td className="border-r border-slate-400">&nbsp;</td>
                <td className="border-r border-slate-400">&nbsp;</td>
                <td>&nbsp;</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Totals + Thai Baht Text */}
        <div className="grid grid-cols-1 sm:grid-cols-12 border-t border-slate-700 text-xs">
          <div className="sm:col-span-7 p-2.5 sm:border-r border-slate-700 flex flex-col justify-between gap-2 bg-slate-50/60">
            <div>
              <span className="font-semibold text-slate-600 mr-2">ตัวอักษร:</span>
              <span className="font-bold text-slate-900">({toThaiBahtText(bill.grandTotalSatang)})</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-700">
              <span>ชำระโดย:</span>
              {[
                ['cash', 'เงินสด'],
                ['transfer', 'โอนเงิน'],
                ['qr', 'QR พร้อมเพย์'],
                ['credit_card', 'บัตรเครดิต'],
                ['credit', 'เครดิต/วางบิล'],
              ].map(([k, lbl]) => (
                <span key={k} className="inline-flex items-center gap-1">
                  <span className="inline-flex h-3.5 w-3.5 items-center justify-center border border-slate-600 text-[9px] font-bold">
                    {bill.paymentMethod === k ? '✓' : ''}
                  </span>
                  {lbl}
                </span>
              ))}
            </div>
            {bill.notes && (
              <div className="text-[11px] text-slate-600">หมายเหตุ: {bill.notes}</div>
            )}
          </div>

          <div className="sm:col-span-5 divide-y divide-slate-300">
            <div className="flex justify-between px-3 py-1.5">
              <span>รวมเป็นเงิน</span>
              <span className="tabular-nums font-medium">{formatTHB(bill.subtotalSatang)}</span>
            </div>
            {bill.discountSatang > 0 && (
              <div className="flex justify-between px-3 py-1.5 text-slate-700">
                <span>หักส่วนลด</span>
                <span className="tabular-nums">-{formatTHB(bill.discountSatang)}</span>
              </div>
            )}
            {showVatBreakdown && (
              <div className="flex justify-between px-3 py-1.5">
                <span>ภาษีมูลค่าเพิ่ม (VAT {bill.vatRate}%)</span>
                <span className="tabular-nums font-medium">{formatTHB(bill.vatSatang)}</span>
              </div>
            )}
            <div className="flex justify-between px-3 py-2 bg-slate-100 font-bold text-sm text-[#0F172A]">
              <span>จำนวนเงินรวมทั้งสิ้น</span>
              <span className="tabular-nums">{formatTHB(bill.grandTotalSatang)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Signatures */}
      <div className="mt-6 grid grid-cols-2 gap-8 text-xs text-center pt-2">
        <div className="space-y-1.5">
          <div className="h-8 border-b border-dotted border-slate-500 mx-6" />
          <div className="font-semibold text-slate-800">ผู้รับเงิน / ผู้รับมอบอำนาจ</div>
          <div className="text-[11px] text-slate-500">วันที่ ........../........../..........</div>
        </div>
        <div className="space-y-1.5">
          <div className="h-8 border-b border-dotted border-slate-500 mx-6" />
          <div className="font-semibold text-slate-800">ผู้จ่ายเงิน / ผู้รับบริการ</div>
          <div className="text-[11px] text-slate-500">วันที่ ........../........../..........</div>
        </div>
      </div>
    </div>
  );
};
