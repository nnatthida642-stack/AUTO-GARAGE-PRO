import type {
  AppointmentType,
  ClaimStage,
  DamageType,
  MenuId,
  PermissionAction,
  PhotoCategory,
  QuotationItemCategory,
  RoleKey,
  WorkflowStepKey,
} from '../types/garage';

export const BOOTSTRAP_ADMIN_EMAIL = 'nnatthida642@gmail.com';
export const DEFAULT_ORG_ID = 'org_autogarage_main';
export const DEFAULT_BRANCH_ID = 'branch_hq';

export const ROLE_LABELS: Record<RoleKey, string> = {
  super_admin: 'Super Admin (ผู้ดูแลระบบสูงสุด)',
  owner: 'Owner (เจ้าของกิจการ)',
  manager: 'Manager (ผู้จัดการอู่)',
  service_advisor: 'Service Advisor (พนักงานรับรถ)',
  estimator: 'Estimator (พนักงานประเมินราคา)',
  insurance_officer: 'Insurance Officer (เจ้าหน้าที่ประกันภัย)',
  mechanic: 'Mechanic (ช่างซ่อมเครื่องยนต์)',
  body_tech: 'Body Technician (ช่างเคาะตัวถัง)',
  painter: 'Painter (ช่างทำสี)',
  qc_inspector: 'QC Inspector (ตรวจสอบคุณภาพ)',
  warehouse: 'Warehouse (คลังอะไหล่)',
  purchasing: 'Purchasing (จัดซื้อ)',
  accounting: 'Accounting (บัญชีและการเงิน)',
  customer: 'Customer (ลูกค้า)',
};

export interface MenuDefinition {
  id: MenuId;
  label: string;
  group: 'operations' | 'workshop' | 'crm' | 'supply' | 'finance' | 'system';
  groupLabel: string;
  mobileNav?: boolean;
}

export const SIDEBAR_MENUS: MenuDefinition[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'operations', groupLabel: 'ภาพรวมและนัดหมาย', mobileNav: true },
  { id: 'appointments', label: 'ปฏิทินนัดหมาย', group: 'operations', groupLabel: 'ภาพรวมและนัดหมาย' },
  { id: 'checkins', label: 'รับรถเข้าซ่อม', group: 'operations', groupLabel: 'ภาพรวมและนัดหมาย' },
  { id: 'quotations', label: 'ประเมินราคา', group: 'operations', groupLabel: 'ภาพรวมและนัดหมาย' },
  { id: 'job_orders', label: 'ใบสั่งซ่อม', group: 'workshop', groupLabel: 'งานซ่อมและทำสี', mobileNav: true },
  { id: 'workflow', label: 'ติดตามงานซ่อม', group: 'workshop', groupLabel: 'งานซ่อมและทำสี' },
  { id: 'body_work', label: 'งานเคาะตัวถัง', group: 'workshop', groupLabel: 'งานซ่อมและทำสี' },
  { id: 'paint_work', label: 'งานทำสี', group: 'workshop', groupLabel: 'งานซ่อมและทำสี' },
  { id: 'insurance', label: 'เคลมประกันภัย', group: 'workshop', groupLabel: 'งานซ่อมและทำสี' },
  { id: 'technician_tasks', label: 'จัดการงานช่าง', group: 'workshop', groupLabel: 'งานซ่อมและทำสี' },
  { id: 'qc', label: 'ตรวจสอบ QC', group: 'workshop', groupLabel: 'งานซ่อมและทำสี' },
  { id: 'deliveries', label: 'ส่งมอบรถ', group: 'workshop', groupLabel: 'งานซ่อมและทำสี' },
  { id: 'customers', label: 'ทะเบียนลูกค้า', group: 'crm', groupLabel: 'ลูกค้าและยานยนต์' },
  { id: 'vehicles', label: 'ทะเบียนรถยนต์', group: 'crm', groupLabel: 'ลูกค้าและยานยนต์' },
  { id: 'inventory', label: 'คลังอะไหล่', group: 'supply', groupLabel: 'อะไหล่และจัดซื้อ' },
  { id: 'purchasing', label: 'จัดซื้อ', group: 'supply', groupLabel: 'อะไหล่และจัดซื้อ' },
  { id: 'suppliers', label: 'ผู้จำหน่าย', group: 'supply', groupLabel: 'อะไหล่และจัดซื้อ' },
  { id: 'billing_docs', label: 'ออกบิล / ใบเสร็จ / VAT', group: 'finance', groupLabel: 'การเงินและประกัน' },
  { id: 'accounting', label: 'บัญชีและการเงิน', group: 'finance', groupLabel: 'การเงินและประกัน' },
  { id: 'warranties', label: 'รับประกันงานซ่อม', group: 'finance', groupLabel: 'การเงินและประกัน' },
  { id: 'employees', label: 'พนักงาน', group: 'system', groupLabel: 'ทรัพยากรและรายงาน' },
  { id: 'equipment', label: 'เครื่องมือและอุปกรณ์', group: 'system', groupLabel: 'ทรัพยากรและรายงาน' },
  { id: 'reports', label: 'รายงาน', group: 'system', groupLabel: 'ทรัพยากรและรายงาน' },
  { id: 'messages', label: 'ข้อความและแจ้งเตือน', group: 'system', groupLabel: 'ทรัพยากรและรายงาน', mobileNav: true },
  { id: 'user_guide', label: 'คู่มือการใช้งาน', group: 'system', groupLabel: 'ทรัพยากรและรายงาน' },
  { id: 'settings', label: 'ตั้งค่าระบบ', group: 'system', groupLabel: 'ทรัพยากรและรายงาน' },
];

