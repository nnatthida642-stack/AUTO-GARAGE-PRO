import { getWorkflowLabel } from './formatters';
import type { JobOrder, WorkflowStepKey } from '../types/garage';

export interface StatusColorTheme {
  key: 'intake' | 'waiting' | 'body' | 'paint' | 'qc' | 'rework' | 'delivery';
  label: string;
  headerBg: string;
  accentHex: string;
  badgeBg: string;
  badgeText: string;
  progressHex: string;
  emojiLabel: string;
}

export const STATUS_COLOR_THEMES: Record<StatusColorTheme['key'], StatusColorTheme> = {
  intake: {
    key: 'intake',
    label: 'รับรถ / ตรวจสภาพ',
    headerBg: '#0369A1',
    accentHex: '#0284C7',
    badgeBg: '#E0F2FE',
    badgeText: '#0369A1',
    progressHex: '#0EA5E9',
    emojiLabel: 'รับรถเข้าซ่อม',
  },
  waiting: {
    key: 'waiting',
    label: 'ประเมิน / รออนุมัติ / รออะไหล่',
    headerBg: '#B45309',
    accentHex: '#D97706',
    badgeBg: '#FEF3C7',
    badgeText: '#B45309',
    progressHex: '#F59E0B',
    emojiLabel: 'รอดำเนินการ',
  },
  body: {
    key: 'body',
    label: 'ถอดประกอบ / เคาะตัวถัง',
    headerBg: '#5B21B6',
    accentHex: '#7C3AED',
    badgeBg: '#EDE9FE',
    badgeText: '#5B21B6',
    progressHex: '#8B5CF6',
    emojiLabel: 'งานตัวถัง',
  },
  paint: {
    key: 'paint',
    label: 'เตรียมพื้น / พ่นสี / อบสี',
    headerBg: '#BE185D',
    accentHex: '#DB2777',
    badgeBg: '#FCE7F3',
    badgeText: '#BE185D',
    progressHex: '#EC4899',
    emojiLabel: 'งานทำสี',
  },
  qc: {
    key: 'qc',
    label: 'ประกอบ / ตรวจสอบ QC',
    headerBg: '#0F766E',
    accentHex: '#0D9488',
    badgeBg: '#CCFBF1',
    badgeText: '#0F766E',
    progressHex: '#14B8A6',
    emojiLabel: 'ตรวจสอบคุณภาพ',
  },
  rework: {
    key: 'rework',
    label: 'แก้ไขงาน / เร่งด่วน',
    headerBg: '#B91C1C',
    accentHex: '#DC2626',
    badgeBg: '#FEE2E2',
    badgeText: '#B91C1C',
    progressHex: '#EF4444',
    emojiLabel: 'งานแก้ไข',
  },
  delivery: {
    key: 'delivery',
    label: 'พร้อมส่งมอบ / ส่งมอบแล้ว',
    headerBg: '#15803D',
    accentHex: '#16A34A',
    badgeBg: '#DCFCE7',
    badgeText: '#15803D',
    progressHex: '#22C55E',
    emojiLabel: 'พร้อมส่งมอบ',
  },
};

export function getStatusColorTheme(step: WorkflowStepKey): StatusColorTheme {
  if (step === 'rework') return STATUS_COLOR_THEMES.rework;
  if (['appointment', 'checkin', 'damage_inspect'].includes(step)) return STATUS_COLOR_THEMES.intake;
  if (['estimating', 'wait_customer_approve', 'wait_insurance_approve', 'approved', 'wait_parts'].includes(step)) {
    return STATUS_COLOR_THEMES.waiting;
  }
  if (['disassembly', 'body_repair', 'welding_pulling'].includes(step)) return STATUS_COLOR_THEMES.body;
  if (['putty_prep', 'sanding', 'primer', 'paint_mixing', 'base_coat', 'clear_coat', 'baking', 'polishing'].includes(step)) {
    return STATUS_COLOR_THEMES.paint;
  }
  if (['reassembly', 'qc_check'].includes(step)) return STATUS_COLOR_THEMES.qc;
  return STATUS_COLOR_THEMES.delivery;
}

export interface FlexMessageEnvelope {
  type: 'flex';
  altText: string;
  contents: Record<string, unknown>;
}

