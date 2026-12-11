import React, { useState } from 'react';
import { ShieldCheck, QrCode, ArrowRight, KeyRound } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

interface LoginViewProps {
  onOpenPortal: (token: string) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onOpenPortal }) => {
  const { loginWithGoogle, authError } = useAuth();
  const [signingIn, setSigningIn] = useState(false);
  const [portalTokenInput, setPortalTokenInput] = useState('');
  const [showRecoveryHelp, setShowRecoveryHelp] = useState(false);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      await loginWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  const handlePortalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = portalTokenInput.trim();
    if (cleaned.length >= 24) {
      onOpenPortal(cleaned);
    }
  };

  return (
    <div className="min-h-screen bg-[#0F172A] text-white flex flex-col lg:flex-row">
      {/* Left Brand & Architecture Summary */}
      <div className="lg:w-7/12 p-8 lg:p-16 flex flex-col justify-between bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#0F172A] border-b lg:border-b-0 lg:border-r border-slate-800">
        <div>
          <div className="text-sm font-semibold tracking-wide text-[#38BDF8]">
            AUTO GARAGE PRO
          </div>
          <h1 className="mt-6 font-display text-3xl lg:text-5xl font-bold leading-tight text-white max-w-2xl">
            ระบบบริหารจัดการอู่ซ่อมรถยนต์ เคาะตัวถัง พ่นสี และเคลมประกันภัยครบวงจร
          </h1>
          <p className="mt-4 text-sm lg:text-base text-slate-300 max-w-xl leading-relaxed">
            เชื่อมโยงงานรับรถ แผนผังระบุจุดเสียหาย ประเมินราคา เคลมประกันภัย 26 ขั้นตอนงานซ่อม-ทำสี
            คลังอะไหล่ถัวเฉลี่ยถ่วงน้ำหนัก QC และบัญชีการเงินไว้ในฐานข้อมูลเดียวกันแบบ Real-time
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-6 border-t border-slate-800 pt-8 text-xs text-slate-300">
          <div>
            <div className="font-semibold text-white">14 บทบาทสิทธิ์ RBAC</div>
            <div className="mt-1 text-slate-400">แยกสิทธิ์ตามตำแหน่ง สาขา และบังคับผ่าน Firestore Rules</div>
          </div>
          <div>
            <div className="font-semibold text-white">26 ขั้นตอนงานเคาะ-พ่นสี</div>
            <div className="mt-1 text-slate-400">ติดตาม Kanban, Timeline, ห้องพ่นสี และ QC Gate</div>
          </div>
          <div>
            <div className="font-semibold text-white">Customer Portal & LINE OA</div>
            <div className="mt-1 text-slate-400">QR Code ติดตามงานแบบ Token ปลอดภัย ไม่เปิดเผยต้นทุน</div>
          </div>
        </div>
      </div>

      {/* Right Login Card */}
      <div className="lg:w-5/12 p-6 sm:p-12 flex items-center justify-center bg-[#F1F5F9] dark:bg-[#0F172A]">
        <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 shadow-sm space-y-6 text-[#0F172A] dark:text-white">
          <div>
            <h2 className="text-xl font-bold">เข้าสู่ระบบพนักงานและผู้บริหาร</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              ยืนยันตัวตนด้วยบัญชี Google ที่ลงทะเบียนกับศูนย์บริการ
            </p>
          </div>

          {authError && (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-[#EF4444] space-y-2">
              <div>{authError}</div>
              {authError.includes('unauthorized-domain') && typeof window !== 'undefined' && (
                <div className="pt-1 border-t border-red-200 dark:border-red-900/50 text-slate-700 dark:text-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <code className="rounded bg-white dark:bg-slate-800 px-2 py-0.5 font-mono text-[11px]">
                      {window.location.hostname}
                    </code>
                    <button
                      type="button"
                      onClick={() => void navigator.clipboard?.writeText(window.location.hostname)}
                      className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium hover:bg-slate-100"
                    >
                      คัดลอกโดเมน
                    </button>
                  </div>
                  <a
                    href="https://console.firebase.google.com/project/gen-lang-client-0246091065/authentication/settings"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-[#2563EB] underline font-medium"
                  >
                    เปิดหน้าตั้งค่า Firebase Authorized Domains →
                  </a>
                </div>
              )}
            </div>
          )}

          <button
            onClick={() => void handleGoogleSignIn()}
            disabled={signingIn}
            className="w-full flex items-center justify-center gap-3 rounded-lg bg-[#2563EB] px-4 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
          >
            <ShieldCheck className="h-5 w-5" />
            {signingIn ? 'กำลังตรวจสอบบัญชี Google...' : 'เข้าสู่ระบบด้วย Google'}
          </button>

          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => setShowRecoveryHelp((v) => !v)}
              className="text-[#2563EB] hover:underline flex items-center gap-1"
            >
              <KeyRound className="h-3.5 w-3.5" />
              ลืมรหัสผ่าน / กู้คืนบัญชี?
            </button>
          </div>

          {showRecoveryHelp && (
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <p>ระบบใช้การยืนยันตัวตนผ่าน Google Account (OAuth 2.0)</p>
              <p>
                หากลืมรหัสผ่านบัญชี Google กรุณากู้คืนได้ที่หน้าจัดการความปลอดภัยบัญชี Google ของคุณ หรือติดต่อ Super Admin เพื่อตรวจสอบสิทธิ์สาขา
              </p>
            </div>
          )}

          <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <QrCode className="h-4 w-4 text-[#2563EB]" />
              <span>สำหรับลูกค้า: ติดตามสถานะงานซ่อมด้วยรหัส Token</span>
            </div>
            <form onSubmit={handlePortalSubmit} className="flex gap-2">
              <input
                type="text"
                value={portalTokenInput}
                onChange={(e) => setPortalTokenInput(e.target.value)}
                placeholder="วางรหัส Token (24 ตัวอักษรขึ้นไป)"
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                ดูสถานะ
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
