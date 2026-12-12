import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Search,
  CheckCircle2,
  Circle,
  ArrowRight,
  CarFront,
  FileText,
  Wrench,
  ShieldCheck,
  Package,
  Wallet,
  MessageSquare,
  BarChart3,
  Settings,
  Lightbulb,
  AlertTriangle,
  Printer,
  RotateCcw,
} from 'lucide-react';
import type { MenuId } from '../types/garage';
import { ROLE_LABELS } from '../lib/constants';
import { useAuth } from '../contexts/AuthContext';

interface GuideStep {
  stepNumber: number;
  title: string;
  detail: string;
  targetMenu?: MenuId;
  targetLabel?: string;
  tip?: string;
}

interface GuideChapter {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  audience: string;
  icon: React.ComponentType<{ className?: string }>;
  accentColor: string;
  primaryMenu: MenuId;
  primaryMenuLabel: string;
  steps: GuideStep[];
  warnings?: string[];
}

const ONBOARDING_CHECKLIST: Array<{ id: string; title: string; menu: MenuId; hint: string }> = [
  { id: 'chk_org', title: '1. ตรวจสอบข้อมูลอู่ สาขา และอัตรา VAT 7%', menu: 'settings', hint: 'เมนู ตั้งค่าระบบ > องค์กรและสาขา' },
  { id: 'chk_demo', title: '2. สร้างข้อมูลตัวอย่าง (ลูกค้า รถ ใบงาน บิล) ไว้ทดลองใช้งาน', menu: 'dashboard', hint: 'กดปุ่ม "สร้างข้อมูลตัวอย่าง" ที่หน้า Dashboard' },
  { id: 'chk_checkin', title: '3. ทดลองรับรถเข้าซ่อม มาร์กจุดเสียหาย และเซ็นชื่อรับรถ', menu: 'checkins', hint: 'เมนู รับรถเข้าซ่อม > + รับรถใหม่' },
  { id: 'chk_quote', title: '4. ออกใบเสนอราคา และแปลงเป็นใบสั่งซ่อม (Job Order)', menu: 'quotations', hint: 'เมนู ประเมินราคา > แปลงเป็นใบสั่งซ่อม' },
  { id: 'chk_workflow', title: '5. อัปเดตสถานะงานซ่อม 26 ขั้นตอน และงานเคาะ/พ่นสี', menu: 'workflow', hint: 'เมนู ติดตามงานซ่อม (Kanban)' },
  { id: 'chk_line', title: '6. เชื่อมต่อ LINE Group และลองส่งการ์ด Flex แยกสีสถานะ', menu: 'messages', hint: 'เมนู ข้อความและแจ้งเตือน > LINE Flex Studio' },
  { id: 'chk_qc', title: '7. ตรวจรับคุณภาพ QC และส่งมอบรถพร้อมใบรับประกัน', menu: 'qc', hint: 'เมนู ตรวจสอบ QC > ส่งมอบรถ' },
  { id: 'chk_bill', title: '8. ออกบิลเงินสด / ใบเสร็จ / บิล VAT (ณัฐเจริญยนต์) และพิมพ์', menu: 'billing_docs', hint: 'เมนู ออกบิล / ใบเสร็จ / VAT' },
];