export const WORKFLOW_STEPS: Array<{
  key: WorkflowStepKey;
  order: number;
  label: string;
  phase: 'intake' | 'estimate' | 'body' | 'paint' | 'assembly' | 'qc' | 'delivery';
}> = [
  { key: 'appointment', order: 1, label: 'นัดหมาย', phase: 'intake' },
  { key: 'checkin', order: 2, label: 'รับรถเข้าซ่อม', phase: 'intake' },
  { key: 'damage_inspect', order: 3, label: 'ตรวจสอบความเสียหาย', phase: 'intake' },
  { key: 'estimating', order: 4, label: 'ประเมินราคา', phase: 'estimate' },
  { key: 'wait_customer_approve', order: 5, label: 'รอลูกค้าอนุมัติ', phase: 'estimate' },
  { key: 'wait_insurance_approve', order: 6, label: 'รอประกันอนุมัติ', phase: 'estimate' },
  { key: 'approved', order: 7, label: 'อนุมัติซ่อม', phase: 'estimate' },
  { key: 'wait_parts', order: 8, label: 'รออะไหล่', phase: 'body' },
  { key: 'disassembly', order: 9, label: 'ถอดชิ้นส่วน', phase: 'body' },
  { key: 'body_repair', order: 10, label: 'เคาะตัวถัง', phase: 'body' },
  { key: 'welding_pulling', order: 11, label: 'เชื่อมและดัดตัวถัง', phase: 'body' },
  { key: 'putty_prep', order: 12, label: 'โป๊วและเตรียมพื้นผิว', phase: 'paint' },
  { key: 'sanding', order: 13, label: 'ขัดพื้นผิว', phase: 'paint' },
  { key: 'primer', order: 14, label: 'พ่นสีรองพื้น', phase: 'paint' },
  { key: 'paint_mixing', order: 15, label: 'ผสมสี', phase: 'paint' },
  { key: 'base_coat', order: 16, label: 'พ่นสีจริง', phase: 'paint' },
  { key: 'clear_coat', order: 17, label: 'พ่นเคลียร์', phase: 'paint' },
  { key: 'baking', order: 18, label: 'อบสี', phase: 'paint' },
  { key: 'polishing', order: 19, label: 'ขัดเงา', phase: 'paint' },
  { key: 'reassembly', order: 20, label: 'ประกอบชิ้นส่วน', phase: 'assembly' },
  { key: 'qc_check', order: 21, label: 'ตรวจสอบคุณภาพ QC', phase: 'qc' },
  { key: 'rework', order: 22, label: 'แก้ไขงาน', phase: 'qc' },
  { key: 'washing', order: 23, label: 'ล้างทำความสะอาด', phase: 'delivery' },
  { key: 'ready_delivery', order: 24, label: 'พร้อมส่งมอบ', phase: 'delivery' },
  { key: 'delivered', order: 25, label: 'ส่งมอบรถ', phase: 'delivery' },
  { key: 'closed', order: 26, label: 'ปิดงาน', phase: 'delivery' },
];