export function buildJobStatusBubble(
  job: Pick<
    JobOrder,
    | 'jobNumber'
    | 'plateNumber'
    | 'vehicleSummary'
    | 'customerName'
    | 'workflowStep'
    | 'progressPercent'
    | 'dueDate'
    | 'leadTechnicianName'
    | 'bayName'
    | 'urgency'
    | 'repairSummary'
    | 'portalTokenId'
  >,
  options?: {
    shopName?: string;
    customNote?: string;
    portalOrigin?: string;
    imageUrl?: string;
  },
): Record<string, unknown> {
  const theme = getStatusColorTheme(job.workflowStep);
  const statusLabel = getWorkflowLabel(job.workflowStep);
  const pct = Math.max(0, Math.min(100, Math.round(job.progressPercent || 0)));
  const shopName = options?.shopName || 'AUTO GARAGE PRO';
  const portalUrl =
    job.portalTokenId && options?.portalOrigin?.startsWith('https://')
      ? `${options.portalOrigin}/?portal=${job.portalTokenId}`
      : undefined;

  const bubble: Record<string, unknown> = {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: theme.headerBg,
      paddingAll: '16px',
      spacing: 'xs',
      contents: [
        {
          type: 'box',
          layout: 'horizontal',
          alignItems: 'center',
          contents: [
            {
              type: 'text',
              text: shopName,
              color: '#FFFFFF',
              size: 'xxs',
              weight: 'bold',
              flex: 1,
            },
            {
              type: 'box',
              layout: 'vertical',
              backgroundColor: theme.badgeBg,
              cornerRadius: '99px',
              paddingStart: '8px',
              paddingEnd: '8px',
              paddingTop: '2px',
              paddingBottom: '2px',
              contents: [
                {
                  type: 'text',
                  text: job.urgency === 'urgent' ? 'งานเร่งด่วน' : theme.emojiLabel,
                  size: 'xxs',
                  weight: 'bold',
                  color: theme.badgeText,
                },
              ],
            },
          ],
        },
        {
          type: 'text',
          text: `${job.plateNumber} · ${job.vehicleSummary}`,
          color: '#FFFFFF',
          size: 'lg',
          weight: 'bold',
          wrap: true,
        },
        {
          type: 'text',
          text: `ใบงาน ${job.jobNumber}`,
          color: '#E2E8F0',
          size: 'xs',
        },
      ],
    },
    body: {
      type: 'box',
      layout: 'vertical',
      paddingAll: '16px',
      spacing: 'md',
      backgroundColor: '#FFFFFF',
      contents: [
        // Colored status banner pill + progress %
        {
          type: 'box',
          layout: 'vertical',
          backgroundColor: theme.badgeBg,
          cornerRadius: '10px',
          paddingAll: '12px',
          spacing: 'sm',
          contents: [
            {
              type: 'box',
              layout: 'horizontal',
              alignItems: 'center',
              contents: [
                {
                  type: 'text',
                  text: statusLabel,
                  size: 'sm',
                  weight: 'bold',
                  color: theme.badgeText,
                  flex: 1,
                  wrap: true,
                },
                {
                  type: 'text',
                  text: `${pct}%`,
                  size: 'md',
                  weight: 'bold',
                  color: theme.badgeText,
                  align: 'end',
                },
              ],
            },
            {
              type: 'box',
              layout: 'vertical',
              backgroundColor: '#FFFFFF',
              height: '8px',
              cornerRadius: '4px',
              contents: [
                {
                  type: 'box',
                  layout: 'vertical',
                  width: `${Math.max(4, pct)}%`,
                  height: '8px',
                  backgroundColor: theme.progressHex,
                  cornerRadius: '4px',
                  contents: [],
                },
              ],
            },
          ],
        },
        // Metadata rows
        {
          type: 'box',
          layout: 'vertical',
          spacing: 'xs',
          contents: [
            {
              type: 'box',
              layout: 'horizontal',
              contents: [
                { type: 'text', text: 'ลูกค้า', size: 'xs', color: '#64748B', flex: 2 },
                { type: 'text', text: job.customerName || '-', size: 'xs', color: '#0F172A', weight: 'bold', flex: 4, align: 'end', wrap: true },
              ],
            },
            {
              type: 'box',
              layout: 'horizontal',
              contents: [
                { type: 'text', text: 'ช่าง / ช่องซ่อม', size: 'xs', color: '#64748B', flex: 2 },
                {
                  type: 'text',
                  text: `${job.leadTechnicianName || 'ยังไม่ระบุ'}${job.bayName ? ` · ${job.bayName}` : ''}`,
                  size: 'xs',
                  color: '#0F172A',
                  flex: 4,
                  align: 'end',
                  wrap: true,
                },
              ],
            },
            {
              type: 'box',
              layout: 'horizontal',
              contents: [
                { type: 'text', text: 'กำหนดส่งมอบ', size: 'xs', color: '#64748B', flex: 2 },
                { type: 'text', text: job.dueDate || '-', size: 'xs', color: theme.accentHex, weight: 'bold', flex: 4, align: 'end' },
              ],
            },
          ],
        },
        { type: 'separator', color: '#E2E8F0' },
        {
          type: 'text',
          text: options?.customNote?.trim() || job.repairSummary || `อัปเดตสถานะงานซ่อมขั้นตอน "${statusLabel}"`,
          size: 'xs',
          color: '#334155',
          wrap: true,
        },
      ],
    },
  };

  if (options?.imageUrl && options.imageUrl.startsWith('https://')) {
    bubble.hero = {
      type: 'image',
      url: options.imageUrl,
      size: 'full',
      aspectRatio: '16:9',
      aspectMode: 'cover',
    };
  }

  if (portalUrl) {
    bubble.footer = {
      type: 'box',
      layout: 'vertical',
      paddingAll: '12px',
      contents: [
        {
          type: 'button',
          style: 'primary',
          color: theme.accentHex,
          height: 'sm',
          action: {
            type: 'uri',
            label: 'เปิดหน้าติดตามสถานะรถ',
            uri: portalUrl,
          },
        },
      ],
    };
  }

  return bubble;
}

