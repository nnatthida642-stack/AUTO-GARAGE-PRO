import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { DEFAULT_BRANCH_ID, DEFAULT_ORG_ID } from '../lib/constants';
import { getWorkflowLabel, maskPlateForPortal, normalizeThaiSearch, todayBangkokISO } from '../lib/formatters';
import type { WorkflowStepKey } from '../types/garage';
import { stripUndefined } from './firestoreService';

const DEMO_SENTINEL_ID = 'demo_seed_v2';
const DEMO_CLEANUP_SENTINEL_ID = 'demo_cleanup_prod_v1';

const DEMO_PORTAL_TOKEN_IDS = [
  'demo_portal_token_01_autogarage_pro',
  'demo_portal_token_02_autogarage_pro',
  'demo_portal_token_03_autogarage_pro',
  'demo_portal_token_04_autogarage_pro',
  'demo_portal_token_05_autogarage_pro',
];

function addDaysISO(baseIso: string, days: number): string {
  const d = new Date(`${baseIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function isDemoDataSeeded(): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'system_settings', DEMO_SENTINEL_ID));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function isDemoCleanupDone(orgId: string = DEFAULT_ORG_ID): Promise<boolean> {
  try {
    const snap = await getDocs(
      query(collection(db, 'system_settings'), where('organizationId', '==', orgId), limit(50)),
    );
    const cleanupDoc = snap.docs.find((d) => d.id === DEMO_CLEANUP_SENTINEL_ID);
    return Boolean(cleanupDoc && cleanupDoc.data()?.status === 'cleared');
  } catch {
    return false;
  }
}

export async function clearDemoGarageData(params: {
  userId: string;
  orgId?: string;
  branchId?: string;
}): Promise<{ removedCount: number }> {
  const orgId = params.orgId || DEFAULT_ORG_ID;
  const branchId = !params.branchId || params.branchId === 'all' ? DEFAULT_BRANCH_ID : params.branchId;
  const uid = params.userId;

  const deletableCollections = [
    'employees',
    'insurance_companies',
    'customers',
    'vehicles',
    'appointments',
    'vehicle_checkins',
    'insurance_claims',
    'quotations',
    'job_orders',
    'job_tasks',
    'paint_formulas',
    'paint_usage',
    'suppliers',
    'products',
    'purchase_orders',
    'qc_inspections',
    'warranties',
    'expenses',
    'tools_equipment',
    'notifications',
    'customer_portal_tokens',
  ];

  const softDeleteCollections = ['vehicle_deliveries', 'invoices', 'payments'];

  let removedCount = 0;
  const existingPortalTokenIds = new Set<string>();

  // 1. Hard-delete demo_* records in collections allowing delete
  await Promise.all(
    deletableCollections.map(async (col) => {
      try {
        const snap = await getDocs(
          query(collection(db, col), where('organizationId', '==', orgId), limit(100)),
        );
        const demoDocs = snap.docs.filter((d) => d.id.startsWith('demo_'));
        if (demoDocs.length === 0) return;
        if (col === 'customer_portal_tokens') {
          demoDocs.forEach((d) => existingPortalTokenIds.add(d.id));
        }
        const batch = writeBatch(db);
        demoDocs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
        removedCount += demoDocs.length;
      } catch (err) {
        console.warn(`Failed clearing demo docs in ${col}:`, err);
      }
    }),
  );

  // 2. Soft-delete demo_* records in audit-locked financial/delivery collections
  await Promise.all(
    softDeleteCollections.map(async (col) => {
      try {
        const snap = await getDocs(
          query(collection(db, col), where('organizationId', '==', orgId), limit(100)),
        );
        const demoDocs = snap.docs.filter(
          (d) => d.id.startsWith('demo_') && d.data().isDeleted !== true,
        );
        if (demoDocs.length === 0) return;
        const batch = writeBatch(db);
        demoDocs.forEach((d) => {
          batch.update(d.ref, {
            isDeleted: true,
            status: col === 'vehicle_deliveries' ? 'cancelled' : 'voided',
            ...(col === 'invoices' ? { paymentStatus: 'voided', balanceDueSatang: 0 } : {}),
            ...(col === 'payments' ? { verifiedByStaff: false } : {}),
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        });
        await batch.commit();
        removedCount += demoDocs.length;
      } catch (err) {
        console.warn(`Failed soft-clearing demo docs in ${col}:`, err);
      }
    }),
  );

  // 3. Delete demo portal_public_views matching existing demo tokens
  const portalTokensToDelete = Array.from(
    existingPortalTokenIds.size > 0 ? existingPortalTokenIds : new Set(DEMO_PORTAL_TOKEN_IDS),
  );
  if (existingPortalTokenIds.size > 0) {
    await Promise.all(
      portalTokensToDelete.map(async (tokenId) => {
        try {
          await deleteDoc(doc(db, 'portal_public_views', tokenId));
          removedCount += 1;
        } catch {
          // Ignore if already removed or inaccessible
        }
      }),
    );
  }

  // 4. Mark demo cleanup sentinel so demo data will never auto-seed again
  const settingsSnap = await getDocs(
    query(collection(db, 'system_settings'), where('organizationId', '==', orgId), limit(50)),
  ).catch(() => null);
  const cleanupRef = doc(db, 'system_settings', DEMO_CLEANUP_SENTINEL_ID);
  const existingSentinel = settingsSnap?.docs.find((d) => d.id === DEMO_CLEANUP_SENTINEL_ID);
  if (existingSentinel) {
    await updateDoc(cleanupRef, {
      status: 'cleared',
      removedCount,
      clearedAt: todayBangkokISO(),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  } else {
    await setDoc(cleanupRef, {
      id: DEMO_CLEANUP_SENTINEL_ID,
      organizationId: orgId,
      branchId,
      clearedAt: todayBangkokISO(),
      removedCount,
      status: 'cleared',
      isDeleted: false,
      createdAt: serverTimestamp(),
      createdBy: uid,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  }

  return { removedCount };
}

export async function seedDemoGarageData(params: {
  userId: string;
  orgId?: string;
  branchId?: string;
  forceCheck?: boolean;
}): Promise<{ createdCount: number; alreadySeeded: boolean }> {
  const orgId = params.orgId || DEFAULT_ORG_ID;
  const branchId = !params.branchId || params.branchId === 'all' ? DEFAULT_BRANCH_ID : params.branchId;
  const uid = params.userId;
  const today = todayBangkokISO();
  const ym = today.slice(0, 7).replace('-', '');

  const sentinelSnap = await getDoc(doc(db, 'system_settings', DEMO_SENTINEL_ID)).catch(() => null);
  const sentinelExists = Boolean(sentinelSnap?.exists());
  if (sentinelExists && !params.forceCheck) {
    return { createdCount: 0, alreadySeeded: true };
  }

  const targetCollections = [
    'employees',
    'insurance_companies',
    'customers',
    'vehicles',
    'appointments',
    'vehicle_checkins',
    'insurance_claims',
    'quotations',
    'job_orders',
    'job_tasks',
    'paint_formulas',
    'paint_usage',
    'suppliers',
    'products',
    'purchase_orders',
    'qc_inspections',
    'vehicle_deliveries',
    'warranties',
    'invoices',
    'payments',
    'expenses',
    'tools_equipment',
    'notifications',
    'customer_portal_tokens',
  ];

  // Fetch existing document IDs once per collection to avoid overwriting existing rows or violating update rules
  const existingByCol = new Map<string, Set<string>>();
  await Promise.all(
    targetCollections.map(async (col) => {
      try {
        const snap = await getDocs(
          query(collection(db, col), where('organizationId', '==', orgId), limit(60)),
        );
        existingByCol.set(col, new Set(snap.docs.map((d) => d.id)));
      } catch {
        existingByCol.set(col, new Set());
      }
    }),
  );

  const env = (status = 'active') => ({
    organizationId: orgId,
    branchId,
    status,
    isDeleted: false,
    createdAt: serverTimestamp(),
    createdBy: uid,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  });

  const batch = writeBatch(db);
  let count = 0;

  const queueDoc = (col: string, id: string, data: Record<string, unknown>, status = 'active') => {
    const existingSet = existingByCol.get(col);
    if (existingSet?.has(id)) return;
    batch.set(doc(db, col, id), stripUndefined({ id, ...env(status), ...data }));
    count += 1;
  };

  // 1. Employees (5 items)
  queueDoc('employees', 'demo_emp_01', {
    employeeCode: 'EMP-001',
    fullName: 'ช่างสมชาย ใจดี',
    department: 'ตัวถังและโครงสร้าง',
    position: 'หัวหน้าช่างเคาะตัวถัง',
    specialty: 'ดัดแชสซี / เคาะตัวถัง',
    role: 'body_tech',
    phone: '081-234-5601',
    hourlyRateSatang: 35000,
    commissionPercent: 5,
    workStatus: 'busy',
    searchNormalized: normalizeThaiSearch('EMP-001 ช่างสมชาย ใจดี ตัวถัง'),
  });
  queueDoc('employees', 'demo_emp_02', {
    employeeCode: 'EMP-002',
    fullName: 'ช่างเอกพจน์ สีสวย',
    department: 'ห้องพ่นและผสมสี',
    position: 'ช่างพ่นสีอาวุโส',
    specialty: 'พ่นสีมุก 3 ชั้น / ผสมสีคอมพิวเตอร์',
    role: 'painter',
    phone: '081-234-5602',
    hourlyRateSatang: 36000,
    commissionPercent: 5,
    workStatus: 'busy',
    searchNormalized: normalizeThaiSearch('EMP-002 ช่างเอกพจน์ สีสวย พ่นสี'),
  });
  queueDoc('employees', 'demo_emp_03', {
    employeeCode: 'EMP-003',
    fullName: 'ช่างวิชัย กลการ',
    department: 'เครื่องยนต์และช่วงล่าง',
    position: 'ช่างเครื่องยนต์และ EV',
    specialty: 'วิเคราะห์ OBD-II / ช่วงล่าง / ไฮบริด',
    role: 'mechanic',
    phone: '081-234-5603',
    hourlyRateSatang: 34000,
    commissionPercent: 4,
    workStatus: 'available',
    searchNormalized: normalizeThaiSearch('EMP-003 ช่างวิชัย กลการ เครื่องยนต์'),
  });
  queueDoc('employees', 'demo_emp_04', {
    employeeCode: 'EMP-004',
    fullName: 'นภาวรรณ รับรถไว',
    department: 'บริการลูกค้าและประกัน',
    position: 'พนักงานรับรถ (SA)',
    specialty: 'ประเมินราคา / ประสานงานเคลมประกัน',
    role: 'service_advisor',
    phone: '081-234-5604',
    hourlyRateSatang: 28000,
    commissionPercent: 2,
    workStatus: 'available',
    searchNormalized: normalizeThaiSearch('EMP-004 นภาวรรณ รับรถไว SA'),
  });
  queueDoc('employees', 'demo_emp_05', {
    employeeCode: 'EMP-005',
    fullName: 'ธนากร ตรวจเป๊ะ',
    department: 'ควบคุมคุณภาพ',
    position: 'หัวหน้า QC',
    specialty: 'ตรวจสอบเฉดสีและมาตรฐานส่งมอบ',
    role: 'qc_inspector',
    phone: '081-234-5605',
    hourlyRateSatang: 32000,
    commissionPercent: 2,
    workStatus: 'available',
    searchNormalized: normalizeThaiSearch('EMP-005 ธนากร ตรวจเป๊ะ QC'),
  });

  // 2. Insurance Companies (4 items)
  queueDoc('insurance_companies', 'demo_ins_01', {
    code: 'INS-VIR',
    name: 'บมจ. วิริยะประกันภัย',
    contactName: 'คุณกิตติพงษ์ (ผู้ตรวจ)',
    phone: '1557',
    creditDays: 30,
  });
  queueDoc('insurance_companies', 'demo_ins_02', {
    code: 'INS-BKI',
    name: 'บมจ. กรุงเทพประกันภัย',
    contactName: 'คุณศิริพร (ฝ่ายสินไหม)',
    phone: '1620',
    creditDays: 30,
  });
  queueDoc('insurance_companies', 'demo_ins_03', {
    code: 'INS-MTI',
    name: 'บมจ. เมืองไทยประกันภัย',
    contactName: 'คุณวรพล (ประเมินราคา)',
    phone: '1484',
    creditDays: 45,
  });
  queueDoc('insurance_companies', 'demo_ins_04', {
    code: 'INS-DHIP',
    name: 'บมจ. ทิพยประกันภัย',
    contactName: 'คุณอรุณี (ฝ่ายสินไหม)',
    phone: '1736',
    creditDays: 30,
  });

  // 3. Customers (5 items)
  queueDoc('customers', 'demo_cust_01', {
    customerCode: 'CUS-0001',
    customerType: 'individual',
    fullName: 'คุณธนัท วงศ์สุวรรณ',
    phone: '089-456-1122',
    email: 'thanat.demo@example.com',
    address: '99/12 ถ.รามอินทรา เขตบางเขน กรุงเทพฯ',
    totalSpentSatang: 1850000,
    outstandingBalanceSatang: 0,
    notificationConsent: true,
    searchNormalized: normalizeThaiSearch('CUS-0001 ธนัท วงศ์สุวรรณ 0894561122'),
  });
  queueDoc('customers', 'demo_cust_02', {
    customerCode: 'CUS-0002',
    customerType: 'individual',
    fullName: 'คุณปวีณา จันทร์เพ็ญ',
    phone: '086-778-3344',
    email: 'paweena.demo@example.com',
    address: '45 ซ.สุขุมวิท 55 เขตวัฒนา กรุงเทพฯ',
    totalSpentSatang: 0,
    outstandingBalanceSatang: 2450000,
    notificationConsent: true,
    searchNormalized: normalizeThaiSearch('CUS-0002 ปวีณา จันทร์เพ็ญ 0867783344'),
  });
  queueDoc('customers', 'demo_cust_03', {
    customerCode: 'CUS-0003',
    customerType: 'corporate',
    fullName: 'คุณเกรียงไกร (บจก. สยามโลจิสติกส์)',
    companyName: 'บริษัท สยามโลจิสติกส์ จำกัด',
    phone: '02-998-7700',
    taxId: '0105560012345',
    taxBranch: '00000',
    address: '128 นิคมอุตสาหกรรมลาดกระบัง กรุงเทพฯ',
    totalSpentSatang: 3200000,
    outstandingBalanceSatang: 1200000,
    notificationConsent: true,
    searchNormalized: normalizeThaiSearch('CUS-0003 เกรียงไกร สยามโลจิสติกส์ 029987700'),
  });
  queueDoc('customers', 'demo_cust_04', {
    customerCode: 'CUS-0004',
    customerType: 'individual',
    fullName: 'คุณณัฐวุฒิ ศิริชัย',
    phone: '092-334-8899',
    address: '18 ถ.ราชพฤกษ์ นนทบุรี',
    totalSpentSatang: 950000,
    outstandingBalanceSatang: 0,
    notificationConsent: true,
    searchNormalized: normalizeThaiSearch('CUS-0004 ณัฐวุฒิ ศิริชัย 0923348899'),
  });
  queueDoc('customers', 'demo_cust_05', {
    customerCode: 'CUS-0005',
    customerType: 'individual',
    fullName: 'คุณศุภิสรา เมธาวัฒน์',
    phone: '084-112-9090',
    address: '77/5 ถ.เลียบด่วนเอกมัย-รามอินทรา กรุงเทพฯ',
    totalSpentSatang: 4200000,
    outstandingBalanceSatang: 0,
    notificationConsent: true,
    searchNormalized: normalizeThaiSearch('CUS-0005 ศุภิสรา เมธาวัฒน์ 0841129090'),
  });

  // 4. Vehicles (5 items)
  queueDoc('vehicles', 'demo_veh_01', {
    vehicleCode: 'VEH-0001',
    customerId: 'demo_cust_01',
    customerName: 'คุณธนัท วงศ์สุวรรณ',
    plateNumber: '7กข 4521',
    province: 'กรุงเทพมหานคร',
    brand: 'Toyota',
    model: 'Camry 2.5 HV',
    year: 2023,
    colorName: 'ขาวมุก Platinum White Pearl',
    paintCode: '089',
    vin: 'MR0BF3FK001234567',
    vehicleCategory: 'sedan',
    fuelType: 'hybrid',
    mileage: 38420,
    insuranceCompanyId: 'demo_ins_01',
    insuranceCompanyName: 'บมจ. วิริยะประกันภัย',
    policyNumber: 'VIR-67-990123',
    searchNormalized: normalizeThaiSearch('VEH-0001 7กข4521 Toyota Camry ขาวมุก ธนัท'),
  });
  queueDoc('vehicles', 'demo_veh_02', {
    vehicleCode: 'VEH-0002',
    customerId: 'demo_cust_02',
    customerName: 'คุณปวีณา จันทร์เพ็ญ',
    plateNumber: '8กง 1189',
    province: 'กรุงเทพมหานคร',
    brand: 'Mazda',
    model: 'CX-5 SP',
    year: 2022,
    colorName: 'แดง Soul Red Crystal',
    paintCode: '46V',
    vin: 'MM8KF4W700987654',
    vehicleCategory: 'suv',
    fuelType: 'gasoline',
    mileage: 45100,
    insuranceCompanyId: 'demo_ins_02',
    insuranceCompanyName: 'บมจ. กรุงเทพประกันภัย',
    policyNumber: 'BKI-67-445210',
    searchNormalized: normalizeThaiSearch('VEH-0002 8กง1189 Mazda CX-5 แดง ปวีณา'),
  });
  queueDoc('vehicles', 'demo_veh_03', {
    vehicleCode: 'VEH-0003',
    customerId: 'demo_cust_03',
    customerName: 'คุณเกรียงไกร (บจก. สยามโลจิสติกส์)',
    plateNumber: '3ฒณ 7804',
    province: 'กรุงเทพมหานคร',
    brand: 'Isuzu',
    model: 'D-Max Hi-Lander 1.9',
    year: 2023,
    colorName: 'ขาว Splash White',
    paintCode: '527',
    vehicleCategory: 'pickup',
    fuelType: 'diesel',
    mileage: 61200,
    insuranceCompanyId: 'demo_ins_01',
    insuranceCompanyName: 'บมจ. วิริยะประกันภัย',
    policyNumber: 'VIR-67-330219',
    searchNormalized: normalizeThaiSearch('VEH-0003 3ฒณ7804 Isuzu D-Max สยามโลจิสติกส์'),
  });
  queueDoc('vehicles', 'demo_veh_04', {
    vehicleCode: 'VEH-0004',
    customerId: 'demo_cust_04',
    customerName: 'คุณณัฐวุฒิ ศิริชัย',
    plateNumber: '9กต 6620',
    province: 'นนทบุรี',
    brand: 'Honda',
    model: 'Civic e:HEV RS',
    year: 2024,
    colorName: 'ดำ Crystal Black Pearl',
    paintCode: 'NH-731P',
    vehicleCategory: 'sedan',
    fuelType: 'hybrid',
    mileage: 19800,
    insuranceCompanyId: 'demo_ins_03',
    insuranceCompanyName: 'บมจ. เมืองไทยประกันภัย',
    policyNumber: 'MTI-67-778901',
    searchNormalized: normalizeThaiSearch('VEH-0004 9กต6620 Honda Civic ดำ ณัฐวุฒิ'),
  });
  queueDoc('vehicles', 'demo_veh_05', {
    vehicleCode: 'VEH-0005',
    customerId: 'demo_cust_05',
    customerName: 'คุณศุภิสรา เมธาวัฒน์',
    plateNumber: '1ขพ 5509',
    province: 'กรุงเทพมหานคร',
    brand: 'Mercedes-Benz',
    model: 'C220d AMG Line',
    year: 2023,
    colorName: 'เทา Graphite Grey',
    paintCode: '831',
    vehicleCategory: 'sedan',
    fuelType: 'diesel',
    mileage: 27400,
    insuranceCompanyId: 'demo_ins_02',
    insuranceCompanyName: 'บมจ. กรุงเทพประกันภัย',
    policyNumber: 'BKI-67-889100',
    searchNormalized: normalizeThaiSearch('VEH-0005 1ขพ5509 Mercedes C220d ศุภิสรา'),
  });

  // 5. Appointments (4 items)
  queueDoc('appointments', 'demo_apt_01', {
    appointmentCode: `APT-${ym}-0001`,
    customerId: 'demo_cust_01',
    customerName: 'คุณธนัท วงศ์สุวรรณ',
    vehicleId: 'demo_veh_01',
    plateNumber: '7กข 4521',
    appointmentType: 'checkin_repair',
    scheduledDate: today,
    startTime: '09:30',
    durationMinutes: 60,
    bayId: 'bay_02',
    bayName: 'ช่องเคาะตัวถัง 1',
    assigneeId: 'demo_emp_04',
    assigneeName: 'นภาวรรณ รับรถไว',
    description: 'รับรถเข้าตรวจประเมินงานซ่อมตัวถังและพ่นสีกันชนหน้าขวา',
  }, 'confirmed');
  queueDoc('appointments', 'demo_apt_02', {
    appointmentCode: `APT-${ym}-0002`,
    customerId: 'demo_cust_02',
    customerName: 'คุณปวีณา จันทร์เพ็ญ',
    vehicleId: 'demo_veh_02',
    plateNumber: '8กง 1189',
    appointmentType: 'insurance_claim',
    scheduledDate: today,
    startTime: '11:00',
    durationMinutes: 45,
    bayId: 'bay_01',
    bayName: 'จุดรับรถ & ถ่ายรูปเคลม',
    assigneeId: 'demo_emp_04',
    assigneeName: 'นภาวรรณ รับรถไว',
    description: 'นัดเจ้าหน้าที่กรุงเทพประกันภัยตรวจสภาพท้ายรถ',
  }, 'confirmed');
  queueDoc('appointments', 'demo_apt_03', {
    appointmentCode: `APT-${ym}-0003`,
    customerId: 'demo_cust_03',
    customerName: 'คุณเกรียงไกร (บจก. สยามโลจิสติกส์)',
    vehicleId: 'demo_veh_03',
    plateNumber: '3ฒณ 7804',
    appointmentType: 'painting',
    scheduledDate: addDaysISO(today, 1),
    startTime: '10:00',
    durationMinutes: 120,
    bayId: 'booth_01',
    bayName: 'ห้องพ่น-อบสีมาตรฐาน 1',
    assigneeId: 'demo_emp_02',
    assigneeName: 'ช่างเอกพจน์ สีสวย',
    description: 'คิวเข้าห้องอบสีประตูซ้ายและกระบะข้าง',
  }, 'scheduled');
  queueDoc('appointments', 'demo_apt_04', {
    appointmentCode: `APT-${ym}-0004`,
    customerId: 'demo_cust_04',
    customerName: 'คุณณัฐวุฒิ ศิริชัย',
    vehicleId: 'demo_veh_04',
    plateNumber: '9กต 6620',
    appointmentType: 'delivery',
    scheduledDate: addDaysISO(today, 1),
    startTime: '14:30',
    durationMinutes: 45,
    bayId: 'bay_01',
    bayName: 'จุดส่งมอบรถลูกค้า',
    assigneeId: 'demo_emp_04',
    assigneeName: 'นภาวรรณ รับรถไว',
    description: 'นัดลูกค้าตรวจรับงานและส่งมอบรถพร้อมใบรับประกัน',
  }, 'confirmed');

  // 6. Vehicle Checkins (4 items)
  queueDoc('vehicle_checkins', 'demo_chk_01', {
    checkinNumber: `CHK-${ym}-0001`,
    checkinAt: new Date().toISOString(),
    customerId: 'demo_cust_01',
    customerName: 'คุณธนัท วงศ์สุวรรณ',
    vehicleId: 'demo_veh_01',
    plateNumber: '7กข 4521',
    vehicleSummary: 'Toyota Camry 2.5 HV',
    mileage: 38420,
    fuelLevel: '3/4',
    symptoms: 'เฉี่ยวชนกันชนหน้าขวาและบังโคลนขวา',
    damageSummary: 'กันชนหน้าขวาบุบ + บังโคลนขวาถลอกลึกถึงเนื้อเหล็ก',
    repairCategory: 'body_paint',
    paymentType: 'insurance',
    advisorId: 'demo_emp_04',
    advisorName: 'นภาวรรณ รับรถไว',
    expectedFinishDate: addDaysISO(today, 4),
    urgency: 'high',
    parkingBay: 'ช่องเคาะตัวถัง 1',
    checklist: [
      { key: 'front_bumper', label: 'กันชนหน้า', condition: 'damaged', note: 'บุบมุมขวา' },
      { key: 'fenders', label: 'บังโคลน', condition: 'damaged', note: 'ถลอกขวา' },
      { key: 'car_keys', label: 'กุญแจรถ', condition: 'normal' },
    ],
  }, 'checked_in');
  queueDoc('vehicle_checkins', 'demo_chk_02', {
    checkinNumber: `CHK-${ym}-0002`,
    checkinAt: new Date().toISOString(),
    customerId: 'demo_cust_02',
    customerName: 'คุณปวีณา จันทร์เพ็ญ',
    vehicleId: 'demo_veh_02',
    plateNumber: '8กง 1189',
    vehicleSummary: 'Mazda CX-5 SP',
    mileage: 45100,
    fuelLevel: '1/2',
    symptoms: 'ถูกชนท้าย ฝาท้ายและกันชนหลังยุบ',
    damageSummary: 'ฝาท้ายบุบช่วงล่าง + กันชนหลังแตก',
    repairCategory: 'body_paint',
    paymentType: 'insurance',
    advisorId: 'demo_emp_04',
    advisorName: 'นภาวรรณ รับรถไว',
    expectedFinishDate: addDaysISO(today, 6),
    urgency: 'high',
    parkingBay: 'ลานจอดรอประกันอนุมัติ',
    checklist: [
      { key: 'rear_bumper', label: 'กันชนหลัง', condition: 'damaged', note: 'แตกช่วงกลาง' },
      { key: 'trunk', label: 'ฝากระโปรงท้าย', condition: 'damaged', note: 'บุบลึก' },
      { key: 'car_keys', label: 'กุญแจรถ', condition: 'normal' },
    ],
  }, 'checked_in');
  queueDoc('vehicle_checkins', 'demo_chk_03', {
    checkinNumber: `CHK-${ym}-0003`,
    checkinAt: new Date().toISOString(),
    customerId: 'demo_cust_03',
    customerName: 'คุณเกรียงไกร (บจก. สยามโลจิสติกส์)',
    vehicleId: 'demo_veh_03',
    plateNumber: '3ฒณ 7804',
    vehicleSummary: 'Isuzu D-Max Hi-Lander 1.9',
    mileage: 61200,
    fuelLevel: '1/2',
    symptoms: 'เบียดเสา ประตูซ้ายและกระบะข้างเป็นรอยครูดยาว',
    damageSummary: 'ประตูหน้าซ้ายครูด + กระบะข้างบุบ',
    repairCategory: 'body_paint',
    paymentType: 'cash',
    advisorId: 'demo_emp_04',
    advisorName: 'นภาวรรณ รับรถไว',
    expectedFinishDate: addDaysISO(today, 2),
    urgency: 'normal',
    parkingBay: 'ห้องพ่น-อบสีมาตรฐาน 1',
    checklist: [
      { key: 'doors_4', label: 'ประตูทั้ง 4 บาน', condition: 'damaged', note: 'ประตูซ้ายครูด' },
      { key: 'car_keys', label: 'กุญแจรถ', condition: 'normal' },
    ],
  }, 'checked_in');
  queueDoc('vehicle_checkins', 'demo_chk_04', {
    checkinNumber: `CHK-${ym}-0004`,
    checkinAt: new Date().toISOString(),
    customerId: 'demo_cust_04',
    customerName: 'คุณณัฐวุฒิ ศิริชัย',
    vehicleId: 'demo_veh_04',
    plateNumber: '9กต 6620',
    vehicleSummary: 'Honda Civic e:HEV RS',
    mileage: 19800,
    fuelLevel: '3/4',
    symptoms: 'เช็คระยะ 20,000 กม. และเก็บสีสเกิร์ตหน้า',
    damageSummary: 'สเกิร์ตหน้าขูดฟุตบาทเล็กน้อย',
    repairCategory: 'maintenance',
    paymentType: 'cash',
    advisorId: 'demo_emp_04',
    advisorName: 'นภาวรรณ รับรถไว',
    expectedFinishDate: today,
    urgency: 'normal',
    parkingBay: 'ช่องซ่อม 1 (เครื่องยนต์/ช่วงล่าง)',
    checklist: [
      { key: 'front_bumper', label: 'กันชนหน้า', condition: 'damaged', note: 'รอยขูดสเกิร์ต' },
      { key: 'car_keys', label: 'กุญแจรถ', condition: 'normal' },
    ],
  }, 'checked_in');

  // 7. Insurance Claims (4 items)
  queueDoc('insurance_claims', 'demo_clm_01', {
    claimNumber: `CLM-${ym}-0001`,
    policyNumber: 'VIR-67-990123',
    insuranceCompanyId: 'demo_ins_01',
    insuranceCompanyName: 'บมจ. วิริยะประกันภัย',
    insuranceType: 'class_1',
    incidentDate: addDaysISO(today, -3),
    reportedDate: addDaysISO(today, -2),
    surveyorName: 'คุณกิตติพงษ์',
    officerName: 'นภาวรรณ รับรถไว',
    accidentDetails: 'เฉี่ยวชนขอบทาง กันชนหน้าขวาและแก้มขวาเสียหาย',
    coverageLimitSatang: 80000000,
    deductibleSatang: 0,
    estimatedSatang: 2850000,
    approvedSatang: 2680000,
    customerExcessSatang: 0,
    billedSatang: 0,
    receivableSatang: 2680000,
    paidSatang: 0,
    customerId: 'demo_cust_01',
    customerName: 'คุณธนัท วงศ์สุวรรณ',
    vehicleId: 'demo_veh_01',
    plateNumber: '7กข 4521',
    jobId: 'demo_job_03',
    stage: 'repairing',
  });
  queueDoc('insurance_claims', 'demo_clm_02', {
    claimNumber: `CLM-${ym}-0002`,
    policyNumber: 'BKI-67-445210',
    insuranceCompanyId: 'demo_ins_02',
    insuranceCompanyName: 'บมจ. กรุงเทพประกันภัย',
    insuranceType: 'class_1',
    incidentDate: addDaysISO(today, -1),
    reportedDate: today,
    surveyorName: 'คุณศิริพร',
    officerName: 'นภาวรรณ รับรถไว',
    accidentDetails: 'ถูกชนท้าย ประตูฝาท้ายและกันชนหลังเสียหาย',
    coverageLimitSatang: 95000000,
    deductibleSatang: 0,
    estimatedSatang: 3450000,
    approvedSatang: 0,
    customerExcessSatang: 0,
    billedSatang: 0,
    receivableSatang: 0,
    paidSatang: 0,
    customerId: 'demo_cust_02',
    customerName: 'คุณปวีณา จันทร์เพ็ญ',
    vehicleId: 'demo_veh_02',
    plateNumber: '8กง 1189',
    jobId: 'demo_job_02',
    stage: 'pending_approval',
  });
  queueDoc('insurance_claims', 'demo_clm_03', {
    claimNumber: `CLM-${ym}-0003`,
    policyNumber: 'BKI-67-889100',
    insuranceCompanyId: 'demo_ins_02',
    insuranceCompanyName: 'บมจ. กรุงเทพประกันภัย',
    insuranceType: 'class_1',
    incidentDate: addDaysISO(today, -10),
    reportedDate: addDaysISO(today, -9),
    surveyorName: 'คุณศิริพร',
    officerName: 'นภาวรรณ รับรถไว',
    accidentDetails: 'ซ่อมเปลี่ยนกันชนหลังและทำสีแก้มขวา Mercedes C220d',
    coverageLimitSatang: 150000000,
    deductibleSatang: 0,
    estimatedSatang: 4200000,
    approvedSatang: 4200000,
    customerExcessSatang: 0,
    billedSatang: 4200000,
    receivableSatang: 0,
    paidSatang: 4200000,
    paidDate: today,
    customerId: 'demo_cust_05',
    customerName: 'คุณศุภิสรา เมธาวัฒน์',
    vehicleId: 'demo_veh_05',
    plateNumber: '1ขพ 5509',
    jobId: 'demo_job_05',
    stage: 'paid',
  });
  queueDoc('insurance_claims', 'demo_clm_04', {
    claimNumber: `CLM-${ym}-0004`,
    policyNumber: 'VIR-67-330219',
    insuranceCompanyId: 'demo_ins_01',
    insuranceCompanyName: 'บมจ. วิริยะประกันภัย',
    insuranceType: 'class_1',
    incidentDate: addDaysISO(today, -5),
    reportedDate: addDaysISO(today, -4),
    surveyorName: 'คุณกิตติพงษ์',
    officerName: 'นภาวรรณ รับรถไว',
    accidentDetails: 'เคลมสีประตูซ้ายและกระบะข้าง Isuzu D-Max',
    coverageLimitSatang: 70000000,
    deductibleSatang: 0,
    estimatedSatang: 1950000,
    approvedSatang: 1850000,
    customerExcessSatang: 0,
    billedSatang: 1850000,
    receivableSatang: 1200000,
    paidSatang: 650000,
    customerId: 'demo_cust_03',
    customerName: 'คุณเกรียงไกร (บจก. สยามโลจิสติกส์)',
    vehicleId: 'demo_veh_03',
    plateNumber: '3ฒณ 7804',
    jobId: 'demo_job_04',
    stage: 'billed',
  });

  // 8. Quotations (4 items)
  queueDoc('quotations', 'demo_qt_01', {
    quotationNumber: `QT-${ym}-0001`,
    revision: 1,
    customerId: 'demo_cust_01',
    customerName: 'คุณธนัท วงศ์สุวรรณ',
    vehicleId: 'demo_veh_01',
    plateNumber: '7กข 4521',
    vehicleSummary: 'Toyota Camry 2.5 HV',
    claimId: 'demo_clm_01',
    items: [
      { id: 'qi_1', code: 'BDY-01', category: 'labor_body', description: 'ค่าแรงเคาะ-ดัดบังโคลนหน้าขวาและประกอบ', qty: 1, unit: 'รายการ', costSatang: 250000, unitPriceSatang: 650000, discountSatang: 0, vatExempt: false, lineTotalSatang: 650000 },
      { id: 'qi_2', code: 'PNT-01', category: 'labor_paint', description: 'ค่าแรงพ่นสีมุก 3 ชั้น (กันชน+แก้มขวา)', qty: 2, unit: 'ชิ้น', costSatang: 320000, unitPriceSatang: 900000, discountSatang: 0, vatExempt: false, lineTotalSatang: 900000 },
      { id: 'qi_3', code: 'PRT-01', category: 'parts', description: 'กันชนหน้าแท้ Toyota Camry', qty: 1, unit: 'ชิ้น', costSatang: 680000, unitPriceSatang: 954673, discountSatang: 0, vatExempt: false, lineTotalSatang: 954673 },
    ],
    vatRate: 7,
    subtotalSatang: 2504673,
    discountSatang: 0,
    vatSatang: 175327,
    grandTotalSatang: 2680000,
    totalCostSatang: 1250000,
    validUntil: addDaysISO(today, 30),
    approvedAt: today,
    convertedJobId: 'demo_job_03',
  }, 'approved');
  queueDoc('quotations', 'demo_qt_02', {
    quotationNumber: `QT-${ym}-0002`,
    revision: 1,
    customerId: 'demo_cust_02',
    customerName: 'คุณปวีณา จันทร์เพ็ญ',
    vehicleId: 'demo_veh_02',
    plateNumber: '8กง 1189',
    vehicleSummary: 'Mazda CX-5 SP',
    claimId: 'demo_clm_02',
    items: [
      { id: 'qi_21', code: 'PRT-MZ1', category: 'parts', description: 'กันชนหลังแท้ + ฝาท้าย Mazda CX-5', qty: 1, unit: 'ชุด', costSatang: 1150000, unitPriceSatang: 1850000, discountSatang: 0, vatExempt: false, lineTotalSatang: 1850000 },
      { id: 'qi_22', code: 'PNT-46V', category: 'labor_paint', description: 'ค่าพ่นสีแดง Soul Red Crystal (3-Stage)', qty: 2, unit: 'ชิ้น', costSatang: 600000, unitPriceSatang: 1374299, discountSatang: 0, vatExempt: false, lineTotalSatang: 1374299 },
    ],
    vatRate: 7,
    subtotalSatang: 3224299,
    discountSatang: 0,
    vatSatang: 225701,
    grandTotalSatang: 3450000,
    totalCostSatang: 1750000,
    validUntil: addDaysISO(today, 30),
  }, 'pending');
  queueDoc('quotations', 'demo_qt_03', {
    quotationNumber: `QT-${ym}-0003`,
    revision: 1,
    customerId: 'demo_cust_03',
    customerName: 'คุณเกรียงไกร (บจก. สยามโลจิสติกส์)',
    vehicleId: 'demo_veh_03',
    plateNumber: '3ฒณ 7804',
    vehicleSummary: 'Isuzu D-Max Hi-Lander 1.9',
    claimId: 'demo_clm_04',
    items: [
      { id: 'qi_31', code: 'BDY-ISZ', category: 'labor_body', description: 'เคาะปรับทรงประตูซ้ายและกระบะข้าง', qty: 2, unit: 'ชิ้น', costSatang: 280000, unitPriceSatang: 750000, discountSatang: 0, vatExempt: false, lineTotalSatang: 750000 },
      { id: 'qi_32', code: 'PNT-527', category: 'labor_paint', description: 'พ่นสีขาว 527 + เคลือบแลคเกอร์ 2K', qty: 2, unit: 'ชิ้น', costSatang: 350000, unitPriceSatang: 978972, discountSatang: 0, vatExempt: false, lineTotalSatang: 978972 },
    ],
    vatRate: 7,
    subtotalSatang: 1728972,
    discountSatang: 0,
    vatSatang: 121028,
    grandTotalSatang: 1850000,
    totalCostSatang: 630000,
    validUntil: addDaysISO(today, 30),
    approvedAt: addDaysISO(today, -3),
    convertedJobId: 'demo_job_04',
  }, 'approved');
  queueDoc('quotations', 'demo_qt_04', {
    quotationNumber: `QT-${ym}-0004`,
    revision: 1,
    customerId: 'demo_cust_04',
    customerName: 'คุณณัฐวุฒิ ศิริชัย',
    vehicleId: 'demo_veh_04',
    plateNumber: '9กต 6620',
    vehicleSummary: 'Honda Civic e:HEV RS',
    items: [
      { id: 'qi_41', code: 'MNT-20K', category: 'labor_engine', description: 'เช็คระยะ 20,000 กม. + เปลี่ยนถ่ายน้ำมันเครื่อง', qty: 1, unit: 'ครั้ง', costSatang: 280000, unitPriceSatang: 520000, discountSatang: 0, vatExempt: false, lineTotalSatang: 520000 },
      { id: 'qi_42', code: 'PNT-SKT', category: 'labor_paint', description: 'เก็บสีสเกิร์ตหน้าเฉพาะจุด', qty: 1, unit: 'ชิ้น', costSatang: 130000, unitPriceSatang: 367850, discountSatang: 0, vatExempt: false, lineTotalSatang: 367850 },
    ],
    vatRate: 7,
    subtotalSatang: 887850,
    discountSatang: 0,
    vatSatang: 62150,
    grandTotalSatang: 950000,
    totalCostSatang: 410000,
    validUntil: addDaysISO(today, 15),
    approvedAt: addDaysISO(today, -1),
    convertedJobId: 'demo_job_05',
  }, 'approved');

  // 9. Job Orders (5 clean items across distinct color statuses)
  const demoJobs = [
    {
      id: 'demo_job_01',
      jobNumber: `JOB-${ym}-0001`,
      customerId: 'demo_cust_04',
      customerName: 'คุณณัฐวุฒิ ศิริชัย',
      vehicleId: 'demo_veh_04',
      plateNumber: '9กต 6620',
      vehicleSummary: 'Honda Civic e:HEV RS',
      repairType: 'maintenance',
      urgency: 'normal',
      workflowStep: 'ready_delivery',
      completedSteps: ['checkin', 'estimating', 'approved', 'qc_check', 'washing', 'ready_delivery'],
      progressPercent: 95,
      startDate: addDaysISO(today, -2),
      dueDate: today,
      leadTechnicianId: 'demo_emp_03',
      leadTechnicianName: 'ช่างวิชัย กลการ',
      bayId: 'bay_01',
      bayName: 'ลานจอดพร้อมส่งมอบ',
      standardHours: 4,
      actualHours: 3.5,
      estimatedRevenueSatang: 950000,
      actualRevenueSatang: 950000,
      estimatedCostSatang: 410000,
      partsCostSatang: 280000,
      paintCostSatang: 0,
      laborCostSatang: 119000,
      subcontractCostSatang: 0,
      reworkCostSatang: 0,
      qcPassed: true,
      portalTokenId: 'demo_portal_token_01_autogarage_pro',
      repairSummary: 'เช็คระยะ 20,000 กม. + เก็บสีสเกิร์ตหน้า ผ่าน QC พร้อมส่งมอบ',
    },
    {
      id: 'demo_job_02',
      jobNumber: `JOB-${ym}-0002`,
      claimId: 'demo_clm_02',
      customerId: 'demo_cust_02',
      customerName: 'คุณปวีณา จันทร์เพ็ญ',
      vehicleId: 'demo_veh_02',
      plateNumber: '8กง 1189',
      vehicleSummary: 'Mazda CX-5 SP',
      repairType: 'insurance',
      urgency: 'high',
      workflowStep: 'wait_insurance_approve',
      completedSteps: ['appointment', 'checkin', 'damage_inspect', 'estimating'],
      progressPercent: 25,
      startDate: addDaysISO(today, -2),
      dueDate: addDaysISO(today, 6),
      leadTechnicianId: 'demo_emp_04',
      leadTechnicianName: 'นภาวรรณ รับรถไว',
      bayId: 'bay_02',
      bayName: 'รอคิวอนุมัติประกัน',
      standardHours: 18,
      actualHours: 2,
      estimatedRevenueSatang: 3450000,
      actualRevenueSatang: 3450000,
      estimatedCostSatang: 1750000,
      partsCostSatang: 0,
      paintCostSatang: 0,
      laborCostSatang: 60000,
      subcontractCostSatang: 0,
      reworkCostSatang: 0,
      qcPassed: false,
      portalTokenId: 'demo_portal_token_02_autogarage_pro',
      repairSummary: 'ส่งใบเสนอราคาเคลมกรุงเทพประกันภัย รอผลอนุมัติเปลี่ยนฝาท้ายและกันชนหลัง',
    },
    {
      id: 'demo_job_03',
      jobNumber: `JOB-${ym}-0003`,
      claimId: 'demo_clm_01',
      quotationId: 'demo_qt_01',
      customerId: 'demo_cust_01',
      customerName: 'คุณธนัท วงศ์สุวรรณ',
      vehicleId: 'demo_veh_01',
      plateNumber: '7กข 4521',
      vehicleSummary: 'Toyota Camry 2.5 HV',
      repairType: 'body_paint',
      urgency: 'high',
      workflowStep: 'body_repair',
      completedSteps: ['checkin', 'damage_inspect', 'estimating', 'approved', 'disassembly'],
      progressPercent: 45,
      startDate: addDaysISO(today, -3),
      dueDate: addDaysISO(today, 3),
      leadTechnicianId: 'demo_emp_01',
      leadTechnicianName: 'ช่างสมชาย ใจดี',
      bayId: 'bay_02',
      bayName: 'ช่องเคาะตัวถัง 1',
      standardHours: 16,
      actualHours: 7.5,
      estimatedRevenueSatang: 2680000,
      actualRevenueSatang: 2680000,
      estimatedCostSatang: 1250000,
      partsCostSatang: 680000,
      paintCostSatang: 0,
      laborCostSatang: 262500,
      subcontractCostSatang: 0,
      reworkCostSatang: 0,
      qcPassed: false,
      portalTokenId: 'demo_portal_token_03_autogarage_pro',
      repairSummary: 'กำลังเคาะขึ้นรูปบังโคลนหน้าขวาและจัดทรงคานหน้าก่อนส่งเข้าห้องพ่นสี',
    },
    {
      id: 'demo_job_04',
      jobNumber: `JOB-${ym}-0004`,
      claimId: 'demo_clm_04',
      quotationId: 'demo_qt_03',
      customerId: 'demo_cust_03',
      customerName: 'คุณเกรียงไกร (บจก. สยามโลจิสติกส์)',
      vehicleId: 'demo_veh_03',
      plateNumber: '3ฒณ 7804',
      vehicleSummary: 'Isuzu D-Max Hi-Lander 1.9',
      repairType: 'body_paint',
      urgency: 'normal',
      workflowStep: 'base_coat',
      completedSteps: ['checkin', 'approved', 'disassembly', 'body_repair', 'putty_prep', 'sanding', 'primer', 'paint_mixing'],
      progressPercent: 68,
      startDate: addDaysISO(today, -4),
      dueDate: addDaysISO(today, 2),
      leadTechnicianId: 'demo_emp_02',
      leadTechnicianName: 'ช่างเอกพจน์ สีสวย',
      bayId: 'booth_01',
      bayName: 'ห้องพ่น-อบสีมาตรฐาน 1',
      standardHours: 14,
      actualHours: 9.5,
      estimatedRevenueSatang: 1850000,
      actualRevenueSatang: 1850000,
      estimatedCostSatang: 820000,
      partsCostSatang: 240000,
      paintCostSatang: 290000,
      laborCostSatang: 342000,
      subcontractCostSatang: 0,
      reworkCostSatang: 0,
      qcPassed: false,
      portalTokenId: 'demo_portal_token_04_autogarage_pro',
      repairSummary: 'พ่นสีจริง (รหัส 527 Splash White) ประตูซ้ายและกระบะข้างในห้องอบสี',
    },
    {
      id: 'demo_job_05',
      jobNumber: `JOB-${ym}-0005`,
      claimId: 'demo_clm_03',
      customerId: 'demo_cust_05',
      customerName: 'คุณศุภิสรา เมธาวัฒน์',
      vehicleId: 'demo_veh_05',
      plateNumber: '1ขพ 5509',
      vehicleSummary: 'Mercedes-Benz C220d AMG Line',
      repairType: 'body_paint',
      urgency: 'urgent',
      workflowStep: 'qc_check',
      completedSteps: ['checkin', 'approved', 'body_repair', 'primer', 'base_coat', 'clear_coat', 'baking', 'polishing', 'reassembly'],
      progressPercent: 86,
      startDate: addDaysISO(today, -6),
      dueDate: addDaysISO(today, 1),
      leadTechnicianId: 'demo_emp_05',
      leadTechnicianName: 'ธนากร ตรวจเป๊ะ',
      bayId: 'bay_01',
      bayName: 'จุดตรวจ QC',
      standardHours: 20,
      actualHours: 18,
      estimatedRevenueSatang: 4200000,
      actualRevenueSatang: 4200000,
      estimatedCostSatang: 1950000,
      partsCostSatang: 890000,
      paintCostSatang: 480000,
      laborCostSatang: 580000,
      subcontractCostSatang: 0,
      reworkCostSatang: 0,
      qcPassed: false,
      portalTokenId: 'demo_portal_token_05_autogarage_pro',
      repairSummary: 'รอหัวหน้า QC ตรวจสอบเฉดสี Graphite Grey, ค่าเงา และทดสอบระบบเซ็นเซอร์รอบคัน',
    },
  ];

  for (const job of demoJobs) {
    queueDoc(
      'job_orders',
      job.id,
      {
        ...job,
        searchNormalized: normalizeThaiSearch(job.jobNumber, job.plateNumber, job.customerName, job.leadTechnicianName),
      },
      'active',
    );

    if (job.portalTokenId && !existingByCol.get('customer_portal_tokens')?.has(job.portalTokenId)) {
      queueDoc('customer_portal_tokens', job.portalTokenId, {
        jobId: job.id,
        jobNumber: job.jobNumber,
        customerId: job.customerId,
        revoked: false,
      });

      batch.set(doc(db, 'portal_public_views', job.portalTokenId), {
        id: job.portalTokenId,
        organizationId: orgId,
        jobId: job.id,
        jobNumber: job.jobNumber,
        maskedPlate: maskPlateForPortal(job.plateNumber),
        vehicleSummary: job.vehicleSummary,
        workflowStatus: getWorkflowLabel(job.workflowStep as WorkflowStepKey).slice(0, 64),
        progressPercent: job.progressPercent,
        estimatedFinishDate: job.dueDate,
        revoked: false,
        updatedAt: serverTimestamp(),
      });
      count += 1;
    }
  }

  // 10. Job Tasks (4 items)
  queueDoc('job_tasks', 'demo_tsk_01', {
    jobId: 'demo_job_03',
    jobNumber: `JOB-${ym}-0003`,
    plateNumber: '7กข 4521',
    title: 'เคาะดัดบังโคลนหน้าขวาและจัดทรงคาน',
    department: 'body_tech',
    assigneeId: 'demo_emp_01',
    assigneeName: 'ช่างสมชาย ใจดี',
    taskState: 'in_progress',
    standardMinutes: 240,
    actualMinutes: 135,
    startedAtMs: Date.now() - 45 * 60 * 1000,
    hourlyRateSatang: 35000,
    commissionSatang: 25000,
  });
  queueDoc('job_tasks', 'demo_tsk_02', {
    jobId: 'demo_job_04',
    jobNumber: `JOB-${ym}-0004`,
    plateNumber: '3ฒณ 7804',
    title: 'พ่นสีจริง + อบสีห้องพ่น 1 (Isuzu 527)',
    department: 'painter',
    assigneeId: 'demo_emp_02',
    assigneeName: 'ช่างเอกพจน์ สีสวย',
    taskState: 'in_progress',
    standardMinutes: 180,
    actualMinutes: 90,
    startedAtMs: Date.now() - 30 * 60 * 1000,
    hourlyRateSatang: 36000,
    commissionSatang: 30000,
  });
  queueDoc('job_tasks', 'demo_tsk_03', {
    jobId: 'demo_job_05',
    jobNumber: `JOB-${ym}-0005`,
    plateNumber: '1ขพ 5509',
    title: 'ตรวจสอบคุณภาพสีและประกอบเซ็นเซอร์รอบคัน',
    department: 'qc',
    assigneeId: 'demo_emp_05',
    assigneeName: 'ธนากร ตรวจเป๊ะ',
    taskState: 'review',
    standardMinutes: 90,
    actualMinutes: 60,
    hourlyRateSatang: 32000,
    commissionSatang: 0,
  });
  queueDoc('job_tasks', 'demo_tsk_04', {
    jobId: 'demo_job_01',
    jobNumber: `JOB-${ym}-0001`,
    plateNumber: '9กต 6620',
    title: 'เช็คระยะ 20,000 กม. และตรวจระบบไฮบริด',
    department: 'mechanic',
    assigneeId: 'demo_emp_03',
    assigneeName: 'ช่างวิชัย กลการ',
    taskState: 'completed',
    standardMinutes: 150,
    actualMinutes: 140,
    hourlyRateSatang: 34000,
    commissionSatang: 20000,
  });

  // 11. Paint Formulas (4 items) & Usage (3 items)
  queueDoc('paint_formulas', 'demo_pf_01', {
    brand: 'Toyota',
    model: 'Camry / Corolla',
    paintCode: '089',
    colorName: 'Platinum White Pearl',
    paintBrand: 'Standox',
    paintType: 'pearl',
    primerMix: '4:1',
    baseMix: '1:1 (Base + Pearl)',
    clearCoatMix: '2:1 HS Clear',
    thinnerRatio: '15%',
    hardenerRatio: '50%',
    costPerLiterSatang: 245000,
  });
  queueDoc('paint_formulas', 'demo_pf_02', {
    brand: 'Mazda',
    model: 'CX-5 / Mazda3',
    paintCode: '46V',
    colorName: 'Soul Red Crystal Metallic',
    paintBrand: 'Nippon Nax Premila',
    paintType: 'pearl',
    primerMix: '4:1 Dark Grey',
    baseMix: '3-Stage Candy Red',
    clearCoatMix: '2:1 Ultra Gloss',
    thinnerRatio: '20%',
    hardenerRatio: '50%',
    costPerLiterSatang: 320000,
  });
  queueDoc('paint_formulas', 'demo_pf_03', {
    brand: 'Isuzu',
    model: 'D-Max / MU-X',
    paintCode: '527',
    colorName: 'Splash White Solid',
    paintBrand: 'Dupont Cromax',
    paintType: 'solid',
    primerMix: '4:1',
    baseMix: '2:1',
    clearCoatMix: '2:1',
    thinnerRatio: '15%',
    hardenerRatio: '50%',
    costPerLiterSatang: 165000,
  });
  queueDoc('paint_formulas', 'demo_pf_04', {
    brand: 'Mercedes-Benz',
    model: 'C-Class / E-Class',
    paintCode: '831',
    colorName: 'Graphite Grey Metallic',
    paintBrand: 'Standox',
    paintType: 'metallic',
    primerMix: '4:1',
    baseMix: '1:1 Metallic',
    clearCoatMix: '2:1 Ceramic Clear',
    thinnerRatio: '15%',
    hardenerRatio: '50%',
    costPerLiterSatang: 295000,
  });

  queueDoc('paint_usage', 'demo_pu_01', {
    jobId: 'demo_job_04',
    jobNumber: `JOB-${ym}-0004`,
    plateNumber: '3ฒณ 7804',
    paintCode: '527',
    colorName: 'Splash White Solid',
    panelsPainted: 'ประตูซ้าย + กระบะข้างซ้าย',
    primerMl: 300,
    baseMl: 650,
    clearMl: 500,
    thinnerMl: 250,
    hardenerMl: 200,
    materialCostSatang: 290000,
    mixerName: 'ช่างเอกพจน์ สีสวย',
    painterName: 'ช่างเอกพจน์ สีสวย',
    boothId: 'booth_01',
    boothName: 'ห้องพ่น-อบสีมาตรฐาน 1',
    shadeCheckResult: 'pass',
  });
  queueDoc('paint_usage', 'demo_pu_02', {
    jobId: 'demo_job_05',
    jobNumber: `JOB-${ym}-0005`,
    plateNumber: '1ขพ 5509',
    paintCode: '831',
    colorName: 'Graphite Grey Metallic',
    panelsPainted: 'กันชนหลัง + แก้มขวา',
    primerMl: 250,
    baseMl: 520,
    clearMl: 450,
    thinnerMl: 200,
    hardenerMl: 180,
    materialCostSatang: 480000,
    mixerName: 'ช่างเอกพจน์ สีสวย',
    painterName: 'ช่างเอกพจน์ สีสวย',
    boothId: 'booth_01',
    boothName: 'ห้องพ่น-อบสีมาตรฐาน 1',
    shadeCheckResult: 'pass',
  });
  queueDoc('paint_usage', 'demo_pu_03', {
    jobId: 'demo_job_01',
    jobNumber: `JOB-${ym}-0001`,
    plateNumber: '9กต 6620',
    paintCode: 'NH-731P',
    colorName: 'Crystal Black Pearl',
    panelsPainted: 'สเกิร์ตหน้าขวา (เฉพาะจุด)',
    primerMl: 100,
    baseMl: 220,
    clearMl: 200,
    thinnerMl: 90,
    hardenerMl: 80,
    materialCostSatang: 130000,
    mixerName: 'ช่างเอกพจน์ สีสวย',
    painterName: 'ช่างเอกพจน์ สีสวย',
    boothId: 'booth_01',
    boothName: 'ห้องพ่น-อบสีมาตรฐาน 1',
    shadeCheckResult: 'pass',
  });

  // 12. Suppliers (3 items), Products (5 items), Purchase Orders (3 items)
  queueDoc('suppliers', 'demo_sup_01', {
    supplierCode: 'SUP-001',
    name: 'บจก. อะไหล่แท้ ไทยแลนด์',
    contactName: 'คุณสมพงษ์',
    phone: '02-554-1100',
    address: 'ถ.บรรทัดทอง ปทุมวัน กรุงเทพฯ',
    creditDays: 30,
    avgDeliveryDays: 2,
    rating: 4.8,
    totalPurchasedSatang: 4500000,
  });
  queueDoc('suppliers', 'demo_sup_02', {
    supplierCode: 'SUP-002',
    name: 'หจก. นิปปอน เคมีภัณฑ์สีรถยนต์',
    contactName: 'คุณอารยา',
    phone: '02-778-4455',
    address: 'บางนา-ตราด กม.12 สมุทรปราการ',
    creditDays: 30,
    avgDeliveryDays: 1,
    rating: 4.9,
    totalPurchasedSatang: 2800000,
  });
  queueDoc('suppliers', 'demo_sup_03', {
    supplierCode: 'SUP-003',
    name: 'บจก. เอ็มเอส ออโต้ พาร์ท',
    contactName: 'คุณวีระชัย',
    phone: '02-412-8890',
    address: 'ถ.กัลปพฤกษ์ บางแค กรุงเทพฯ',
    creditDays: 15,
    avgDeliveryDays: 2,
    rating: 4.6,
    totalPurchasedSatang: 1900000,
  });

  queueDoc('products', 'demo_prd_01', {
    itemCode: 'PRT-TOY-089',
    partNumber: '52119-0X918',
    name: 'กันชนหน้าแท้ Toyota Camry (2023)',
    category: 'spare_part',
    brand: 'Toyota Genuine',
    compatibleModels: 'Camry XV70',
    unit: 'ชิ้น',
    costSatang: 680000,
    sellPriceSatang: 950000,
    minStock: 2,
    maxStock: 10,
    reorderPoint: 2,
    warehouseId: 'wh_main',
    binLocation: 'A-01-02',
    supplierId: 'demo_sup_01',
    supplierName: 'บจก. อะไหล่แท้ ไทยแลนด์',
    quantityOnHand: 4,
    reservedQty: 1,
    searchNormalized: normalizeThaiSearch('PRT-TOY-089 กันชนหน้า Toyota Camry'),
  });
  queueDoc('products', 'demo_prd_02', {
    itemCode: 'PNT-CLR-2K',
    partNumber: 'CLR-HS-2000',
    name: 'แลคเกอร์เคลือบเงา 2K High Solid (ชุด 5 ลิตร)',
    category: 'car_paint',
    brand: 'Standox',
    unit: 'ชุด',
    costSatang: 240000,
    sellPriceSatang: 340000,
    minStock: 3,
    maxStock: 15,
    reorderPoint: 4,
    warehouseId: 'wh_main',
    binLocation: 'P-02-01',
    supplierId: 'demo_sup_02',
    supplierName: 'หจก. นิปปอน เคมีภัณฑ์สีรถยนต์',
    quantityOnHand: 2,
    reservedQty: 0,
    searchNormalized: normalizeThaiSearch('PNT-CLR-2K แลคเกอร์ Standox'),
  });
  queueDoc('products', 'demo_prd_03', {
    itemCode: 'OIL-5W30-4L',
    partNumber: 'SYN-5W30-04',
    name: 'น้ำมันเครื่องสังเคราะห์แท้ 5W-30 (4 ลิตร)',
    category: 'engine_oil',
    brand: 'Idemitsu',
    unit: 'แกลลอน',
    costSatang: 115000,
    sellPriceSatang: 185000,
    minStock: 6,
    maxStock: 40,
    reorderPoint: 8,
    warehouseId: 'wh_main',
    binLocation: 'L-01-04',
    supplierId: 'demo_sup_01',
    supplierName: 'บจก. อะไหล่แท้ ไทยแลนด์',
    quantityOnHand: 18,
    reservedQty: 0,
    searchNormalized: normalizeThaiSearch('OIL-5W30 น้ำมันเครื่อง Idemitsu'),
  });
  queueDoc('products', 'demo_prd_04', {
    itemCode: 'SND-P1000',
    partNumber: '3M-P1000-BOX',
    name: 'กระดาษทรายน้ำ 3M เบอร์ P1000 (กล่อง 50 แผ่น)',
    category: 'sandpaper',
    brand: '3M',
    unit: 'กล่อง',
    costSatang: 58000,
    sellPriceSatang: 85000,
    minStock: 5,
    maxStock: 30,
    reorderPoint: 5,
    warehouseId: 'wh_main',
    binLocation: 'C-03-01',
    supplierId: 'demo_sup_02',
    supplierName: 'หจก. นิปปอน เคมีภัณฑ์สีรถยนต์',
    quantityOnHand: 3,
    reservedQty: 0,
    searchNormalized: normalizeThaiSearch('SND-P1000 กระดาษทราย 3M'),
  });
  queueDoc('products', 'demo_prd_05', {
    itemCode: 'PRT-MZ-CX5R',
    partNumber: 'KB7W-50-221',
    name: 'กันชนหลังแท้ Mazda CX-5 SP',
    category: 'spare_part',
    brand: 'Mazda Genuine',
    compatibleModels: 'CX-5 KF',
    unit: 'ชิ้น',
    costSatang: 740000,
    sellPriceSatang: 1050000,
    minStock: 1,
    maxStock: 6,
    reorderPoint: 2,
    warehouseId: 'wh_main',
    binLocation: 'B-02-01',
    supplierId: 'demo_sup_03',
    supplierName: 'บจก. เอ็มเอส ออโต้ พาร์ท',
    quantityOnHand: 2,
    reservedQty: 1,
    searchNormalized: normalizeThaiSearch('PRT-MZ-CX5R กันชนหลัง Mazda CX-5'),
  });

  queueDoc('purchase_orders', 'demo_po_01', {
    poNumber: `PO-${ym}-0001`,
    supplierId: 'demo_sup_02',
    supplierName: 'หจก. นิปปอน เคมีภัณฑ์สีรถยนต์',
    expectedDate: addDaysISO(today, 2),
    items: [
      { productId: 'demo_prd_02', itemCode: 'PNT-CLR-2K', productName: 'แลคเกอร์เคลือบเงา 2K High Solid', qtyOrdered: 5, qtyReceived: 0, unitCostSatang: 240000 },
      { productId: 'demo_prd_04', itemCode: 'SND-P1000', productName: 'กระดาษทรายน้ำ 3M เบอร์ P1000', qtyOrdered: 10, qtyReceived: 0, unitCostSatang: 58000 },
    ],
    totalAmountSatang: 1780000,
    poStatus: 'ordered',
  });
  queueDoc('purchase_orders', 'demo_po_02', {
    poNumber: `PO-${ym}-0002`,
    supplierId: 'demo_sup_01',
    supplierName: 'บจก. อะไหล่แท้ ไทยแลนด์',
    expectedDate: addDaysISO(today, -1),
    items: [
      { productId: 'demo_prd_01', itemCode: 'PRT-TOY-089', productName: 'กันชนหน้าแท้ Toyota Camry', qtyOrdered: 2, qtyReceived: 2, unitCostSatang: 680000 },
    ],
    totalAmountSatang: 1360000,
    poStatus: 'received',
  }, 'closed');
  queueDoc('purchase_orders', 'demo_po_03', {
    poNumber: `PO-${ym}-0003`,
    supplierId: 'demo_sup_03',
    supplierName: 'บจก. เอ็มเอส ออโต้ พาร์ท',
    expectedDate: addDaysISO(today, 3),
    items: [
      { productId: 'demo_prd_05', itemCode: 'PRT-MZ-CX5R', productName: 'กันชนหลังแท้ Mazda CX-5 SP', qtyOrdered: 1, qtyReceived: 0, unitCostSatang: 740000, linkedJobId: 'demo_job_02' },
    ],
    totalAmountSatang: 740000,
    poStatus: 'approved',
  });

  // 13. QC Inspections (3 items), Deliveries (3 items), Warranties (3 items)
  queueDoc('qc_inspections', 'demo_qc_01', {
    jobId: 'demo_job_01',
    jobNumber: `JOB-${ym}-0001`,
    plateNumber: '9กต 6620',
    inspectionType: 'mechanical',
    inspectorId: 'demo_emp_05',
    inspectorName: 'ธนากร ตรวจเป๊ะ',
    items: [
      { key: 'engine_check', label: 'ตรวจสอบเครื่องยนต์', result: 'pass' },
      { key: 'brake_system', label: 'ตรวจสอบระบบเบรก', result: 'pass' },
      { key: 'road_test', label: 'บันทึกผลทดลองขับ', result: 'pass' },
    ],
    overallPassed: true,
    roadTestNote: 'ทดลองขับความเร็ว 80 กม./ชม. ศูนย์ล้อนิ่ง ระบบไฮบริดปกติ',
  });
  queueDoc('qc_inspections', 'demo_qc_02', {
    jobId: 'demo_job_05',
    jobNumber: `JOB-${ym}-0005`,
    plateNumber: '1ขพ 5509',
    inspectionType: 'body_paint',
    inspectorId: 'demo_emp_05',
    inspectorName: 'ธนากร ตรวจเป๊ะ',
    items: [
      { key: 'color_match', label: 'ตรวจสอบเฉดสี', result: 'pass' },
      { key: 'gloss_level', label: 'ตรวจสอบความเงางาม', result: 'pass' },
      { key: 'panel_gaps', label: 'ตรวจสอบระยะห่างระหว่างชิ้นส่วน', result: 'pass' },
    ],
    overallPassed: true,
    roadTestNote: 'ค่าสี Graphite Grey 831 ตรง 100% ผิวสีเรียบเนียน',
  });
  queueDoc('qc_inspections', 'demo_qc_03', {
    jobId: 'demo_job_04',
    jobNumber: `JOB-${ym}-0004`,
    plateNumber: '3ฒณ 7804',
    inspectionType: 'body_paint',
    inspectorId: 'demo_emp_05',
    inspectorName: 'ธนากร ตรวจเป๊ะ',
    items: [
      { key: 'color_match', label: 'ตรวจสอบเฉดสี', result: 'pass' },
      { key: 'dust_nibs', label: 'ตรวจสอบรอยฝุ่น', result: 'fail', note: 'รอขัดเก็บผิวหลังอบสีเสร็จ' },
    ],
    overallPassed: false,
    roadTestNote: 'ตรวจรอบแรกหลังพ่นสีจริง',
  });

  queueDoc('vehicle_deliveries', 'demo_del_01', {
    deliveryNumber: `DEL-${ym}-0001`,
    jobId: 'demo_job_01',
    jobNumber: `JOB-${ym}-0001`,
    customerId: 'demo_cust_04',
    customerName: 'คุณณัฐวุฒิ ศิริชัย',
    vehicleId: 'demo_veh_04',
    plateNumber: '9กต 6620',
    deliveryAt: `${today}T16:00:00`,
    mileageOut: 19815,
    deliveredByName: 'นภาวรรณ รับรถไว',
    receivedByName: 'คุณณัฐวุฒิ ศิริชัย',
    paymentCleared: true,
    insuranceCreditApproved: false,
    satisfactionScore: 5,
    feedbackComment: 'งานเรียบร้อย ส่งรถตรงเวลา พนักงานบริการดีมาก',
    warrantyMonths: 12,
  });
  queueDoc('vehicle_deliveries', 'demo_del_02', {
    deliveryNumber: `DEL-${ym}-0002`,
    jobId: 'demo_job_05',
    jobNumber: `JOB-${ym}-0005`,
    customerId: 'demo_cust_05',
    customerName: 'คุณศุภิสรา เมธาวัฒน์',
    vehicleId: 'demo_veh_05',
    plateNumber: '1ขพ 5509',
    deliveryAt: `${addDaysISO(today, -1)}T17:30:00`,
    mileageOut: 27420,
    deliveredByName: 'นภาวรรณ รับรถไว',
    receivedByName: 'คุณศุภิสรา เมธาวัฒน์',
    paymentCleared: true,
    insuranceCreditApproved: true,
    satisfactionScore: 5,
    feedbackComment: 'สีเนียนเหมือนเดิมจากโรงงาน ประทับใจมากค่ะ',
    warrantyMonths: 12,
  });
  queueDoc('vehicle_deliveries', 'demo_del_03', {
    deliveryNumber: `DEL-${ym}-0003`,
    jobId: 'demo_job_03',
    jobNumber: `JOB-${ym}-0003`,
    customerId: 'demo_cust_01',
    customerName: 'คุณธนัท วงศ์สุวรรณ',
    vehicleId: 'demo_veh_01',
    plateNumber: '7กข 4521',
    deliveryAt: `${addDaysISO(today, 3)}T14:00:00`,
    mileageOut: 38425,
    deliveredByName: 'นภาวรรณ รับรถไว',
    receivedByName: 'รอส่งมอบ',
    paymentCleared: false,
    insuranceCreditApproved: true,
    satisfactionScore: 5,
    warrantyMonths: 6,
  });

  queueDoc('warranties', 'demo_war_01', {
    warrantyNumber: `WAR-${ym}-0001`,
    jobId: 'demo_job_01',
    jobNumber: `JOB-${ym}-0001`,
    customerId: 'demo_cust_04',
    customerName: 'คุณณัฐวุฒิ ศิริชัย',
    vehicleId: 'demo_veh_04',
    plateNumber: '9กต 6620',
    workCategory: 'งานซ่อมสีเฉพาะจุดและเช็คระยะ',
    startDate: today,
    expiryDate: addDaysISO(today, 365),
    coverageTerms: 'รับประกันคุณภาพสีไม่หลุดลอก ซีดจาง และงานประกอบ 12 เดือนเต็ม',
    claimCount: 0,
  });
  queueDoc('warranties', 'demo_war_02', {
    warrantyNumber: `WAR-${ym}-0002`,
    jobId: 'demo_job_05',
    jobNumber: `JOB-${ym}-0005`,
    customerId: 'demo_cust_05',
    customerName: 'คุณศุภิสรา เมธาวัฒน์',
    vehicleId: 'demo_veh_05',
    plateNumber: '1ขพ 5509',
    workCategory: 'งานทำสีและประกอบตัวถังพรีเมียม',
    startDate: today,
    expiryDate: addDaysISO(today, 365),
    coverageTerms: 'รับประกันสีแท้ Standox และแลคเกอร์ Ceramic Clear 12 เดือน',
    claimCount: 0,
  });
  queueDoc('warranties', 'demo_war_03', {
    warrantyNumber: `WAR-${ym}-0003`,
    jobId: 'demo_job_03',
    jobNumber: `JOB-${ym}-0003`,
    customerId: 'demo_cust_01',
    customerName: 'คุณธนัท วงศ์สุวรรณ',
    vehicleId: 'demo_veh_01',
    plateNumber: '7กข 4521',
    workCategory: 'งานเคาะตัวถังและพ่นสีมุก 3 ชั้น',
    startDate: today,
    expiryDate: addDaysISO(today, 180),
    coverageTerms: 'รับประกันงานตัวถังและคุณภาพสี 6 เดือน',
    claimCount: 0,
  });

  // 14. Invoices (4 items), Payments (3 items), Expenses (4 items)
  queueDoc('invoices', 'demo_inv_01', {
    invoiceNumber: `INV-${ym}-0001`,
    docType: 'tax_invoice',
    jobId: 'demo_job_05',
    jobNumber: `JOB-${ym}-0005`,
    customerId: 'demo_cust_05',
    customerName: 'คุณศุภิสรา เมธาวัฒน์',
    vehicleId: 'demo_veh_05',
    plateNumber: '1ขพ 5509',
    subtotalSatang: 3925234,
    vatRate: 7,
    vatSatang: 274766,
    grandTotalSatang: 4200000,
    paidSatang: 4200000,
    balanceDueSatang: 0,
    dueDate: today,
    paymentStatus: 'paid',
  }, 'posted');
  queueDoc('invoices', 'demo_inv_02', {
    invoiceNumber: `INV-${ym}-0002`,
    docType: 'invoice',
    jobId: 'demo_job_04',
    jobNumber: `JOB-${ym}-0004`,
    customerId: 'demo_cust_03',
    customerName: 'คุณเกรียงไกร (บจก. สยามโลจิสติกส์)',
    vehicleId: 'demo_veh_03',
    plateNumber: '3ฒณ 7804',
    subtotalSatang: 1728972,
    vatRate: 7,
    vatSatang: 121028,
    grandTotalSatang: 1850000,
    paidSatang: 650000,
    balanceDueSatang: 1200000,
    dueDate: addDaysISO(today, 15),
    paymentStatus: 'partial',
  });
  queueDoc('invoices', 'demo_inv_03', {
    invoiceNumber: `INV-${ym}-0003`,
    docType: 'tax_invoice',
    jobId: 'demo_job_01',
    jobNumber: `JOB-${ym}-0001`,
    customerId: 'demo_cust_04',
    customerName: 'คุณณัฐวุฒิ ศิริชัย',
    vehicleId: 'demo_veh_04',
    plateNumber: '9กต 6620',
    subtotalSatang: 887850,
    vatRate: 7,
    vatSatang: 62150,
    grandTotalSatang: 950000,
    paidSatang: 950000,
    balanceDueSatang: 0,
    dueDate: today,
    paymentStatus: 'paid',
  }, 'posted');
  queueDoc('invoices', 'demo_inv_04', {
    invoiceNumber: `INV-${ym}-0004`,
    docType: 'billing_note',
    jobId: 'demo_job_03',
    jobNumber: `JOB-${ym}-0003`,
    customerId: 'demo_cust_01',
    customerName: 'คุณธนัท วงศ์สุวรรณ',
    vehicleId: 'demo_veh_01',
    plateNumber: '7กข 4521',
    insuranceCompanyId: 'demo_ins_01',
    subtotalSatang: 2504673,
    vatRate: 7,
    vatSatang: 175327,
    grandTotalSatang: 2680000,
    paidSatang: 0,
    balanceDueSatang: 2680000,
    dueDate: addDaysISO(today, 30),
    paymentStatus: 'unpaid',
  });

  queueDoc('payments', 'demo_pay_01', {
    receiptNumber: `REC-${ym}-0001`,
    invoiceId: 'demo_inv_01',
    invoiceNumber: `INV-${ym}-0001`,
    jobId: 'demo_job_05',
    payerType: 'insurance',
    payerName: 'บมจ. กรุงเทพประกันภัย (คุณศุภิสรา)',
    method: 'transfer',
    amountSatang: 4200000,
    paidAt: `${today}T10:15:00`,
    verifiedByStaff: true,
    verifiedByName: 'Super Admin',
  }, 'posted');
  queueDoc('payments', 'demo_pay_02', {
    receiptNumber: `REC-${ym}-0002`,
    invoiceId: 'demo_inv_02',
    invoiceNumber: `INV-${ym}-0002`,
    jobId: 'demo_job_04',
    payerType: 'customer',
    payerName: 'บจก. สยามโลจิสติกส์',
    method: 'qr',
    amountSatang: 650000,
    paidAt: `${addDaysISO(today, -1)}T15:40:00`,
    verifiedByStaff: true,
    verifiedByName: 'Super Admin',
  }, 'posted');
  queueDoc('payments', 'demo_pay_03', {
    receiptNumber: `REC-${ym}-0003`,
    invoiceId: 'demo_inv_03',
    invoiceNumber: `INV-${ym}-0003`,
    jobId: 'demo_job_01',
    payerType: 'customer',
    payerName: 'คุณณัฐวุฒิ ศิริชัย',
    method: 'qr',
    amountSatang: 950000,
    paidAt: `${today}T14:20:00`,
    verifiedByStaff: true,
    verifiedByName: 'Super Admin',
  }, 'posted');

  queueDoc('expenses', 'demo_exp_01', {
    voucherNumber: `EXP-${ym}-0001`,
    category: 'ค่าวัสดุสิ้นเปลืองและสี',
    payee: 'หจก. นิปปอน เคมีภัณฑ์สีรถยนต์',
    amountSatang: 890000,
    expenseDate: addDaysISO(today, -2),
    description: 'สั่งซื้อสีรองพื้น 2K และแลคเกอร์เคลือบเงาประจำสัปดาห์',
  });
  queueDoc('expenses', 'demo_exp_02', {
    voucherNumber: `EXP-${ym}-0002`,
    category: 'ค่าสาธารณูปโภค (ไฟฟ้าห้องอบสี)',
    payee: 'การไฟฟ้านครหลวง',
    amountSatang: 640000,
    expenseDate: addDaysISO(today, -5),
    description: 'ค่าไฟฟ้าห้องอบสีอินฟราเรดและปั๊มลมโรงซ่อม',
  });
  queueDoc('expenses', 'demo_exp_03', {
    voucherNumber: `EXP-${ym}-0003`,
    category: 'ค่าอะไหล่ซ่อมตัวถัง',
    payee: 'บจก. อะไหล่แท้ ไทยแลนด์',
    amountSatang: 1360000,
    expenseDate: addDaysISO(today, -1),
    description: 'จัดซื้อกันชนหน้าแท้ Toyota Camry',
  });
  queueDoc('expenses', 'demo_exp_04', {
    voucherNumber: `EXP-${ym}-0004`,
    category: 'ค่าบำรุงรักษาเครื่องมือ',
    payee: 'บจก. ไทยทูลส์ เซอร์วิส',
    amountSatang: 320000,
    expenseDate: today,
    description: 'ตรวจเช็คเปลี่ยนฟิลเตอร์ห้องพ่นอบสีประจำเดือน',
  });

  // 15. Tools & Equipment (4 items)
  queueDoc('tools_equipment', 'demo_eq_01', {
    assetCode: 'EQ-LIFT-01',
    name: 'ลิฟท์ยกรถ 2 เสา 4.5 ตัน (ช่องซ่อม 1)',
    category: 'lift',
    machineStatus: 'operational',
    nextPmDate: addDaysISO(today, 45),
  });
  queueDoc('tools_equipment', 'demo_eq_02', {
    assetCode: 'EQ-BOOTH-01',
    name: 'ห้องพ่น-อบสีระบบอินฟราเรดมาตรฐาน OEM',
    category: 'paint_booth',
    machineStatus: 'in_use',
    borrowedBy: 'ช่างเอกพจน์ สีสวย',
    nextPmDate: addDaysISO(today, 14),
  });
  queueDoc('tools_equipment', 'demo_eq_03', {
    assetCode: 'EQ-FRAME-01',
    name: 'แท่นดึงตัวถังและวัดระยะเลเซอร์',
    category: 'frame_puller',
    machineStatus: 'in_use',
    borrowedBy: 'ช่างสมชาย ใจดี',
    nextPmDate: addDaysISO(today, 30),
  });
  queueDoc('tools_equipment', 'demo_eq_04', {
    assetCode: 'EQ-SCAN-01',
    name: 'เครื่องวิเคราะห์ปัญหา OBD-II & EV Diagnostics',
    category: 'scanner',
    machineStatus: 'operational',
    nextPmDate: addDaysISO(today, 60),
  });

  // 16. Notifications (4 items)
  queueDoc('notifications', 'demo_noti_01', {
    targetUserId: 'all',
    category: 'stock_alert',
    title: 'แจ้งเตือนอะไหล่และสีใกล้หมด (2 รายการ)',
    body: 'แลคเกอร์ 2K Standox เหลือ 2 ชุด และกระดาษทราย P1000 เหลือ 3 กล่อง กรุณาสั่งซื้อเพิ่ม',
    linkMenu: 'inventory',
    isRead: false,
  });
  queueDoc('notifications', 'demo_noti_02', {
    targetUserId: 'all',
    category: 'delivery_ready',
    title: 'พร้อมส่งมอบลูกค้า: 9กต 6620 (Honda Civic)',
    body: 'ผ่านการตรวจสอบ QC เรียบร้อยแล้ว สามารถติดต่อคุณณัฐวุฒิเพื่อรับรถได้ทันที',
    linkMenu: 'deliveries',
    isRead: false,
  });
  queueDoc('notifications', 'demo_noti_03', {
    targetUserId: 'all',
    category: 'insurance_wait',
    title: 'รอประกันอนุมัติ: 8กง 1189 (บมจ. กรุงเทพประกันภัย)',
    body: 'ส่งใบเสนอราคา QT-0002 ยอด 34,500 บาท แล้ว รอเจ้าหน้าที่สินไหมอนุมัติ',
    linkMenu: 'insurance',
    isRead: false,
  });
  queueDoc('notifications', 'demo_noti_04', {
    targetUserId: 'all',
    category: 'qc_pending',
    title: 'รอตรวจสอบ QC: 1ขพ 5509 (Mercedes-Benz C220d)',
    body: 'พ่น-อบสีและประกอบชิ้นส่วนเสร็จแล้ว รอหัวหน้า QC ตรวจสอบเฉดสีก่อนส่งมอบ',
    linkMenu: 'qc',
    isRead: false,
  });

  if (!sentinelExists) {
    batch.set(doc(db, 'system_settings', DEMO_SENTINEL_ID), {
      id: DEMO_SENTINEL_ID,
      organizationId: orgId,
      branchId,
      seededAt: today,
      seededDocs: count,
      status: 'active',
      isDeleted: false,
      createdAt: serverTimestamp(),
      createdBy: uid,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  }

  try {
    if (count > 0 || !sentinelExists) {
      await batch.commit();
    }
    return { createdCount: count, alreadySeeded: count === 0 };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'demo_seed_batch');
  }
}