export const WORKFLOW_TEMPLATES: Record<'body_paint' | 'engine' | 'maintenance', WorkflowStepKey[]> = {
  body_paint: WORKFLOW_STEPS.map((s) => s.key),
  engine: [
    'appointment',
    'checkin',
    'damage_inspect',
    'estimating',
    'wait_customer_approve',
    'approved',
    'wait_parts',
    'disassembly',
    'reassembly',
    'qc_check',
    'washing',
    'ready_delivery',
    'delivered',
    'closed',
  ],
  maintenance: [
    'appointment',
    'checkin',
    'estimating',
    'approved',
    'qc_check',
    'washing',
    'ready_delivery',
    'delivered',
    'closed',
  ],
};

export const CHECKIN_CHECKLIST_ITEMS: Array<{ key: string; label: string }> = [
  { key: 'front_bumper', label: 'กันชนหน้า' },
  { key: 'rear_bumper', label: 'กันชนหลัง' },
  { key: 'hood', label: 'ฝากระโปรงหน้า' },
  { key: 'trunk', label: 'ฝากระโปรงท้าย' },
  { key: 'roof', label: 'หลังคา' },
  { key: 'doors_4', label: 'ประตูทั้ง 4 บาน' },
  { key: 'fenders', label: 'บังโคลน' },
  { key: 'glass', label: 'กระจก' },
  { key: 'headlights', label: 'ไฟหน้า' },
  { key: 'taillights', label: 'ไฟท้าย' },
  { key: 'wheels_tires', label: 'ล้อและยาง' },
  { key: 'side_mirrors', label: 'กระจกมองข้าง' },
  { key: 'cabin', label: 'ห้องโดยสาร' },
  { key: 'seats', label: 'เบาะนั่ง' },
  { key: 'dashboard', label: 'แผงหน้าปัด' },
  { key: 'tools', label: 'เครื่องมือประจำรถ' },
  { key: 'spare_tire', label: 'ยางอะไหล่' },
  { key: 'car_keys', label: 'กุญแจรถ' },
  { key: 'valuables', label: 'ทรัพย์สินที่ลูกค้าฝากไว้' },
];

export const QC_BODY_PAINT_ITEMS = [
  { key: 'color_match', label: 'ตรวจสอบเฉดสี' },
  { key: 'gloss_level', label: 'ตรวจสอบความเงางาม' },
  { key: 'dust_nibs', label: 'ตรวจสอบรอยฝุ่น' },
  { key: 'paint_runs', label: 'ตรวจสอบสีไหล' },
  { key: 'orange_peel', label: 'ตรวจสอบผิวสี' },
  { key: 'scratches', label: 'ตรวจสอบรอยขีดข่วน' },
  { key: 'panel_gaps', label: 'ตรวจสอบระยะห่างระหว่างชิ้นส่วน' },
  { key: 'assembly', label: 'ตรวจสอบการประกอบ' },
  { key: 'door_alignment', label: 'ตรวจสอบการเปิดปิดประตู' },
  { key: 'related_accessories', label: 'ตรวจสอบอุปกรณ์ที่เกี่ยวข้อง' },
];

