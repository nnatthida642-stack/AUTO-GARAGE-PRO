import React, { useEffect, useState } from 'react';
import { ArrowLeft, Car, Clock, ShieldCheck } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { formatTHB, formatThaiDate } from '../../lib/formatters';
import type { PortalPublicView } from '../../types/garage';
import { ErrorState, LoadingState } from '../common/StateViews';

export const CustomerPortalView: React.FC<{
  token: string;
  onExit: () => void;
}> = ({ token, onExit }) => {
  const [data, setData] = useState<PortalPublicView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        if (!token || token.length < 24) {
          throw new Error('รหัสติดตามสถานะไม่ถูกต้อง');
        }
        const snap = await getDoc(doc(db, 'portal_public_views', token));
        if (!snap.exists()) {
          throw new Error('ไม่พบข้อมูลใบงาน หรือลิงก์ติดตามถูกยกเลิก/หมดอายุแล้ว');
        }
        if (active) {
          setData(snap.data() as PortalPublicView);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลสถานะได้');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="min-h-screen bg-[#F1F5F9] dark:bg-[#0F172A] text-[#0F172A] dark:text-white p-4 sm:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-[#2563EB]">AUTO GARAGE PRO · CUSTOMER PORTAL</div>
            <h1 className="text-xl font-bold mt-0.5">ติดตามสถานะงานซ่อมรถยนต์</h1>
          </div>
          <button
            onClick={onExit}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium"
          >
            <ArrowLeft className="h-4 w-4" />
            กลับหน้าหลัก
          </button>
        </div>

        {loading && <LoadingState label="กำลังตรวจสอบรหัสติดตามสถานะ..." />}
        {error && <ErrorState message={error} />}

        {data && !loading && !error && (
          <div className="space-y-4">
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] flex items-center justify-center">
                    <Car className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">เลขที่ใบงาน {data.jobNumber}</div>
                    <h2 className="text-lg font-bold">{data.maskedPlate} · {data.vehicleSummary}</h2>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">สถานะปัจจุบัน</div>
                  <div className="text-base font-bold text-[#2563EB]">{data.workflowStatus}</div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-xs font-medium">
                  <span>ความคืบหน้าการซ่อม</span>
                  <span className="tabular-nums font-bold text-[#2563EB]">{data.progressPercent}%</span>
                </div>
                <div className="h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(0, data.progressPercent))}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <Clock className="h-4 w-4 text-slate-400" />
                  <span>วันที่คาดว่าจะแล้วเสร็จ: {data.estimatedFinishDate ? formatThaiDate(data.estimatedFinishDate, 'BE') : 'รอประเมิน'}</span>
                </div>
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <ShieldCheck className="h-4 w-4 text-[#22C55E]" />
                  <span>อัปเดตล่าสุด: {formatThaiDate(data.updatedAt as string, 'BE', true)}</span>
                </div>
              </div>
            </div>

            {data.quotationSummary && (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex items-center justify-between">
                <div>
                  <div className="text-xs text-slate-500">ใบเสนอราคา</div>
                  <div className="text-sm font-semibold">{data.quotationSummary.quotationNumber}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">ยอดรวมสุทธิ</div>
                  <div className="text-base font-bold text-[#2563EB] tabular-nums">
                    {formatTHB(data.quotationSummary.grandTotalSatang)}
                  </div>
                </div>
              </div>
            )}

            {data.publicPhotos && data.publicPhotos.length > 0 && (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3">
                <h3 className="text-sm font-semibold">ภาพความคืบหน้าจากอู่</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {data.publicPhotos.map((p, idx) => (
                    <div key={idx} className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                      <img src={p.url} alt={p.category} referrerPolicy="no-referrer" className="w-full h-32 object-cover" />
                      <div className="p-2 text-[11px] text-slate-500 truncate">{p.category}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
