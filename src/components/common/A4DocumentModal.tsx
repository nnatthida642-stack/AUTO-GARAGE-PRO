import React, { useState } from 'react';
import { Printer, X, BookmarkCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { formatTHB, formatThaiDate } from '../../lib/formatters';
import { createAuditDoc, makeDocId } from '../../services/firestoreService';
import { QRCodeDisplay } from './QRTools';
import { NatcharoenyontGearLogo } from './ThaiBillTemplate';

export interface A4LineItem {
  code?: string;
  description: string;
  qty: number;
  unit: string;
  unitPriceSatang: number;
  discountSatang?: number;
  totalSatang: number;
}

export interface A4DocumentPayload {
  docTitle: string;
  docNumber: string;
  docDate: string;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  customerTaxId?: string;
  vehiclePlate?: string;
  vehicleSummary?: string;
  mileage?: number;
  items: A4LineItem[];
  subtotalSatang: number;
  discountSatang: number;
  vatRate: number;
  vatSatang: number;
  grandTotalSatang: number;
  notes?: string;
  qrValue?: string;
  customerSignature?: string;
  staffSignature?: string;
  referenceCollection: string;
  referenceId: string;
}

export const A4DocumentModal: React.FC<{
  docData: A4DocumentPayload | null;
  onClose: () => void;
}> = ({ docData, onClose }) => {
  const { organization, userProfile, activeBranchId, settings } = useAuth();
  const [snapshotSaved, setSnapshotSaved] = useState(false);

  if (!docData) return null;

  const calendar = settings?.dateCalendar || organization?.dateCalendar || 'BE';

  const handleSaveSnapshot = async () => {
    if (!userProfile) return;
    const snapId = makeDocId('snap');
    await createAuditDoc(
      'document_snapshots',
      snapId,
      userProfile.organizationId,
      activeBranchId === 'all' ? 'branch_hq' : activeBranchId,
      userProfile.id,
      {
        docNumber: docData.docNumber,
        docTitle: docData.docTitle,
        referenceCollection: docData.referenceCollection,
        referenceId: docData.referenceId,
        snapshotJson: JSON.stringify(docData),
      },
      'archived',
    );
    setSnapshotSaved(true);
  };

  const handlePrint = () => {
    void handleSaveSnapshot();
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-xl bg-white text-[#0F172A] shadow-2xl overflow-hidden my-auto">
        {/* Non-print toolbar */}
        <div className="no-print flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
          <div className="text-sm font-semibold">ตัวอย่างเอกสาร A4 · {docData.docNumber}</div>
          <div className="flex items-center gap-2">
            {snapshotSaved && (
              <span className="inline-flex items-center gap-1 text-xs text-[#22C55E]">
                <BookmarkCheck className="h-4 w-4" />
                บันทึก Snapshot แล้ว
              </span>
            )}
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Printer className="h-4 w-4" />
              พิมพ์ / บันทึก PDF
            </button>
            <button
              onClick={onClose}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Sheet */}
        <div className="p-8 space-y-6 bg-white text-slate-900">
          <div className="flex items-start justify-between gap-6 border-b border-slate-300 pb-5">
            <div className="flex items-start gap-4">
              <NatcharoenyontGearLogo className="w-16 h-16 shrink-0" />
              <div className="space-y-1">
                <h1 className="text-xl font-bold text-[#0F172A]">
                  {organization?.name || 'ห้างหุ้นส่วนจำกัด ณัฐเจริญยนต์ (สำนักงานใหญ่)'}
                </h1>
                {organization?.address && <p className="text-xs text-slate-600">{organization.address}</p>}
                <p className="text-xs text-slate-600">
                  โทร: {organization?.phone || '-'} · เลขประจำตัวผู้เสียภาษี: {organization?.taxId || '-'}
                </p>
              </div>
            </div>
            <div className="text-right space-y-1">
              <h2 className="text-lg font-bold text-[#2563EB]">{docData.docTitle}</h2>
              <p className="text-xs font-mono font-semibold">เลขที่: {docData.docNumber}</p>
              <p className="text-xs text-slate-600">
                วันที่: {formatThaiDate(docData.docDate, calendar, false)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs border border-slate-200 rounded-lg p-4">
            <div className="space-y-1">
              <div className="font-semibold text-slate-500">ข้อมูลลูกค้า</div>
              <div className="font-semibold text-sm">{docData.customerName}</div>
              <div>โทรศัพท์: {docData.customerPhone || '-'}</div>
              <div>เลขผู้เสียภาษี: {docData.customerTaxId || '-'}</div>
              <div>ที่อยู่: {docData.customerAddress || '-'}</div>
            </div>
            <div className="space-y-1">
              <div className="font-semibold text-slate-500">ข้อมูลรถยนต์</div>
              <div className="font-semibold text-sm">{docData.vehiclePlate || '-'}</div>
              <div>รุ่นรถ: {docData.vehicleSummary || '-'}</div>
              <div>เลขไมล์: {docData.mileage !== undefined ? `${docData.mileage.toLocaleString()} กม.` : '-'}</div>
            </div>
          </div>

          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 border-y border-slate-300 text-left">
                <th className="py-2 px-2 w-10">#</th>
                <th className="py-2 px-2">รหัส / รายการ</th>
                <th className="py-2 px-2 text-right w-20">จำนวน</th>
                <th className="py-2 px-2 w-16">หน่วย</th>
                <th className="py-2 px-2 text-right w-28">ราคา/หน่วย</th>
                <th className="py-2 px-2 text-right w-28">จำนวนเงิน</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {docData.items.map((item, idx) => (
                <tr key={idx}>
                  <td className="py-2 px-2 tabular-nums">{idx + 1}</td>
                  <td className="py-2 px-2">
                    {item.code ? <span className="font-mono text-slate-500 mr-1.5">{item.code}</span> : null}
                    {item.description}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums">{item.qty}</td>
                  <td className="py-2 px-2">{item.unit}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{formatTHB(item.unitPriceSatang)}</td>
                  <td className="py-2 px-2 text-right tabular-nums font-medium">{formatTHB(item.totalSatang)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex flex-col md:flex-row items-start justify-between gap-6 pt-2">
            <div className="flex items-start gap-4">
              {docData.qrValue && (
                <QRCodeDisplay value={docData.qrValue} size={88} label="สแกนติดตามสถานะ" />
              )}
              <div className="text-xs text-slate-600 space-y-1 max-w-sm">
                <div className="font-semibold text-slate-800">หมายเหตุ / เงื่อนไข</div>
                <p>{docData.notes || settings?.documentFooterNote || 'ขอบคุณที่ใช้บริการ AUTO GARAGE PRO'}</p>
              </div>
            </div>

            <div className="w-full md:w-72 space-y-1.5 text-xs border-t border-slate-200 pt-3">
              <div className="flex justify-between">
                <span>รวมเป็นเงิน</span>
                <span className="tabular-nums">{formatTHB(docData.subtotalSatang)}</span>
              </div>
              <div className="flex justify-between">
                <span>ส่วนลด</span>
                <span className="tabular-nums">{formatTHB(docData.discountSatang)}</span>
              </div>
              <div className="flex justify-between">
                <span>ภาษีมูลค่าเพิ่ม ({docData.vatRate}%)</span>
                <span className="tabular-nums">{formatTHB(docData.vatSatang)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-bold text-[#0F172A]">
                <span>ยอดรวมสุทธิ</span>
                <span className="tabular-nums text-[#2563EB]">{formatTHB(docData.grandTotalSatang)}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 pt-6 border-t border-slate-200 text-xs text-center">
            <div className="space-y-2">
              {docData.customerSignature ? (
                <img src={docData.customerSignature} alt="ลายเซ็นลูกค้า" className="h-16 mx-auto object-contain" />
              ) : (
                <div className="h-16 border-b border-dashed border-slate-300 mx-8" />
              )}
              <div className="font-medium">ลงชื่อลูกค้า / ผู้รับรถ</div>
            </div>
            <div className="space-y-2">
              {docData.staffSignature ? (
                <img src={docData.staffSignature} alt="ลายเซ็นเจ้าหน้าที่" className="h-16 mx-auto object-contain" />
              ) : (
                <div className="h-16 border-b border-dashed border-slate-300 mx-8" />
              )}
              <div className="font-medium">ลงชื่อเจ้าหน้าที่ / ผู้มีอำนาจลงนาม</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