export const QC_MECHANICAL_ITEMS = [
  { key: 'engine_check', label: 'ตรวจสอบเครื่องยนต์' },
  { key: 'brake_system', label: 'ตรวจสอบระบบเบรก' },
  { key: 'electrical_system', label: 'ตรวจสอบระบบไฟ' },
  { key: 'fluid_leaks', label: 'ตรวจสอบการรั่วซึม' },
  { key: 'fluid_levels', label: 'ตรวจสอบของเหลว' },
  { key: 'job_scope', label: 'ตรวจสอบรายการซ่อมตามใบงาน' },
  { key: 'road_test', label: 'บันทึกผลทดลองขับ' },
];

export const APPOINTMENT_TYPE_LABELS: Record<AppointmentType, string> = {
  checkin_repair: 'นัดรับรถเข้าซ่อม',
  estimate: 'นัดประเมินราคา',
  inspection: 'นัดตรวจสภาพ',
  insurance_claim: 'นัดเคลมประกัน',
  painting: 'นัดทำสี',
  maintenance: 'นัดบำรุงรักษา',
  delivery: 'นัดส่งมอบรถ',
};

export const DAMAGE_TYPE_LABELS: Record<DamageType, string> = {
  scratch: 'รอยขีดข่วน',
  dent: 'รอยบุบ',
  paint_peel: 'สีถลอก',
  broken: 'แตกหัก',
  rust: 'สนิม',
  structural_bend: 'ตัวถังบิดเบี้ยว',
  repair_needed: 'ต้องซ่อม',
  replace_part: 'ต้องเปลี่ยนอะไหล่',
  repaint: 'ต้องพ่นสี',
};

export const PHOTO_CATEGORY_LABELS: Record<PhotoCategory, string> = {
  before_checkin: 'ภาพก่อนรับรถ',
  damage: 'ภาพความเสียหาย',
  insurance_claim: 'ภาพประกอบการเคลม',
  disassembly: 'ภาพขณะถอดอะไหล่',
  body_repair: 'ภาพงานเคาะตัวถัง',
  surface_prep: 'ภาพงานเตรียมพื้น',
  painting: 'ภาพงานพ่นสี',
  reassembly: 'ภาพงานประกอบ',
  qc: 'ภาพตรวจสอบ QC',
  after_repair: 'ภาพหลังซ่อม',
  delivery: 'ภาพส่งมอบรถ',
};

export const QUOTATION_CATEGORY_LABELS: Record<QuotationItemCategory, string> = {
  labor_engine: 'ค่าแรงซ่อมเครื่องยนต์',
  labor_body: 'ค่าแรงเคาะตัวถัง',
  labor_disassembly: 'ค่าแรงถอดประกอบ',
  labor_paint: 'ค่าแรงทำสี',
  parts: 'ค่าอะไหล่',
  paint_material: 'ค่าสี',
  consumables: 'ค่าวัสดุสิ้นเปลือง',
  subcontract: 'ค่าบริการภายนอก',
  other: 'ค่าใช้จ่ายอื่น ๆ',
};

export const CLAIM_STAGES: Array<{ key: ClaimStage; label: string }> = [
  { key: 'reported', label: 'แจ้งเคลม' },
  { key: 'doc_review', label: 'ตรวจสอบเอกสาร' },
  { key: 'estimate_sent', label: 'ส่งประเมินราคา' },
  { key: 'pending_approval', label: 'รออนุมัติ' },
  { key: 'approved', label: 'อนุมัติซ่อม' },
  { key: 'repairing', label: 'ดำเนินการซ่อม' },
  { key: 'billed', label: 'ส่งเอกสารวางบิล' },
  { key: 'awaiting_payment', label: 'รอรับเงิน' },
  { key: 'paid', label: 'รับเงินครบ' },
  { key: 'closed', label: 'ปิดเคลม' },
];

