import React, { useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import { Copy, Check, Send, Plus, Trash2, Code2, Eye, Layers, Sparkles } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useFirestoreCollection } from '../../hooks/useFirestoreCollection';
import { authFetch } from '../../lib/firebase';
import { getWorkflowLabel } from '../../lib/formatters';
import {
  buildGroupCarouselFlex,
  buildGroupSummaryBoardFlex,
  buildSingleJobFlexMessage,
  getStatusColorTheme,
  STATUS_COLOR_THEMES,
} from '../../lib/lineFlexBuilder';
import {
  createAuditDoc,
  makeDocId,
  softDeleteAuditDoc,
} from '../../services/firestoreService';
import type { AuditEnvelope, JobOrder } from '../../types/garage';

type FlexMode = 'summary_board' | 'single_job' | 'carousel';

interface LineConnectionDoc extends AuditEnvelope {
  groupName: string;
  targetId: string;
  targetType: 'group' | 'user' | 'room';
  description?: string;
}

export const LineFlexStudio: React.FC<{
  jobs: JobOrder[];
  shopName?: string;
}> = ({ jobs, shopName = 'AUTO GARAGE PRO' }) => {
  const { userProfile, activeBranchId, can } = useAuth();
  const orgId = userProfile?.organizationId || '';
  const branchId = activeBranchId === 'all' ? 'branch_hq' : activeBranchId;

  const connectionsState = useFirestoreCollection<LineConnectionDoc>('line_connections', {
    realtime: true,
    filterBranch: false,
  });

  const [flexMode, setFlexMode] = useState<FlexMode>('summary_board');
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [boardTitle, setBoardTitle] = useState('สรุปสถานะงานซ่อมประจำวัน');
  const [customNote, setCustomNote] = useState('');
  const [targetLineId, setTargetLineId] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupId, setNewGroupId] = useState('');
  const [showAddGroup, setShowAddGroup] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);

  const activeJobs = useMemo(
    () => jobs.filter((j) => j.workflowStep !== 'closed'),
    [jobs],
  );

  const selectedJob = useMemo(
    () => activeJobs.find((j) => j.id === selectedJobId) || activeJobs[0] || null,
    [activeJobs, selectedJobId],
  );

  const portalOrigin =
    typeof window !== 'undefined' && window.location.origin.startsWith('https://')
      ? window.location.origin
      : undefined;

  const generatedFlex = useMemo(() => {
    if (flexMode === 'summary_board') {
      return buildGroupSummaryBoardFlex(activeJobs, {
        shopName,
        title: boardTitle,
      });
    }
    if (flexMode === 'carousel') {
      return buildGroupCarouselFlex(activeJobs, {
        shopName,
        portalOrigin,
      });
    }
    if (selectedJob) {
      return buildSingleJobFlexMessage(selectedJob, {
        shopName,
        customNote,
        portalOrigin,
      });
    }
    return buildGroupSummaryBoardFlex([], { shopName, title: boardTitle });
  }, [flexMode, activeJobs, shopName, boardTitle, portalOrigin, selectedJob, customNote]);

  const jsonPreview = useMemo(() => JSON.stringify(generatedFlex, null, 2), [generatedFlex]);

  const handleCopyJson = async () => {
    await navigator.clipboard?.writeText(jsonPreview);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    const cleanId = newGroupId.trim();
    if (!/^[UCR][0-9a-fA-F]{16,64}$/.test(cleanId)) {
      await Swal.fire({
        icon: 'warning',
        title: 'รูปแบบ LINE Group / User ID ไม่ถูกต้อง',
        text: 'LINE Group ID ต้องขึ้นต้นด้วย C, Room ID ขึ้นต้นด้วย R หรือ User ID ขึ้นต้นด้วย U ตามด้วยตัวอักษรฐาน 16',
      });
      return;
    }
    const targetType: LineConnectionDoc['targetType'] = cleanId.startsWith('C')
      ? 'group'
      : cleanId.startsWith('R')
        ? 'room'
        : 'user';

    await createAuditDoc('line_connections', makeDocId('line'), orgId, branchId, userProfile.id, {
      groupName: newGroupName.trim(),
      targetId: cleanId,
      targetType,
    });
    setTargetLineId(cleanId);
    setNewGroupName('');
    setNewGroupId('');
    setShowAddGroup(false);
    await Swal.fire({ icon: 'success', title: 'บันทึกกลุ่ม LINE สำเร็จ', timer: 1200, showConfirmButton: false });
  };

  const handleSendToGroup = async () => {
    if (!userProfile) return;
    const cleanTarget = targetLineId.trim();
    if (!/^[UCR][0-9a-fA-F]{16,64}$/.test(cleanTarget)) {
      await Swal.fire({
        icon: 'warning',
        title: 'กรุณาระบุ LINE Group ID (C...) หรือ User ID (U...)',
        text: 'เช่น C1234567890abcdef1234567890abcdef',
      });
      return;
    }

    setSending(true);
    const logId = makeDocId('nlog');
    try {
      const res = await authFetch('/api/line/send', {
        method: 'POST',
        body: JSON.stringify({
          to: cleanTarget,
          idempotencyKey: `${logId}_${Date.now()}`,
          type: 'raw_flex',
          rawFlex: generatedFlex,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };

      await createAuditDoc(
        'notification_logs',
        logId,
        orgId,
        branchId,
        userProfile.id,
        {
          channel: cleanTarget.startsWith('C') ? 'LINE_GROUP_FLEX' : 'LINE_OA_FLEX',
          recipient: cleanTarget,
          jobNumber: flexMode === 'single_job' && selectedJob ? selectedJob.jobNumber : `ALL(${activeJobs.length})`,
          message: generatedFlex.altText,
          errorDetail: res.ok ? '' : json.error || 'LINE API Error',
        },
        res.ok ? 'sent' : 'failed',
      );

      if (res.ok) {
        await Swal.fire({ icon: 'success', title: 'ส่ง Flex Message เข้ากลุ่ม LINE สำเร็จ!' });
      } else {
        await Swal.fire({
          icon: 'info',
          title: 'สร้าง Flex พร้อมใช้งานแล้ว (ยังไม่พบ LINE Token บน Server)',
          text: `${json.error || ''} — คุณสามารถกด "คัดลอก Flex JSON" ด้านล่างไปวางใน LINE Flex Simulator หรือ Make/n8n ได้ทันที`,
        });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#0F172A] dark:text-white flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#22C55E]" /> LINE Group Flex Studio (การ์ดสถานะแยกตามสี)
          </h3>
          <p className="text-xs text-slate-500">
            ออกแบบ Flex Message แยกสีตามขั้นตอนซ่อม ส่งเข้ากลุ่ม LINE ช่าง/ผู้บริหาร หรือคัดลอก JSON ไปใช้งานทันที
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowJson((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:border-[#2563EB]"
          >
            {showJson ? <Eye className="h-3.5 w-3.5" /> : <Code2 className="h-3.5 w-3.5" />}
            {showJson ? 'ดูตัวอย่าง Flex' : 'ดูโค้ด JSON'}
          </button>
          <button
            type="button"
            onClick={() => void handleCopyJson()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:border-[#22C55E]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#22C55E]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'คัดลอก JSON แล้ว' : 'คัดลอก Flex JSON'}
          </button>
        </div>
      </div>

      {/* 7-Status Color Legend */}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(STATUS_COLOR_THEMES) as Array<keyof typeof STATUS_COLOR_THEMES>).map((k) => {
          const t = STATUS_COLOR_THEMES[k];
          return (
            <span
              key={k}
              style={{ backgroundColor: t.badgeBg, color: t.badgeText, borderColor: `${t.accentHex}40` }}
              className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold"
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: t.accentHex }} />
              {t.label}
            </span>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Controls & Saved LINE Groups */}
        <div className="xl:col-span-5 space-y-4 text-xs">
          {/* Template Mode Switcher */}
          <div>
            <label className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">รูปแบบการ์ด Flex ที่ต้องการส่ง</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'summary_board' as FlexMode, label: 'บอร์ดสรุปอู่รวม', desc: 'รวมทุกคันแยกแถบสี' },
                { id: 'single_job' as FlexMode, label: 'การ์ดรายคัน', desc: 'สีตามขั้นตอนรถ' },
                { id: 'carousel' as FlexMode, label: 'Carousel เลื่อนดู', desc: 'หลายใบงานรวดเดียว' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setFlexMode(m.id)}
                  className={`rounded-lg border p-2.5 text-left transition-colors ${
                    flexMode === m.id
                      ? 'border-[#2563EB] bg-blue-50/70 dark:bg-blue-950/40 text-[#2563EB]'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                  }`}
                >
                  <div className="font-bold">{m.label}</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {flexMode === 'summary_board' && (
            <div>
              <label className="block font-medium mb-1">หัวข้อบอร์ดสรุปประจำวัน</label>
              <input
                value={boardTitle}
                onChange={(e) => setBoardTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>
          )}

          {flexMode === 'single_job' && (
            <>
              <div>
                <label className="block font-medium mb-1">เลือกใบสั่งซ่อม</label>
                <select
                  value={selectedJob?.id || ''}
                  onChange={(e) => setSelectedJobId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                >
                  {activeJobs.length === 0 && <option value="">-- ยังไม่มีใบงาน (กดสร้างข้อมูลตัวอย่างได้) --</option>}
                  {activeJobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.plateNumber} · {j.jobNumber} ({getWorkflowLabel(j.workflowStep)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">หมายเหตุเพิ่มเติมในการ์ด (ไม่บังคับ)</label>
                <textarea
                  rows={2}
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder="ระบุข้อความแจ้งเตือนทีมช่างหรือลูกค้า..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
            </>
          )}

          {/* Target LINE Group Selector */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2.5 bg-slate-50/70 dark:bg-slate-800/40">
            <div className="flex items-center justify-between">
              <span className="font-semibold flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-[#22C55E]" /> กลุ่ม LINE ปลายทาง ({connectionsState.data.length})
              </span>
              {can('settings', 'create') && (
                <button
                  type="button"
                  onClick={() => setShowAddGroup((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] hover:underline"
                >
                  <Plus className="h-3 w-3" /> บันทึกกลุ่มใหม่
                </button>
              )}
            </div>

            {connectionsState.data.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {connectionsState.data.map((conn) => (
                  <div
                    key={conn.id}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] cursor-pointer ${
                      targetLineId === conn.targetId
                        ? 'border-[#22C55E] bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <button type="button" onClick={() => setTargetLineId(conn.targetId)}>
                      {conn.groupName} ({conn.targetType === 'group' ? 'กลุ่ม' : 'บุคคล'})
                    </button>
                    {can('settings', 'delete') && (
                      <button
                        type="button"
                        onClick={() => userProfile && void softDeleteAuditDoc('line_connections', conn.id, orgId, branchId, userProfile.id)}
                        className="text-slate-400 hover:text-[#EF4444]"
                        title="ลบกลุ่ม"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {showAddGroup && (
              <form onSubmit={handleSaveGroup} className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                <input
                  required
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="ชื่อกลุ่ม เช่น กลุ่มทีมช่างเคาะ-พ่นสี"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                />
                <div className="flex gap-2">
                  <input
                    required
                    value={newGroupId}
                    onChange={(e) => setNewGroupId(e.target.value)}
                    placeholder="LINE Group ID (ขึ้นต้นด้วย C...)"
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
                  />
                  <button type="submit" className="rounded-lg bg-[#2563EB] px-3 py-1.5 font-semibold text-white">
                    บันทึก
                  </button>
                </div>
              </form>
            )}

            <div>
              <label className="block font-medium mb-1">LINE Group ID (C...) / User ID (U...) *</label>
              <input
                value={targetLineId}
                onChange={(e) => setTargetLineId(e.target.value)}
                placeholder="Cxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx หรือ U..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </div>

            <button
              type="button"
              disabled={sending}
              onClick={() => void handleSendToGroup()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#22C55E] py-2.5 font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {sending ? 'กำลังส่ง Flex เข้ากลุ่ม...' : 'ส่ง Flex Message เข้ากลุ่ม LINE ทันที'}
            </button>
          </div>
        </div>

        {/* Right: Pixel-Accurate LINE Chat Mockup OR Raw JSON */}
        <div className="xl:col-span-7">
          {showJson ? (
            <pre className="h-[460px] overflow-auto rounded-xl bg-slate-950 text-emerald-300 p-4 text-[11px] font-mono leading-relaxed">
              {jsonPreview}
            </pre>
          ) : (
            <div className="rounded-xl bg-[#8CABD9] p-4 sm:p-5 min-h-[460px] flex flex-col justify-start overflow-x-auto">
              <div className="flex items-center gap-2 mb-3">
                <div className="h-8 w-8 rounded-full bg-[#0F172A] text-[#38BDF8] flex items-center justify-center text-xs font-bold border border-white/40">
                  AG
                </div>
                <div>
                  <div className="text-xs font-bold text-[#0F172A]">AUTO GARAGE PRO (LINE OA)</div>
                  <div className="text-[10px] text-slate-800/80">ตัวอย่างการแสดงผลจริงในกลุ่ม LINE</div>
                </div>
              </div>

              {flexMode === 'summary_board' && (
                <SummaryBoardVisualPreview jobs={activeJobs} shopName={shopName} title={boardTitle} />
              )}

              {flexMode === 'single_job' && (
                <div className="max-w-[340px]">
                  {selectedJob ? (
                    <SingleJobBubbleVisualPreview job={selectedJob} shopName={shopName} customNote={customNote} />
                  ) : (
                    <div className="rounded-xl bg-white p-5 text-xs text-slate-500 text-center">
                      ยังไม่มีใบสั่งซ่อมในระบบ กด "สร้างข้อมูลตัวอย่าง" เพื่อชมตัวอย่างการ์ด Flex แยกตามสี
                    </div>
                  )}
                </div>
              )}

              {flexMode === 'carousel' && (
                <div className="flex gap-3 overflow-x-auto pb-2">
                  {activeJobs.length === 0 ? (
                    <div className="rounded-xl bg-white p-5 text-xs text-slate-500">
                      ยังไม่มีใบสั่งซ่อมในระบบ
                    </div>
                  ) : (
                    activeJobs.slice(0, 8).map((job) => (
                      <div key={job.id} className="w-[290px] shrink-0">
                        <SingleJobBubbleVisualPreview job={job} shopName={shopName} />
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const SingleJobBubbleVisualPreview: React.FC<{
  job: JobOrder;
  shopName: string;
  customNote?: string;
}> = ({ job, shopName, customNote }) => {
  const theme = getStatusColorTheme(job.workflowStep);
  const statusLabel = getWorkflowLabel(job.workflowStep);
  const pct = Math.max(0, Math.min(100, Math.round(job.progressPercent || 0)));

  return (
    <div className="rounded-2xl overflow-hidden bg-white shadow-lg border border-black/10 text-left">
      <div style={{ backgroundColor: theme.headerBg }} className="p-4 text-white space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold tracking-wide uppercase opacity-90">{shopName}</span>
          <span
            style={{ backgroundColor: theme.badgeBg, color: theme.badgeText }}
            className="rounded-full px-2 py-0.5 text-[10px] font-bold"
          >
            {job.urgency === 'urgent' ? 'งานเร่งด่วน' : theme.emojiLabel}
          </span>
        </div>
        <div className="text-base font-bold leading-snug">
          {job.plateNumber} · {job.vehicleSummary}
        </div>
        <div className="text-[11px] text-white/80 font-mono">ใบงาน {job.jobNumber}</div>
      </div>

      <div className="p-4 space-y-3">
        <div style={{ backgroundColor: theme.badgeBg }} className="rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span style={{ color: theme.badgeText }} className="text-xs font-bold">
              {statusLabel}
            </span>
            <span style={{ color: theme.badgeText }} className="text-sm font-bold tabular-nums">
              {pct}%
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-white overflow-hidden">
            <div
              style={{ width: `${Math.max(4, pct)}%`, backgroundColor: theme.progressHex }}
              className="h-full rounded-full transition-all"
            />
          </div>
        </div>

        <div className="space-y-1.5 text-[11px]">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">ลูกค้า</span>
            <span className="font-semibold text-slate-900 text-right">{job.customerName}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">ช่าง / ช่องซ่อม</span>
            <span className="text-slate-900 text-right">
              {job.leadTechnicianName || '-'} {job.bayName ? `· ${job.bayName}` : ''}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">กำหนดส่งมอบ</span>
            <span style={{ color: theme.accentHex }} className="font-bold tabular-nums">
              {job.dueDate}
            </span>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-2.5 text-[11px] text-slate-600 leading-relaxed">
          {customNote?.trim() || job.repairSummary}
        </div>

        {job.portalTokenId && (
          <div
            style={{ backgroundColor: theme.accentHex }}
            className="rounded-lg py-2 text-center text-xs font-semibold text-white"
          >
            เปิดหน้าติดตามสถานะรถ
          </div>
        )}
      </div>
    </div>
  );
};

const SummaryBoardVisualPreview: React.FC<{
  jobs: JobOrder[];
  shopName: string;
  title: string;
}> = ({ jobs, shopName, title }) => {
  const counts: Record<keyof typeof STATUS_COLOR_THEMES, number> = {
    intake: 0,
    waiting: 0,
    body: 0,
    paint: 0,
    qc: 0,
    rework: 0,
    delivery: 0,
  };
  for (const job of jobs) {
    counts[getStatusColorTheme(job.workflowStep).key] += 1;
  }

  return (
    <div className="max-w-[440px] rounded-2xl overflow-hidden bg-white shadow-lg border border-black/10">
      <div className="bg-[#0F172A] p-4 text-white space-y-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-bold text-[#38BDF8]">{shopName}</span>
          <span className="text-slate-400">{new Date().toLocaleDateString('th-TH', { dateStyle: 'medium' })}</span>
        </div>
        <div className="text-base font-bold">{title}</div>
        <div className="text-[11px] text-slate-300">งานซ่อมทั้งหมด {jobs.length} คัน (แยกแถบสีตามขั้นตอนซ่อม)</div>
      </div>

      <div className="p-3.5 space-y-3">
        <div className="grid grid-cols-4 gap-1.5">
          {(['intake', 'waiting', 'body', 'paint'] as const).map((k) => {
            const t = STATUS_COLOR_THEMES[k];
            return (
              <div key={k} style={{ backgroundColor: t.badgeBg, color: t.badgeText }} className="rounded-lg p-1.5 text-center">
                <div className="text-sm font-bold tabular-nums">{counts[k]}</div>
                <div className="text-[9px] font-semibold leading-tight">{t.emojiLabel}</div>
              </div>
            );
          })}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {(['qc', 'rework', 'delivery'] as const).map((k) => {
            const t = STATUS_COLOR_THEMES[k];
            return (
              <div key={k} style={{ backgroundColor: t.badgeBg, color: t.badgeText }} className="rounded-lg p-1.5 text-center">
                <div className="text-sm font-bold tabular-nums">{counts[k]}</div>
                <div className="text-[9px] font-semibold leading-tight">{t.emojiLabel}</div>
              </div>
            );
          })}
        </div>

        <div className="border-t border-slate-100 pt-2.5 space-y-2">
          {jobs.length === 0 ? (
            <div className="py-4 text-center text-xs text-slate-400">ยังไม่มีใบสั่งซ่อมในระบบ</div>
          ) : (
            jobs.slice(0, 8).map((job) => {
              const t = getStatusColorTheme(job.workflowStep);
              return (
                <div key={job.id} className="flex items-center gap-2.5 rounded-lg bg-slate-50 p-2.5">
                  <div style={{ backgroundColor: t.accentHex }} className="w-1.5 self-stretch rounded-full shrink-0" />
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900 truncate">
                        {job.plateNumber} · {job.vehicleSummary}
                      </span>
                      <span style={{ color: t.accentHex }} className="font-bold tabular-nums shrink-0">
                        {job.progressPercent}%
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        style={{ backgroundColor: t.badgeBg, color: t.badgeText }}
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                      >
                        {getWorkflowLabel(job.workflowStep)}
                      </span>
                      <span className="text-[10px] text-slate-500 truncate">
                        ช่าง: {job.leadTechnicianName || '-'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