const GUIDE_CHAPTERS: GuideChapter[] = [
  {
    id: 'ch_start',
    number: 'บทที่ 1',
    title: 'เริ่มต้นใช้งานระบบ ตั้งค่าร้าน พนักงาน และข้อมูลตัวอย่าง',
    subtitle: 'ตั้งค่าพื้นฐานของอู่ สาขา สิทธิ์พนักงานทั้ง 14 ตำแหน่ง และสร้างข้อมูลทดลองใช้ได้ใน 1 นาที',
    audience: 'เจ้าของอู่ / ผู้จัดการ / Super Admin',
    icon: Settings,
    accentColor: 'text-[#2563EB] bg-blue-50 dark:bg-blue-950/50',
    primaryMenu: 'settings',
    primaryMenuLabel: 'ไปหน้าตั้งค่าระบบ',
    steps: [
      {
        stepNumber: 1,
        title: 'เข้าสู่ระบบและเลือกสาขาที่ทำงานอยู่',
        detail: 'มุมขวาบนของหน้าจอมีช่องเลือกสาขา (เช่น สำนักงานใหญ่ หรือ ทุกสาขา) สำหรับ Super Admin / Owner / Manager สามารถดูภาพรวมทุกสาขาพร้อมกัน หรือเจาะจงสาขาเดียวได้',
        targetMenu: 'dashboard',
        targetLabel: 'เปิดหน้า Dashboard',
      },
      {
        stepNumber: 2,
        title: 'เติมข้อมูลตัวอย่าง (Simple Data) สำหรับซ้อมใช้งานจริง',
        detail: 'หากเพิ่งเปิดใช้งานครั้งแรก สามารถกดปุ่ม "สร้างข้อมูลตัวอย่าง (3–5 รายการ)" บนหน้า Dashboard ระบบจะสร้างข้อมูลลูกค้า รถยนต์ ใบสั่งซ่อม งานเคาะ/ทำสี เคลมประกัน คลังอะไหล่ และบิลตัวอย่างให้ครบทุกเมนูโดยไม่ทับข้อมูลเดิม',
        targetMenu: 'dashboard',
        targetLabel: 'ไปสร้างข้อมูลตัวอย่าง',
        tip: 'สามารถกดเพิ่มได้ทุกเมื่อโดยข้อมูลจริงที่คุณบันทึกไว้จะไม่สูญหาย',
      },
      {
        stepNumber: 3,
        title: 'ตั้งค่าข้อมูลองค์กรและหมายเหตุท้ายเอกสาร',
        detail: 'เข้าไปที่เมนู "ตั้งค่าระบบ" เพื่อตรวจสอบชื่ออู่ เลขประจำตัวผู้เสียภาษี อัตรา VAT (ค่าเริ่มต้น 7%) ระบบปฏิทิน (พ.ศ. / ค.ศ.) และเพิ่มสาขาใหม่หากมีหลายสาขา',
        targetMenu: 'settings',
        targetLabel: 'ไปที่ตั้งค่าระบบ',
      },
      {
        stepNumber: 4,
        title: 'กำหนดสิทธิ์ผู้ใช้งานและพนักงาน (14 บทบาท)',
        detail: 'ในเมนู "ตั้งค่าระบบ" หรือ "พนักงาน" ให้กำหนดบทบาทให้ทีมงาน เช่น พนักงานรับรถ (SA), ช่างเคาะ, ช่างพ่นสี, QC, คลังอะไหล่, บัญชี เพื่อให้แต่ละคนเห็นเฉพาะเมนูที่เกี่ยวข้องและควบคุมสิทธิ์อนุมัติได้ปลอดภัย',
        targetMenu: 'employees',
        targetLabel: 'ไปจัดการพนักงาน',
      },
    ],
    warnings: [
      'หากนำแอปขึ้นเว็บภายนอก (เช่น Netlify) แล้วล็อกอิน Google ไม่ผ่าน ให้เพิ่มชื่อโดเมนใน Firebase Console > Authentication > Settings > Authorized domains',
    ],
  },
  {
    id: 'ch_intake',
    number: 'บทที่ 2',
    title: 'รับรถเข้าซ่อม ประเมินราคา และเปิดใบสั่งซ่อม (Front Office)',
    subtitle: 'ขั้นตอนแบบจับมือทำตั้งแต่ลูกค้านัดหมาย ตรวจรับรถรอบคัน มาร์กจุดแผล เซ็นรับรถ จนถึงออกใบเสนอราคา',
    audience: 'พนักงานรับรถ (SA) / ประเมินราคา (Estimator)',
    icon: CarFront,
    accentColor: 'text-[#0EA5E9] bg-sky-50 dark:bg-sky-950/50',
    primaryMenu: 'checkins',
    primaryMenuLabel: 'ไปหน้ารับรถเข้าซ่อม',
    steps: [
      {
        stepNumber: 1,
        title: 'ลงตารางนัดหมายล่วงหน้า (ถ้ามี)',
        detail: 'ไปที่เมนู "ปฏิทินนัดหมาย" กด "+ สร้างนัดหมาย" เลือกลูกค้า รถยนต์ ประเภทงาน (เคาะพ่นสี / เครื่องยนต์ / เช็กระยะ) วัน-เวลา และช่องซ่อม เพื่อเตรียมคิวล่วงหน้า',
        targetMenu: 'appointments',
        targetLabel: 'ไปปฏิทินนัดหมาย',
      },
      {
        stepNumber: 2,
        title: 'บันทึกรับรถเข้าซ่อม & ตรวจสภาพรอบคัน',
        detail: 'ไปที่เมนู "รับรถเข้าซ่อม" กด "+ รับรถใหม่" เลือกลูกค้าและรถยนต์ (หรือกรอกใหม่ได้เลย) บันทึกเลขไมล์ ระดับน้ำมัน ทรัพย์สินมีค่าในรถ และอัปโหลดรูปรอบคันเพื่อเป็นหลักฐาน',
        targetMenu: 'checkins',
        targetLabel: 'ไปรับรถเข้าซ่อม',
      },
      {
        stepNumber: 3,
        title: 'มาร์กจุดเสียหายบนแผนผังตัวถังรถยนต์',
        detail: 'ในฟอร์มรับรถ ให้คลิกเลือกความเสียหายบนรูปแผนผังรถยนต์ (หน้า / หลัง / ซ้าย / ขวา / บน) เพื่อปักหมุดจุดบุบ ครูด หรือแตกร้าว พร้อมเลือกประเภทแผลและความรุนแรง จากนั้นให้ลูกค้าเซ็นชื่อยืนยันบนหน้าจอแล้วกดบันทึก',
        tip: 'หลังบันทึก สามารถกดปุ่ม "พิมพ์ A4" เพื่อพิมพ์ใบรับรถให้ลูกค้าเซ็นเก็บไว้เป็นหลักฐานได้ทันที',
      },
      {
        stepNumber: 4,
        title: 'สร้างใบเสนอราคา (Quotation) และแปลงเป็นใบสั่งซ่อม',
        detail: 'ไปที่เมนู "ประเมินราคา" กด "+ สร้างใบเสนอราคา" เพิ่มรายการค่าแรง เคาะตัวถัง พ่นสี และอะไหล่ ระบบคำนวณยอดก่อน VAT และ VAT 7% ให้อัตโนมัติ เมื่อลูกค้าหรือประกันอนุมัติแล้ว ให้กดปุ่ม "แปลงเป็นใบสั่งซ่อม" เพื่อเปิด Job Order ทันที',
        targetMenu: 'quotations',
        targetLabel: 'ไปหน้าประเมินราคา',
      },
    ],
  },
  {
    id: 'ch_workshop',
    number: 'บทที่ 3',
    title: 'คุมงานซ่อม 26 ขั้นตอน เคาะตัวถัง พ่นสี และเคลมประกันภัย',
    subtitle: 'วิธีอัปเดตสถานะบนกระดาน Kanban บันทึกงานช่างประจำจุด และติดตามสถานะเคลมประกัน 10 ขั้นตอน',
    audience: 'หัวหน้าช่าง / ช่างเคาะ / ช่างสี / เจ้าหน้าที่ประกัน',
    icon: Wrench,
    accentColor: 'text-[#F59E0B] bg-amber-50 dark:bg-amber-950/50',
    primaryMenu: 'workflow',
    primaryMenuLabel: 'ไปหน้าติดตามงานซ่อม',
    steps: [
      {
        stepNumber: 1,
        title: 'ติดตามภาพรวมใบสั่งซ่อมและช่องซ่อม',
        detail: 'เข้าเมนู "ใบสั่งซ่อม" เพื่อดูรายการรถทั้งหมดที่กำลังซ่อม ตรวจสอบวันนัดส่งมอบ หรือดูรายละเอียดต้นทุนและเวลาซ่อมของแต่ละคัน',
        targetMenu: 'job_orders',
        targetLabel: 'ไปหน้าใบสั่งซ่อม',
      },
      {
        stepNumber: 2,
        title: 'เลื่อนขั้นตอนงานซ่อม 26 ขั้นตอนบนกระดานติดตามงาน',
        detail: 'เข้าเมนู "ติดตามงานซ่อม" เลือกดูแบบกระดาน Kanban หรือไทม์ไลน์ เมื่อรถทำงานเสร็จแต่ละขั้นตอน (เช่น ถอดชิ้นส่วน → เคาะตัวถัง → โป๊ว → พ่นรองพื้น → พ่นสีจริง → อบสี → ประกอบ) ให้กดปุ่มเลื่อนขั้นไปยังสถานะถัดไป ระบบจะคำนวณ % ความคืบหน้าให้อัตโนมัติ',
        targetMenu: 'workflow',
        targetLabel: 'เปิดติดตามงานซ่อม',
      },
      {
        stepNumber: 3,
        title: 'บันทึกงานเคาะตัวถัง และงานผสมสี/พ่นสีเฉพาะทาง',
        detail: 'ช่างเคาะใช้เมนู "งานเคาะตัวถัง" เพื่อระบุชิ้นส่วนที่ดึง/เปลี่ยน ส่วนช่างสีใช้เมนู "งานทำสี" เพื่อบันทึกรหัสสี สูตรผสมสี ชนิดแล็กเกอร์ และเวลาอบสีในห้องอบ',
        targetMenu: 'paint_work',
        targetLabel: 'ไปหน้างานทำสี',
      },
      {
        stepNumber: 4,
        title: 'จัดการงานเคลมประกันภัย (10 สถานะ)',
        detail: 'เจ้าหน้าที่ประกันเข้าเมนู "เคลมประกันภัย" บันทึกเลขรับแจ้ง เลขเคลม ชื่อบริษัทประกัน และอัปเดตสถานะตั้งแต่ เปิดเคลม → ส่งประเมินราคา → อนุมัติซ่อม → ส่งเอกสารวางบิล → รอรับเงิน → ปิดเคลม',
        targetMenu: 'insurance',
        targetLabel: 'ไปหน้าเคลมประกันภัย',
      },
      {
        stepNumber: 5,
        title: 'มอบหมายและบันทึกชั่วโมงทำงานของช่าง',
        detail: 'หัวหน้าช่างเข้าเมนู "จัดการงานช่าง" เพื่อจ่ายงานให้ช่างแต่ละคน และให้ช่างกดเริ่ม/หยุดงานเพื่อเก็บสถิติชั่วโมงการทำงานจริง',
        targetMenu: 'technician_tasks',
        targetLabel: 'ไปหน้าจัดการงานช่าง',
      },
    ],
  },
  {
    id: 'ch_qc',
    number: 'บทที่ 4',
    title: 'ตรวจสอบ QC ส่งมอบรถ รับประกันงานซ่อม และพอร์ทัลลูกค้า',
    subtitle: 'ขั้นตอนตรวจมาตรฐาน 6 หมวดก่อนส่งมอบ ป้องกันงานซ่อมซ้ำ พร้อมให้ลูกค้าติดตามสถานะรถออนไลน์ได้เอง',
    audience: 'ฝ่าย QC / พนักงานรับ-ส่งรถ (SA)',
    icon: ShieldCheck,
    accentColor: 'text-[#22C55E] bg-emerald-50 dark:bg-emerald-950/50',
    primaryMenu: 'qc',
    primaryMenuLabel: 'ไปหน้าตรวจสอบ QC',
    steps: [
      {
        stepNumber: 1,
        title: 'ตรวจรับคุณภาพ QC ก่อนส่งมอบรถ',
        detail: 'เมื่อช่างประกอบและขัดเงาเสร็จ ให้ฝ่าย QC เข้าเมนู "ตรวจสอบ QC" เลือกใบสั่งซ่อม ตรวจเช็กความเรียบร้อย (ความเพี้ยนสี ผิวส้ม ช่องไฟตัวถัง ไฟเตือนหน้าปัด ความสะอาด) หากผ่านให้กด "ผ่าน QC (Pass)" หากต้องแก้ให้กด "ส่งแก้ไข (Rework)" เพื่อส่งกลับให้ช่างแก้ไขทันที',
        targetMenu: 'qc',
        targetLabel: 'ไปตรวจสอบ QC',
      },
      {
        stepNumber: 2,
        title: 'ส่งมอบรถและออกใบรับประกันงานซ่อม',
        detail: 'เข้าเมนู "ส่งมอบรถ" เลือกคันที่ผ่าน QC แล้ว บันทึกการส่งมอบกุญแจ ตรวจสอบยอดค้างชำระ และให้ลูกค้าเซ็นรับรถ จากนั้นเข้าเมนู "รับประกันงานซ่อม" เพื่อออกใบรับประกันงานสี/อะไหล่ (เช่น 6 เดือน หรือ 1 ปี)',
        targetMenu: 'deliveries',
        targetLabel: 'ไปหน้าส่งมอบรถ',
      },
      {
        stepNumber: 3,
        title: 'ส่งลิงก์ติดตามสถานะ (Customer Portal) ให้ลูกค้า',
        detail: 'คัดลอกรหัสติดตามงานซ่อมของใบงานส่งให้ลูกค้า ลูกค้าสามารถเปิดลิงก์หรือกรอกรหัสบนหน้าแรกก่อนล็อกอินเพื่อดูความคืบหน้า % และรูปภาพงานซ่อมได้ทันที (โดยระบบจะซ่อนเลขทะเบียนบางส่วนเพื่อความเป็นส่วนตัว)',
        tip: 'สามารถกดทดสอบดูหน้าต่างลูกค้าได้จากลิงก์ ?portal=รหัสติดตาม',
      },
    ],
  },
  {
    id: 'ch_billing',
    number: 'บทที่ 5',
    title: 'ออกบิลเงินสด ใบเสร็จ บิล VAT และใบแจ้งหนี้ (ณัฐเจริญยนต์)',
    subtitle: 'คู่มือจับมือทำสำหรับเมนูออกเอกสารฉบับมาตรฐาน พร้อมโลโก้ณัฐเจริญยนต์ เล่มที่/เลขที่ และวิธีพิมพ์ต้นฉบับ-สำเนา',
    audience: 'แอดมิน / พนักงานรับรถ / ฝ่ายบัญชี',
    icon: FileText,
    accentColor: 'text-[#2563EB] bg-blue-50 dark:bg-blue-950/50',
    primaryMenu: 'billing_docs',
    primaryMenuLabel: 'ไปหน้าออกบิล / ใบเสร็จ / VAT',
    steps: [
      {
        stepNumber: 1,
        title: 'เลือกประเภทเอกสารที่ต้องการออก',
        detail: 'เข้าเมนู "ออกบิล / ใบเสร็จ / VAT" แล้วกดเลือกแท็บด้านบน ได้แก่ บิลเงินสด, ใบเสร็จรับเงิน, บิล VAT / ใบกำกับภาษี, ใบเสร็จ / ใบกำกับภาษี, ใบแจ้งหนี้, ใบวางบิล หรือ ใบลดหนี้ ระบบจะปรับโหมดคำนวณ VAT เริ่มต้นให้ตรงกับประเภทเอกสารอัตโนมัติ',
        targetMenu: 'billing_docs',
        targetLabel: 'เปิดหน้าออกบิล',
      },
      {
        stepNumber: 2,
        title: 'ดึงข้อมูลลูกค้า/รถอัตโนมัติ (หรือกดปุ่มตัวอย่างตามรูป)',
        detail: 'ช่องสีเทาด้านบนซ้ายให้เลือก "ดึงจากใบสั่งซ่อม" หรือ "ดึงจากทะเบียนลูกค้า" ระบบจะเติมชื่อ นาม ที่อยู่ เลขประจำตัวผู้เสียภาษี ทะเบียนรถ และรายการซ่อมจากใบเสนอราคาให้ครบทันที หรือหากอยากดูตัวอย่างตามแบบฟอร์มบิลกระดาษ ให้กดปุ่ม "โหลดตัวอย่างบิลตามรูป (ณัฐเจริญยนต์)"',
      },
      {
        stepNumber: 3,
        title: 'ตรวจเลขที่ เล่มที่ วันที่ และแก้ไขรายการสินค้า/ค่าบริการ',
        detail: 'กรอก "เล่มที่" (เช่น 043) และ "เลขที่" (หรือกด "รันเลข" เพื่อสร้างเลขที่ถัดไปอัตโนมัติ) เลือก "สำนักงานใหญ่" หรือ "สาขา" จากนั้นเพิ่ม/ลบแถวรายการ กรอกจำนวน หน่วย และราคาต่อหน่วย ระบบจะแสดงตัวอย่างบิลจริง (Live Preview) ทางฝั่งขวาแบบทันที',
      },
      {
        stepNumber: 4,
        title: 'เลือกวิธีคิด VAT 7% และบันทึกเอกสาร',
        detail: 'เลือกการคำนวณ VAT: "ไม่คิด VAT" (สำหรับบิลเงินสด), "เพิ่ม VAT 7% (แยกนอก)", หรือ "รวม VAT 7% แล้ว (ถอด VAT ใน)" ระบบจะแปลงยอดสุทธิเป็นตัวอักษรภาษาไทย ("...บาทถ้วน") ให้อัตโนมัติ จากนั้นกด "บันทึกเอกสาร"',
      },
      {
        stepNumber: 5,
        title: 'สั่งพิมพ์ ต้นฉบับ / สำเนา / พิมพ์คู่ และค้นหาประวัติย้อนหลัง',
        detail: 'กดปุ่ม "พิมพ์บิล" (เฉพาะต้นฉบับ) หรือ "ต้นฉบับ + สำเนา" เพื่อเปิดหน้าพิมพ์ จากนั้นกด "สั่งพิมพ์ / บันทึก PDF" และหากต้องการแก้/ออกบิลซ้ำจากใบเดิม ให้สลับไปที่แท็บ "ประวัติเอกสาร" กด "คัดลอกแก้ไข" หรือ "ส่งออก Excel" ได้ทันที',
        tip: 'หากเปิดหน้าจอบนมือถือ/แท็บเล็ต สามารถกดสลับปุ่ม "ขยาย 100%" เพื่อซูมอ่านตัวอักษร หรือ "พอดีหน้าจอ" เพื่อดูเต็มใบได้โดยไม่โดนบีบ',
      },
    ],
  },
  {
    id: 'ch_accounting',
    number: 'บทที่ 6',
    title: 'บัญชีรับชำระเงิน ตรวจสลิป ค่าใช้จ่าย และวิเคราะห์กำไรต่อใบงาน',
    subtitle: 'จัดการบัญชีลูกหนี้-เจ้าหนี้ การรับเงินแบ่งจ่าย ตรวจยืนยันยอดสลิป และดู Margin กำไรสุทธิรายคัน',
    audience: 'ฝ่ายบัญชีและการเงิน / เจ้าของอู่',
    icon: Wallet,
    accentColor: 'text-[#8B5CF6] bg-violet-50 dark:bg-violet-950/50',
    primaryMenu: 'accounting',
    primaryMenuLabel: 'ไปหน้าบัญชีและการเงิน',
    steps: [
      {
        stepNumber: 1,
        title: 'ออกใบแจ้งหนี้/วางบิล และติดตามยอดค้างรับ',
        detail: 'เข้าเมนู "บัญชีและการเงิน" ดูสรุปยอดวางบิล ยอดรับชำระจริง และยอดค้างรับจากลูกค้าหรือบริษัทประกันภัยใน 4 การ์ดด้านบน',
        targetMenu: 'accounting',
        targetLabel: 'เปิดหน้าบัญชีและการเงิน',
      },
      {
        stepNumber: 2,
        title: 'บันทึกรับชำระเงิน (แบ่งจ่าย / เต็มจำนวน) และยืนยันสลิป',
        detail: 'กดปุ่ม "รับชำระเงิน" เลือกใบแจ้งหนี้ที่ค้างชำระ ระบุผู้ชำระ (ลูกค้า หรือ บริษัทประกัน) ช่องทาง (โอนเงิน / PromptPay QR / เงินสด / บัตรเครดิต) และจำนวนเงิน หากยังรอตรวจสอบสลิป ให้นำติ๊ก "ยืนยันทันที" ออก แล้วค่อยกด "ยืนยันยอดเงิน" เมื่อเงินเข้าบัญชีจริง',
      },
      {
        stepNumber: 3,
        title: 'บันทึกค่าใช้จ่าย / ใบสำคัญจ่าย และออกใบลดหนี้ (CN)',
        detail: 'กด "+ บันทึกค่าใช้จ่าย" เพื่อบันทึกค่าน้ำ ค่าไฟ ค่าแรงภายนอก หรือค่าวัสดุ ส่วนบิลที่อนุมัติแล้วหากต้องการยกเลิก ให้กดปุ่ม "ใบลดหนี้" ระบบจะออกเอกสาร Credit Note ปรับยอดทางบัญชีให้ถูกต้องตามมาตรฐาน',
      },
      {
        stepNumber: 4,
        title: 'ตรวจต้นทุนและกำไรขั้นต้น (Margin %) รายใบงาน',
        detail: 'กดแท็บ "ต้นทุนและกำไรต่อใบงาน" เพื่อดูเทียบรายได้ก่อน VAT กับต้นทุนอะไหล่ + ต้นทุนสี + ค่าแรงของรถแต่ละคันแบบชัดเจน',
      },
    ],
    warnings: [
      'เอกสารบัญชีที่บันทึกแล้วจะไม่ถูกลบทิ้งเพื่อความโปร่งใสในการตรวจสอบ หากออกผิดให้ใช้วิธีออกใบลดหนี้ (Credit Note)',
    ],
  },
  {
    id: 'ch_inventory',
    number: 'บทที่ 7',
    title: 'คลังอะไหล่ สแกน QR เบิกอะไหล่ จัดซื้อ และร้านค้าผู้จำหน่าย',
    subtitle: 'ควบคุมสต๊อกอะไหล่และสีพ่นรถยนต์ แจ้งเตือนของใกล้หมด และผูกต้นทุนเข้าใบสั่งซ่อมอัตโนมัติ',
    audience: 'ฝ่ายคลังอะไหล่ / ฝ่ายจัดซื้อ',
    icon: Package,
    accentColor: 'text-[#EC4899] bg-pink-50 dark:bg-pink-950/50',
    primaryMenu: 'inventory',
    primaryMenuLabel: 'ไปหน้าคลังอะไหล่',
    steps: [
      {
        stepNumber: 1,
        title: 'เพิ่มรายการอะไหล่และสร้าง QR Code ติดชั้นวาง',
        detail: 'เข้าเมนู "คลังอะไหล่" กด "+ เพิ่มอะไหล่" ระบุรหัส SKU ชื่ออะไหล่ ยี่ห้อ/รุ่น ราคาทุน ราคาขาย และจุดสั่งซื้อขั้นต่ำ (Min Stock) ระบบรองรับการพิมพ์ QR Code สำหรับสแกนเบิกอะไหล่รวดเร็ว',
        targetMenu: 'inventory',
        targetLabel: 'ไปคลังอะไหล่',
      },
      {
        stepNumber: 2,
        title: 'เบิกอะไหล่เข้าใบสั่งซ่อม (ตัดสต๊อก + ลงต้นทุนทันที)',
        detail: 'เมื่อช่างเบิกอะไหล่หรือสี ให้กดปุ่ม "เบิกอะไหล่" เลือกใบสั่งซ่อม (Job Order) และจำนวนที่เบิก ระบบจะตัดจำนวนคงเหลือในคลังและบวกต้นทุนเข้าใบงานซ่อมให้อัตโนมัติ',
      },
      {
        stepNumber: 3,
        title: 'สั่งซื้อเติมสต๊อก (PO) และรับสินค้าเข้าคลัง',
        detail: 'เมื่อเห็นรายการแจ้งเตือน "ใกล้หมด" ให้ไปที่เมนู "จัดซื้อ" เลือกผู้จำหน่ายจากเมนู "ผู้จำหน่าย" เปิดใบสั่งซื้อ (PO) และเมื่อของมาส่งให้กดรับของเข้าคลังเพื่อเพิ่มสต๊อก',
        targetMenu: 'purchasing',
        targetLabel: 'ไปหน้าจัดซื้อ',
      },
    ],
  },
  {
    id: 'ch_line',
    number: 'บทที่ 8',
    title: 'ส่งการ์ดแจ้งสถานะเข้า LINE กลุ่ม สวยๆ แยกสีตามขั้นตอน',
    subtitle: 'ตั้งค่า LINE Bot เข้ากลุ่มร้านหรือกลุ่มช่าง และส่งการ์ด Flex Message แยก 7 สี หรือกระดานสรุปงานประจำวัน',
    audience: 'แอดมิน / ผู้จัดการ / เจ้าของอู่',
    icon: MessageSquare,
    accentColor: 'text-[#06C755] bg-emerald-50 dark:bg-emerald-950/50',
    primaryMenu: 'messages',
    primaryMenuLabel: 'ไปหน้าส่ง LINE กลุ่ม',
    steps: [
      {
        stepNumber: 1,
        title: 'เตรียม Channel Access Token และ Group ID (ขึ้นต้นด้วย C)',
        detail: 'สร้าง Messaging API Channel ที่ LINE Developers Console เพื่อคัดลอก Channel Access Token จากนั้นเชิญบอทเข้ากลุ่ม LINE ของอู่ และบันทึก Group ID (รหัสยาวที่ขึ้นต้นด้วยตัว C) เก็บไว้ในรายการกลุ่มของเมนู "ข้อความและแจ้งเตือน"',
        targetMenu: 'messages',
        targetLabel: 'ไป LINE Flex Studio',
      },
      {
        stepNumber: 2,
        title: 'เลือกการ์ดสถานะรายคัน (แยก 7 สีอัตโนมัติ)',
        detail: 'ในแท็บ "LINE Flex Studio" เลือกรูปแบบ "การ์ดงานซ่อมแยกสีตามสถานะ" แล้วเลือกใบงานที่ต้องการ ระบบจะจัดสีหัวการ์ดให้อัตโนมัติ (เช่น รับรถ=น้ำเงิน, เคาะตัวถัง=ส้ม, พ่นสี=ม่วง, รออะไหล่=แดง, QC=ฟ้าคราม, พร้อมส่งมอบ=เขียว, ปิดงาน=เทาเข้ม)',
      },
      {
        stepNumber: 3,
        title: 'ส่งกระดานสรุปงานประจำวัน หรือ Carousel หลายคันพร้อมกัน',
        detail: 'สามารถเลือกโหมด "สรุปงานประจำวัน (Daily Board)" เพื่อส่งตารางรถทุกคันในอู่วันนี้ หรือ "Carousel เลื่อนดูหลายคัน" แล้วกด "ส่งเข้า LINE กลุ่มทันที" (หรือกดคัดลอก JSON ไปใช้ต่อใน LINE OA Manager)',
      },
    ],
  },
  {
    id: 'ch_reports',
    number: 'บทที่ 9',
    title: 'รายงาน 25 รูปแบบ เทคนิคการพิมพ์ และการใช้บนมือถือ/แท็บเล็ต',
    subtitle: 'วิธีเรียกดูและส่งออกรายงานวิเคราะห์ธุรกิจ รวมถึงทริกสำคัญสำหรับการใช้งานบนมือถือและสั่งพิมพ์ A4',
    audience: 'ผู้ใช้งานทุกตำแหน่ง',
    icon: BarChart3,
    accentColor: 'text-[#6366F1] bg-indigo-50 dark:bg-indigo-950/50',
    primaryMenu: 'reports',
    primaryMenuLabel: 'ไปหน้าศูนย์รายงาน (25 รายงาน)',
    steps: [
      {
        stepNumber: 1,
        title: 'ดูและส่งออกรายงานวิเคราะห์ธุรกิจ 25 รายงาน',
        detail: 'เข้าเมนู "รายงาน" เลือกหมวดหมู่ (รับรถและงานซ่อม, บัญชีและการเงิน, ประกันภัย, คลังอะไหล่, ประสิทธิภาพและคุณภาพ) กรองช่วงวันที่เริ่มต้น-สิ้นสุด แล้วกดปุ่ม Excel, CSV หรือ พิมพ์รายงาน',
        targetMenu: 'reports',
        targetLabel: 'เปิดศูนย์รายงาน',
      },
      {
        stepNumber: 2,
        title: 'การใช้งานเอกสารและบิลบนมือถือ / แท็บเล็ต ไม่ให้บีบ',
        detail: 'ทุกหน้าต่างเอกสาร (บิลเงินสด, ใบเสร็จ, บิล VAT, ใบเสนอราคา, ใบรับรถ) จะย่อสัดส่วนกระดาษให้พอดีจอโดยไม่บีบตาราง หากต้องการอ่านตัวเลขขนาดเล็ก ให้กดปุ่ม "ขยาย 100%" เพื่อซูมและเลื่อนดูซ้าย-ขวา แล้วกด "พอดีหน้าจอ" เพื่อกลับมามุมมองเต็มใบ',
      },
      {
        stepNumber: 3,
        title: 'ติดตั้งเป็นแอปบน iPhone / iPad (ไฟล์ .mobileconfig) และ Android / PC',
        detail: 'บน iPhone / iPad ให้กดปุ่ม "ติดตั้งบน iOS" ด้านบน (หรือในเมนูตั้งค่าระบบ) ระบบจะดาวน์โหลดไฟล์ AutoGaragePro.mobileconfig ให้กด "อนุญาต (Allow)" จากนั้นเข้า การตั้งค่า (Settings) > ดาวน์โหลดโปรไฟล์แล้ว > กดติดตั้ง เพื่อเพิ่มไอคอนแอปลงหน้าจอโฮมทันที ส่วนบน Android / Chrome กด "ติดตั้งแอป" ได้เลย',
      },
    ],
  },
];