export const REPORT_CATALOG = [
  { id: 'r01', title: '1. รายงานรถรับเข้าซ่อม', category: 'การรับรถและงานซ่อม' },
  { id: 'r02', title: '2. รายงานรถที่อยู่ภายในอู่', category: 'การรับรถและงานซ่อม' },
  { id: 'r03', title: '3. รายงานรถส่งมอบ', category: 'การรับรถและงานซ่อม' },
  { id: 'r04', title: '4. รายงานงานค้าง', category: 'การรับรถและงานซ่อม' },
  { id: 'r05', title: '5. รายงานงานล่าช้า', category: 'การรับรถและงานซ่อม' },
  { id: 'r06', title: '6. รายงานงานซ่อมรายประเภท', category: 'การรับรถและงานซ่อม' },
  { id: 'r07', title: '7. รายงานงานเคาะตัวถังและทำสี', category: 'การรับรถและงานซ่อม' },
  { id: 'r08', title: '8. รายงานรายได้', category: 'บัญชีและการเงิน' },
  { id: 'r09', title: '9. รายงานค่าใช้จ่าย', category: 'บัญชีและการเงิน' },
  { id: 'r10', title: '10. รายงานกำไรขั้นต้น', category: 'บัญชีและการเงิน' },
  { id: 'r11', title: '11. รายงานต้นทุนต่อใบงาน', category: 'บัญชีและการเงิน' },
  { id: 'r12', title: '12. รายงานลูกหนี้', category: 'บัญชีและการเงิน' },
  { id: 'r13', title: '13. รายงานเจ้าหนี้', category: 'บัญชีและการเงิน' },
  { id: 'r14', title: '14. รายงานเคลมประกัน', category: 'ประกันภัย' },
  { id: 'r15', title: '15. รายงานยอดค้างรับบริษัทประกัน', category: 'ประกันภัย' },
  { id: 'r16', title: '16. รายงานสต๊อกคงเหลือ', category: 'คลังอะไหล่และจัดซื้อ' },
  { id: 'r17', title: '17. รายงานการเบิกอะไหล่', category: 'คลังอะไหล่และจัดซื้อ' },
  { id: 'r18', title: '18. รายงานอะไหล่ใกล้หมด', category: 'คลังอะไหล่และจัดซื้อ' },
  { id: 'r19', title: '19. รายงานจัดซื้อ', category: 'คลังอะไหล่และจัดซื้อ' },
  { id: 'r20', title: '20. รายงานผลงานช่าง', category: 'ประสิทธิภาพและคุณภาพ' },
  { id: 'r21', title: '21. รายงานประสิทธิภาพช่องซ่อม', category: 'ประสิทธิภาพและคุณภาพ' },
  { id: 'r22', title: '22. รายงาน QC', category: 'ประสิทธิภาพและคุณภาพ' },
  { id: 'r23', title: '23. รายงานงานรับประกัน', category: 'ประสิทธิภาพและคุณภาพ' },
  { id: 'r24', title: '24. รายงานความพึงพอใจลูกค้า', category: 'ประสิทธิภาพและคุณภาพ' },
  { id: 'r25', title: '25. รายงานเปรียบเทียบผลประกอบการแต่ละสาขา', category: 'ประสิทธิภาพและคุณภาพ' },
];