export function buildSingleJobFlexMessage(
  job: JobOrder,
  options?: { shopName?: string; customNote?: string; portalOrigin?: string; imageUrl?: string },
): FlexMessageEnvelope {
  const statusLabel = getWorkflowLabel(job.workflowStep);
  return {
    type: 'flex',
    altText: `[${statusLabel}] ${job.plateNumber} (${job.jobNumber}) - ${job.progressPercent}%`,
    contents: buildJobStatusBubble(job, options),
  };
}

export function buildGroupSummaryBoardFlex(
  jobs: JobOrder[],
  options?: { shopName?: string; title?: string; dateText?: string },
): FlexMessageEnvelope {
  const shopName = options?.shopName || 'AUTO GARAGE PRO';
  const title = options?.title || 'สรุปสถานะรถในอู่ประจำวัน';
  const dateText = options?.dateText || new Date().toLocaleDateString('th-TH', { dateStyle: 'medium' });

  const counts = {
    intake: 0,
    waiting: 0,
    body: 0,
    paint: 0,
    qc: 0,
    rework: 0,
    delivery: 0,
  };

  for (const job of jobs) {
    const t = getStatusColorTheme(job.workflowStep);
    counts[t.key] += 1;
  }

  const statBadges = (Object.keys(STATUS_COLOR_THEMES) as Array<StatusColorTheme['key']>).map((key) => {
    const t = STATUS_COLOR_THEMES[key];
    return {
      type: 'box',
      layout: 'vertical',
      backgroundColor: t.badgeBg,
      cornerRadius: '8px',
      paddingAll: '6px',
      flex: 1,
      contents: [
        {
          type: 'text',
          text: String(counts[key]),
          size: 'md',
          weight: 'bold',
          color: t.badgeText,
          align: 'center',
        },
        {
          type: 'text',
          text: t.emojiLabel,
          size: 'xxs',
          color: t.badgeText,
          align: 'center',
          wrap: true,
        },
      ],
    };
  });

  const jobRows = jobs.slice(0, 8).map((job) => {
    const t = getStatusColorTheme(job.workflowStep);
    const label = getWorkflowLabel(job.workflowStep);
    return {
      type: 'box',
      layout: 'horizontal',
      spacing: 'sm',
      paddingAll: '10px',
      backgroundColor: '#F8FAFC',
      cornerRadius: '8px',
      alignItems: 'center',
      contents: [
        {
          type: 'box',
          layout: 'vertical',
          width: '5px',
          height: '44px',
          backgroundColor: t.accentHex,
          cornerRadius: '3px',
          contents: [],
        },
        {
          type: 'box',
          layout: 'vertical',
          flex: 1,
          spacing: 'xs',
          contents: [
            {
              type: 'box',
              layout: 'horizontal',
              contents: [
                {
                  type: 'text',
                  text: `${job.plateNumber} · ${job.vehicleSummary}`,
                  size: 'xs',
                  weight: 'bold',
                  color: '#0F172A',
                  flex: 1,
                },
                {
                  type: 'text',
                  text: `${job.progressPercent}%`,
                  size: 'xs',
                  weight: 'bold',
                  color: t.accentHex,
                  align: 'end',
                },
              ],
            },
            {
              type: 'box',
              layout: 'horizontal',
              alignItems: 'center',
              contents: [
                {
                  type: 'box',
                  layout: 'vertical',
                  backgroundColor: t.badgeBg,
                  cornerRadius: '4px',
                  paddingStart: '6px',
                  paddingEnd: '6px',
                  paddingTop: '2px',
                  paddingBottom: '2px',
                  contents: [
                    {
                      type: 'text',
                      text: label,
                      size: 'xxs',
                      weight: 'bold',
                      color: t.badgeText,
                    },
                  ],
                },
                {
                  type: 'text',
                  text: job.leadTechnicianName ? `ช่าง: ${job.leadTechnicianName}` : job.jobNumber,
                  size: 'xxs',
                  color: '#64748B',
                  align: 'end',
                  flex: 1,
                },
              ],
            },
          ],
        },
      ],
    };
  });

  const contents = {
    type: 'bubble',
    size: 'giga',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: '#0F172A',
      paddingAll: '16px',
      spacing: 'xs',
      contents: [
        {
          type: 'box',
          layout: 'horizontal',
          contents: [
            { type: 'text', text: shopName, color: '#38BDF8', size: 'xs', weight: 'bold', flex: 1 },
            { type: 'text', text: dateText, color: '#94A3B8', size: 'xs', align: 'end' },
          ],
        },
        {
          type: 'text',
          text: title,
          color: '#FFFFFF',
          size: 'lg',
          weight: 'bold',
        },
        {
          type: 'text',
          text: `งานซ่อมทั้งหมด ${jobs.length} คัน (แยกแถบสีตามขั้นตอนซ่อม)`,
          color: '#CBD5E1',
          size: 'xs',
        },
      ],
    },
    body: {
      type: 'box',
      layout: 'vertical',
      paddingAll: '14px',
      spacing: 'sm',
      backgroundColor: '#FFFFFF',
      contents: [
        {
          type: 'box',
          layout: 'horizontal',
          spacing: 'xs',
          contents: statBadges.slice(0, 4),
        },
        {
          type: 'box',
          layout: 'horizontal',
          spacing: 'xs',
          contents: statBadges.slice(4, 7),
        },
        { type: 'separator', margin: 'sm', color: '#E2E8F0' },
        ...(jobRows.length > 0
          ? jobRows
          : [
              {
                type: 'text',
                text: 'ยังไม่มีใบสั่งซ่อมในระบบ',
                size: 'xs',
                color: '#64748B',
                align: 'center',
              },
            ]),
      ],
    },
  };

  return {
    type: 'flex',
    altText: `${title} (${jobs.length} คัน) - ${dateText}`,
    contents,
  };
}

export function buildGroupCarouselFlex(
  jobs: JobOrder[],
  options?: { shopName?: string; portalOrigin?: string },
): FlexMessageEnvelope {
  const bubbles = jobs.slice(0, 10).map((job) =>
    buildJobStatusBubble(job, {
      shopName: options?.shopName,
      portalOrigin: options?.portalOrigin,
    }),
  );

  return {
    type: 'flex',
    altText: `อัปเดตสถานะงานซ่อม ${bubbles.length} คัน (แยกสีตามสถานะ)`,
    contents: {
      type: 'carousel',
      contents: bubbles,
    },
  };
}
