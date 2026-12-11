import * as XLSX from 'xlsx';
import type { WorkflowStepKey } from '../types/garage';
import { WORKFLOW_STEPS, WORKFLOW_TEMPLATES } from './constants';

// Integer satang helpers prevent IEEE-754 floating-point drift on financial totals
export function toSatang(baht: number): number {
  if (!Number.isFinite(baht)) return 0;
  return Math.round(baht * 100);
}

export function fromSatang(satang: number): number {
  if (!Number.isFinite(satang)) return 0;
  return satang / 100;
}

export function formatTHB(satang: number): string {
  const value = fromSatang(satang);
  return new Intl.NumberFormat('th-TH', {
    style: 'currency',
    currency: 'THB',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatNumber(num: number): string {
  return new Intl.NumberFormat('th-TH').format(Number.isFinite(num) ? num : 0);
}

export function calcQuotationTotals(
  items: Array<{
    qty: number;
    unitPriceSatang: number;
    discountSatang: number;
    costSatang: number;
    vatExempt?: boolean;
  }>,
  vatRate: number,
  headerDiscountSatang = 0,
) {
  let subtotalSatang = 0;
  let taxableSatang = 0;
  let totalCostSatang = 0;

  for (const item of items) {
    const lineGross = Math.round(item.qty * item.unitPriceSatang);
    const lineNet = Math.max(0, lineGross - Math.round(item.discountSatang || 0));
    subtotalSatang += lineNet;
    if (!item.vatExempt) {
      taxableSatang += lineNet;
    }
    totalCostSatang += Math.round(item.qty * (item.costSatang || 0));
  }

  const netBeforeVat = Math.max(0, subtotalSatang - Math.round(headerDiscountSatang));
  const taxableAfterDiscount =
    subtotalSatang > 0 ? Math.round((taxableSatang * netBeforeVat) / subtotalSatang) : 0;
  const vatSatang = Math.round((taxableAfterDiscount * vatRate) / 100);
  const grandTotalSatang = netBeforeVat + vatSatang;

  return {
    subtotalSatang,
    discountSatang: Math.round(headerDiscountSatang),
    vatSatang,
    grandTotalSatang,
    totalCostSatang,
  };
}

export function calcJobProfitability(params: {
  revenueBeforeVatSatang: number;
  partsCostSatang: number;
  paintCostSatang: number;
  laborCostSatang: number;
  subcontractCostSatang: number;
  reworkCostSatang: number;
}) {
  const directCostSatang =
    params.partsCostSatang +
    params.paintCostSatang +
    params.laborCostSatang +
    params.subcontractCostSatang +
    params.reworkCostSatang;

  const grossProfitSatang = params.revenueBeforeVatSatang - directCostSatang;
  const grossMarginPercent =
    params.revenueBeforeVatSatang > 0
      ? Math.round((grossProfitSatang / params.revenueBeforeVatSatang) * 1000) / 10
      : 0;

  return {
    directCostSatang,
    grossProfitSatang,
    grossMarginPercent,
  };
}

export function calcWorkflowProgress(
  repairType: 'engine' | 'body_paint' | 'maintenance' | 'insurance',
  completedSteps: WorkflowStepKey[],
  currentStep: WorkflowStepKey,
): number {
  const templateKey =
    repairType === 'engine' ? 'engine' : repairType === 'maintenance' ? 'maintenance' : 'body_paint';
  const sequence = WORKFLOW_TEMPLATES[templateKey];
  const uniqueCompleted = new Set<WorkflowStepKey>(completedSteps);
  if (currentStep === 'closed' || currentStep === 'delivered') {
    uniqueCompleted.add(currentStep);
  }
  const doneCount = sequence.filter((s) => uniqueCompleted.has(s)).length;
  if (currentStep === 'closed') return 100;
  return Math.min(100, Math.round((doneCount / sequence.length) * 100));
}

export function getWorkflowLabel(key: WorkflowStepKey): string {
  return WORKFLOW_STEPS.find((s) => s.key === key)?.label ?? key;
}

export function formatThaiDate(
  dateInput: string | Date | { toDate?: () => Date } | undefined | null,
  calendar: 'BE' | 'AD' = 'BE',
  includeTime = false,
): string {
  if (!dateInput) return '-';
  let date: Date;
  if (typeof dateInput === 'string') {
    date = new Date(dateInput);
  } else if (dateInput instanceof Date) {
    date = dateInput;
  } else if (typeof dateInput === 'object' && typeof dateInput.toDate === 'function') {
    date = dateInput.toDate();
  } else {
    return '-';
  }
  if (Number.isNaN(date.getTime())) return String(dateInput);

  const opts: Intl.DateTimeFormatOptions = {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  };

  return new Intl.DateTimeFormat(calendar === 'BE' ? 'th-TH-u-ca-buddhist' : 'th-TH-u-ca-gregory', opts).format(
    date,
  );
}

export function todayBangkokISO(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function normalizeThaiSearch(...parts: Array<string | undefined | null>): string {
  return parts
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .replace(/[\s\-_]+/g, ' ')
    .trim();
}

export function maskPlateForPortal(plate: string): string {
  const clean = plate.trim();
  if (clean.length <= 4) return clean;
  return `${clean.slice(0, 2)} **${clean.slice(-2)}`;
}

export function generateSecureToken(length = 32): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export async function compressImageFile(file: File, maxDimension = 1440, quality = 0.78): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else resolve(file);
        },
        'image/jpeg',
        quality,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    };
    img.src = url;
  });
}

export function exportRowsToExcel(rows: Record<string, unknown>[], filename: string, sheetName = 'Report'): void {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, `${filename}.xlsx`);
}

export function exportRowsToCSV(rows: Record<string, unknown>[], filename: string): void {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(worksheet);
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

const THAI_NUMS = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
const THAI_POS = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน', 'ล้าน'];

function readThaiInteger(numStr: string): string {
  if (!numStr || Number(numStr) === 0) return 'ศูนย์';
  let result = '';
  const len = numStr.length;
  for (let i = 0; i < len; i++) {
    const n = Number(numStr[i]);
    const pos = (len - i - 1) % 6;
    if (n !== 0) {
      if (pos === 0 && n === 1 && len > 1 && numStr[i - 1] !== '0') {
        result += 'เอ็ด';
      } else if (pos === 1 && n === 2) {
        result += 'ยี่';
      } else if (pos === 1 && n === 1) {
        result += '';
      } else {
        result += THAI_NUMS[n];
      }
      result += THAI_POS[pos];
    }
    if (pos === 0 && len - i - 1 >= 6) {
      result += 'ล้าน';
    }
  }
  return result;
}

export function toThaiBahtText(satang: number): string {
  if (!Number.isFinite(satang) || satang <= 0) return 'ศูนย์บาทถ้วน';
  const rounded = Math.round(satang);
  const baht = Math.floor(rounded / 100);
  const st = rounded % 100;
  const bahtText = readThaiInteger(String(baht)) + 'บาท';
  if (st === 0) return `${bahtText}ถ้วน`;
  return `${bahtText}${readThaiInteger(String(st).padStart(2, '0'))}สตางค์`;
}

export function formatThaiBillDate(isoDate?: string, calendar: 'BE' | 'AD' = 'BE'): string {
  if (!isoDate) return '-';
  const d = new Date(isoDate.length === 10 ? `${isoDate}T00:00:00` : isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const day = d.getDate();
  const month = months[d.getMonth()];
  const fullYear = calendar === 'BE' ? d.getFullYear() + 543 : d.getFullYear();
  const shortYear = String(fullYear).slice(-2);
  return `${day} ${month} ${shortYear}`;
}

