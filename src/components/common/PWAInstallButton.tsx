import React, { useState } from 'react';
import { CheckCircle2, Download, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { downloadIOSInstallProfile } from '../../lib/iosMobileConfig';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [downloadingProfile, setDownloadingProfile] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState<'idle' | 'downloaded'>('idle');

  const handleTriggerIOSInstall = async () => {
    setShowIOSGuide(true);
    setDownloadingProfile(true);
    try {
      await downloadIOSInstallProfile();
      setDownloadStatus('downloaded');
    } finally {
      setDownloadingProfile(false);
    }
  };

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        onClick={() => void install()}
        className="flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5" />
        ติดตั้งแอป
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => void handleTriggerIOSInstall()}
          className="flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          ติดตั้งบน iOS
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] flex items-center justify-center shrink-0">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                      ติดตั้ง AUTO GARAGE PRO บน iOS
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      สร้างและดาวน์โหลดไฟล์โปรไฟล์ AutoGaragePro.mobileconfig
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {downloadStatus === 'downloaded' && (
                <div className="flex items-start gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 p-3 text-xs text-emerald-900 dark:text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 text-[#22C55E] shrink-0 mt-0.5" />
                  <span>
                    เริ่มดาวน์โหลดไฟล์ <strong>AutoGaragePro.mobileconfig</strong> แล้ว กรุณากด <strong>อนุญาต (Allow)</strong> หาก Safari ถามยืนยัน
                  </span>
                </div>
              )}

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 text-xs text-slate-700 dark:text-slate-200 space-y-2 leading-relaxed">
                <div className="font-bold text-[#0F172A] dark:text-white">
                  วิธีกดติดตั้งหลังดาวน์โหลดไฟล์ (ทำครั้งเดียว):
                </div>
                <div>
                  1. แตะ <strong>อนุญาต (Allow)</strong> เมื่อระบบถามดาวน์โหลดโปรไฟล์
                </div>
                <div>
                  2. เปิดแอป <strong>การตั้งค่า (Settings)</strong> บน iPhone/iPad → แตะ{' '}
                  <strong>ดาวน์โหลดโปรไฟล์แล้ว (Profile Downloaded)</strong>
                </div>
                <div>
                  3. กด <strong>ติดตั้ง (Install)</strong> มุมขวาบน → ไอคอนแอป{' '}
                  <strong>AUTO GARAGE PRO</strong> จะขึ้นบนหน้าจอโฮมทันที
                </div>
                <div className="pt-1 text-[11px] text-slate-500">
                  * หรือใช้ปุ่ม <strong>แชร์ (Share)</strong> ของ Safari →{' '}
                  <strong>เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</strong> ได้เช่นกัน
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={downloadingProfile}
                  onClick={() => void handleTriggerIOSInstall()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] py-2.5 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  <Download className="h-4 w-4" />
                  {downloadingProfile ? 'กำลังสร้างไฟล์...' : 'ดาวน์โหลดไฟล์ (.mobileconfig) อีกครั้ง'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 py-2.5 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  ปิดหน้าต่าง
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-[#F59E0B] px-3.5 py-2 text-xs font-medium text-slate-950 shadow-lg">
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>โหมดออฟไลน์ — ระบบจะบันทึกร่างและซิงก์อัตโนมัติเมื่อเชื่อมต่ออีกครั้ง</span>
    </div>
  );
};