export function hasRolePermission(role: RoleKey, menu: MenuId, action: PermissionAction): boolean {
  if (role === 'super_admin' || role === 'owner' || role === 'manager') return true;
  if (role === 'customer') return menu === 'messages' && action === 'view';
  if (menu === 'user_guide') return action === 'view' || action === 'print';

  const matrix: Record<Exclude<RoleKey, 'super_admin' | 'owner' | 'manager' | 'customer'>, Partial<Record<MenuId, PermissionAction[]>>> = {
    service_advisor: {
      dashboard: ['view'],
      appointments: ['view', 'create', 'edit', 'print'],
      checkins: ['view', 'create', 'edit', 'print'],
      quotations: ['view', 'create', 'edit', 'print'],
      job_orders: ['view', 'create', 'edit', 'print'],
      workflow: ['view', 'edit'],
      deliveries: ['view', 'create', 'edit', 'print'],
      customers: ['view', 'create', 'edit'],
      vehicles: ['view', 'create', 'edit'],
      billing_docs: ['view', 'create', 'edit', 'print'],
      warranties: ['view', 'create', 'print'],
      messages: ['view', 'create'],
      reports: ['view', 'export'],
    },
    estimator: {
      dashboard: ['view'],
      appointments: ['view'],
      checkins: ['view'],
      quotations: ['view', 'create', 'edit', 'approve', 'export', 'print'],
      job_orders: ['view', 'create', 'edit', 'print'],
      workflow: ['view', 'edit'],
      insurance: ['view', 'create', 'edit'],
      customers: ['view'],
      vehicles: ['view'],
      inventory: ['view'],
      billing_docs: ['view', 'create', 'print'],
      reports: ['view', 'export'],
    },
    insurance_officer: {
      dashboard: ['view'],
      quotations: ['view', 'create', 'edit', 'print'],
      insurance: ['view', 'create', 'edit', 'approve', 'export', 'print'],
      job_orders: ['view'],
      workflow: ['view'],
      customers: ['view', 'create', 'edit'],
      vehicles: ['view', 'create', 'edit'],
      billing_docs: ['view', 'create', 'print'],
      accounting: ['view', 'create'],
      messages: ['view', 'create'],
      reports: ['view', 'export'],
    },
    mechanic: {
      dashboard: ['view'],
      job_orders: ['view', 'print'],
      workflow: ['view', 'edit'],
      technician_tasks: ['view', 'create', 'edit'],
      inventory: ['view'],
      equipment: ['view', 'edit'],
      messages: ['view'],
    },
    body_tech: {
      dashboard: ['view'],
      job_orders: ['view', 'print'],
      workflow: ['view', 'edit'],
      body_work: ['view', 'create', 'edit'],
      technician_tasks: ['view', 'create', 'edit'],
      inventory: ['view'],
      equipment: ['view', 'edit'],
      messages: ['view'],
    },
    painter: {
      dashboard: ['view'],
      job_orders: ['view', 'print'],
      workflow: ['view', 'edit'],
      paint_work: ['view', 'create', 'edit'],
      technician_tasks: ['view', 'create', 'edit'],
      inventory: ['view'],
      equipment: ['view', 'edit'],
      messages: ['view'],
    },
    qc_inspector: {
      dashboard: ['view'],
      job_orders: ['view'],
      workflow: ['view', 'edit', 'approve'],
      qc: ['view', 'create', 'edit', 'approve', 'print'],
      deliveries: ['view', 'create'],
      warranties: ['view', 'create'],
      reports: ['view', 'export'],
    },
    warehouse: {
      dashboard: ['view'],
      job_orders: ['view'],
      inventory: ['view', 'create', 'edit', 'export', 'print'],
      purchasing: ['view', 'create', 'edit'],
      suppliers: ['view'],
      equipment: ['view', 'edit'],
      reports: ['view', 'export'],
    },
    purchasing: {
      dashboard: ['view'],
      inventory: ['view'],
      purchasing: ['view', 'create', 'edit', 'approve', 'export', 'print'],
      suppliers: ['view', 'create', 'edit', 'export'],
      reports: ['view', 'export'],
    },
    accounting: {
      dashboard: ['view'],
      quotations: ['view', 'print'],
      insurance: ['view', 'edit', 'approve', 'export'],
      purchasing: ['view', 'approve'],
      suppliers: ['view'],
      billing_docs: ['view', 'create', 'edit', 'approve', 'export', 'print'],
      accounting: ['view', 'create', 'edit', 'approve', 'export', 'print'],
      reports: ['view', 'export', 'print'],
    },
  };

  const allowed = matrix[role]?.[menu];
  return Boolean(allowed?.includes(action));
}