const STORAGE_KEY = 'agp_user_guide_checklist_v1';

export const UserGuideModule: React.FC<{
  onNavigate?: (menu: MenuId) => void;
}> = ({ onNavigate }) => {
  const { userProfile, can } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeChapterId, setActiveChapterId] = useState<string>(GUIDE_CHAPTERS[0].id);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(checkedIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [checkedIds]);

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const resetChecklist = () => {
    setCheckedIds({});
  };

  const completedCount = ONBOARDING_CHECKLIST.filter((c) => checkedIds[c.id]).length;
  const progressPct = Math.round((completedCount / ONBOARDING_CHECKLIST.length) * 100);

  const filteredChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return GUIDE_CHAPTERS;
    return GUIDE_CHAPTERS.filter((ch) => {
      if (
        ch.title.toLowerCase().includes(q) ||
        ch.subtitle.toLowerCase().includes(q) ||
        ch.audience.toLowerCase().includes(q)
      ) {
        return true;
      }
      return ch.steps.some(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.detail.toLowerCase().includes(q) ||
          (s.tip && s.tip.toLowerCase().includes(q)),
      );
    });
  }, [searchQuery]);

  const activeChapter =
    filteredChapters.find((c) => c.id === activeChapterId) || filteredChapters[0] || GUIDE_CHAPTERS[0];

  const handleJump = (menu: MenuId) => {
    if (onNavigate) onNavigate(menu);
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="no-print rounded-2xl bg-gradient-to-r from-[#0F172A] via-[#1E3A8A] to-[#2563EB] text-white p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold">
              <BookOpen className="h-3.5 w-3.5" /> คู่มือการใช้งานฉบับสมบูรณ์ · แบบจับมือทำทีละขั้นตอน
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
              คู่มือการใช้งานระบบ AUTO GARAGE PRO
            </h2>
            <p className="text-xs sm:text-sm text-blue-100">
              อธิบายทุกขั้นตอนตั้งแต่รับรถเข้าซ่อม ประเมินราคา คุมงาน 26 ขั้นตอน เคลมประกัน QC ส่ง LINE กลุ่ม จนถึงออกบิลเงินสด / บิล VAT (ณัฐเจริญยนต์) พร้อมปุ่มลัดพาไปหน้าจริงทันที
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {userProfile && (
              <div className="rounded-xl bg-white/10 border border-white/20 px-3.5 py-2 text-xs">
                <div className="text-blue-200 text-[10px]">สิทธิ์บัญชีปัจจุบันของคุณ</div>
                <div className="font-semibold">{ROLE_LABELS[userProfile.role]}</div>
              </div>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white text-[#0F172A] px-3.5 py-2.5 text-xs font-semibold hover:bg-blue-50 transition-colors"
            >
              <Printer className="h-4 w-4 text-[#2563EB]" /> พิมพ์คู่มือ PDF
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <div className="mt-4 relative max-w-xl">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาขั้นตอนที่อยากทำ เช่น รับรถ, มาร์กจุดเสียหาย, บิลเงินสด, VAT, LINE, QC, สต๊อก..."
            className="w-full rounded-xl bg-white text-[#0F172A] pl-10 pr-4 py-2.5 text-xs sm:text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-300"
          />
        </div>
      </div>

      {/* Interactive Hand-Holding Onboarding Checklist */}
      <div className="no-print rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-white flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#22C55E]" /> เช็กลิสต์ซ้อมใช้งานจริง (แบบจับมือทำ 8 ขั้นตอน)
            </h3>
            <p className="text-xs text-slate-500">
              กดติ๊กถูกทีละข้อหลังทำเสร็จ หรือกดปุ่มลูกศรเพื่อข้ามไปหน้านั้นทันที (ระบบจำความคืบหน้าไว้ให้บนเครื่องนี้)
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <span className="text-xs font-bold text-[#2563EB] tabular-nums">
                สำเร็จ {completedCount}/{ONBOARDING_CHECKLIST.length} ({progressPct}%)
              </span>
              <div className="w-28 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-1">
                <div
                  className="h-full bg-[#22C55E] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
            {completedCount > 0 && (
              <button
                type="button"
                onClick={resetChecklist}
                title="ล้างรายการเช็กลิสต์"
                className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {ONBOARDING_CHECKLIST.map((item) => {
            const done = Boolean(checkedIds[item.id]);
            const canAccess = can(item.menu, 'view');
            return (
              <div
                key={item.id}
                className={`flex items-center justify-between gap-2 rounded-xl border p-3 transition-colors ${
                  done
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50'
                    : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleCheck(item.id)}
                  className="flex items-start gap-2.5 text-left flex-1 min-w-0"
                >
                  {done ? (
                    <CheckCircle2 className="h-4 w-4 text-[#22C55E] shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className={`text-xs font-semibold ${done ? 'line-through text-slate-500' : 'text-[#0F172A] dark:text-slate-100'}`}>
                      {item.title}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{item.hint}</div>
                  </div>
                </button>
                {canAccess && onNavigate && (
                  <button
                    type="button"
                    onClick={() => handleJump(item.menu)}
                    className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-[#2563EB] hover:border-[#2563EB]"
                  >
                    ทำเลย <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Manual Content: Left Chapter Selector + Right Step-by-Step Playbook */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Chapter List */}
        <div className="no-print lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
          <div className="px-2 py-1 text-xs font-bold text-slate-500">สารบัญคู่มือ ({filteredChapters.length} บท)</div>
          {filteredChapters.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500">
              ไม่พบหัวข้อที่ค้นหา ลองใช้คำค้นสั้นลง เช่น บิล, รถ, ประกัน, LINE
            </div>
          ) : (
            filteredChapters.map((ch) => {
              const Icon = ch.icon;
              const isActive = activeChapter.id === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setActiveChapterId(ch.id)}
                  className={`w-full flex items-start gap-3 rounded-xl p-3 text-left transition-colors ${
                    isActive
                      ? 'bg-[#2563EB] text-white shadow-sm'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-[#0F172A] dark:text-slate-200'
                  }`}
                >
                  <div
                    className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                      isActive ? 'bg-white/20 text-white' : ch.accentColor
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className={`text-[11px] font-bold ${isActive ? 'text-blue-100' : 'text-[#2563EB]'}`}>
                      {ch.number} · {ch.steps.length} ขั้นตอน
                    </div>
                    <div className="text-xs font-bold leading-snug">{ch.title}</div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Active Chapter Detail (Step-by-Step) */}
        <div className="lg:col-span-8 space-y-4">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="space-y-1 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-[#2563EB]">{activeChapter.number}</span>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <span className="text-slate-500">เหมาะสำหรับ: {activeChapter.audience}</span>
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-[#0F172A] dark:text-white">
                  {activeChapter.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  {activeChapter.subtitle}
                </p>
              </div>

              {onNavigate && can(activeChapter.primaryMenu, 'view') && (
                <button
                  type="button"
                  onClick={() => handleJump(activeChapter.primaryMenu)}
                  className="no-print inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 shrink-0"
                >
                  {activeChapter.primaryMenuLabel} <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Numbered Step-by-Step Cards */}
            <div className="space-y-4">
              {activeChapter.steps.map((step) => (
                <div
                  key={step.stepNumber}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#2563EB] text-white text-xs font-bold shrink-0">
                        {step.stepNumber}
                      </span>
                      <h4 className="text-sm font-bold text-[#0F172A] dark:text-white">
                        {step.title}
                      </h4>
                    </div>

                    {step.targetMenu && onNavigate && can(step.targetMenu, 'view') && (
                      <button
                        type="button"
                        onClick={() => handleJump(step.targetMenu!)}
                        className="no-print inline-flex items-center gap-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-[#2563EB] hover:bg-blue-50"
                      >
                        {step.targetLabel || 'ไปเมนูนี้'} <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  <p className="text-xs sm:text-[13px] leading-relaxed text-slate-700 dark:text-slate-300 pl-0 sm:pl-9">
                    {step.detail}
                  </p>

                  {step.tip && (
                    <div className="sm:ml-9 flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                      <Lightbulb className="h-4 w-4 text-[#F59E0B] shrink-0 mt-0.5" />
                      <span>
                        <strong>เคล็ดลับ:</strong> {step.tip}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {activeChapter.warnings && activeChapter.warnings.length > 0 && (
              <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/20 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[#EF4444]">
                  <AlertTriangle className="h-4 w-4" /> ข้อควรระวังสำคัญ
                </div>
                {activeChapter.warnings.map((w, idx) => (
                  <p key={idx} className="text-xs text-red-900 dark:text-red-200">
                    • {w}
                  </p>
                ))}
              </div>
            )}

            {/* Prev / Next Chapter Navigation */}
            <div className="no-print flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
              {(() => {
                const idx = GUIDE_CHAPTERS.findIndex((c) => c.id === activeChapter.id);
                const prev = idx > 0 ? GUIDE_CHAPTERS[idx - 1] : null;
                const next = idx < GUIDE_CHAPTERS.length - 1 ? GUIDE_CHAPTERS[idx + 1] : null;
                return (
                  <>
                    <div>
                      {prev && (
                        <button
                          type="button"
                          onClick={() => setActiveChapterId(prev.id)}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          ← {prev.number}: {prev.title.split(' ')[0]}
                        </button>
                      )}
                    </div>
                    <div>
                      {next && (
                        <button
                          type="button"
                          onClick={() => setActiveChapterId(next.id)}
                          className="rounded-lg bg-[#0F172A] dark:bg-slate-800 text-white px-3.5 py-2 font-semibold hover:bg-slate-800"
                        >
                          บทถัดไป ({next.number}) →
                        </button>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* Printable All-Chapters Summary (Visible when printing PDF) */}
          <div className="hidden print:block space-y-6 pt-6">
            <h2 className="text-lg font-bold border-b pb-2">สรุปคู่มือทุกบท (สำหรับพิมพ์เก็บที่อู่)</h2>
            {GUIDE_CHAPTERS.filter((c) => c.id !== activeChapter.id).map((ch) => (
              <div key={ch.id} className="space-y-2 border-b pb-4">
                <h3 className="text-base font-bold">
                  {ch.number}: {ch.title}
                </h3>
                {ch.steps.map((s) => (
                  <p key={s.stepNumber} className="text-xs">
                    <strong>
                      {s.stepNumber}. {s.title}:
                    </strong>{' '}
                    {s.detail}
                  </p>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
