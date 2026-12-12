import type { Timestamp } from 'firebase/firestore';

export type RoleKey =
  | 'super_admin'
  | 'owner'
  | 'manager'
  | 'service_advisor'
  | 'estimator'
  | 'insurance_officer'
  | 'mechanic'
  | 'body_tech'
  | 'painter'
  | 'qc_inspector'
  | 'warehouse'
  | 'purchasing'
  | 'accounting'
  | 'customer';

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export' | 'print';

export type MenuId =
  | 'dashboard'
  | 'appointments'
  | 'checkins'
  | 'quotations'
  | 'job_orders'
  | 'workflow'
  | 'body_work'
  | 'paint_work'
  | 'insurance'
  | 'technician_tasks'
  | 'qc'
  | 'deliveries'
  | 'customers'
  | 'vehicles'
  | 'inventory'
  | 'purchasing'
  | 'suppliers'
  | 'billing_docs'
  | 'accounting'
  | 'warranties'
  | 'employees'
  | 'equipment'
  | 'reports'
  | 'messages'
  | 'user_guide'
  | 'settings';

export type WorkflowStepKey =
  | 'appointment'
  | 'checkin'
  | 'damage_inspect'
  | 'estimating'
  | 'wait_customer_approve'
  | 'wait_insurance_approve'
  | 'approved'
  | 'wait_parts'
  | 'disassembly'
  | 'body_repair'
  | 'welding_pulling'
  | 'putty_prep'
  | 'sanding'
  | 'primer'
  | 'paint_mixing'
  | 'base_coat'
  | 'clear_coat'
  | 'baking'
  | 'polishing'
  | 'reassembly'
  | 'qc_check'
  | 'rework'
  | 'washing'
  | 'ready_delivery'
  | 'delivered'
  | 'closed';

export interface AuditEnvelope {
  id: string;
  organizationId: string;
  branchId: string;
  status: string;
  isDeleted: boolean;
  createdAt: Timestamp | unknown;
  createdBy: string;
  updatedAt: Timestamp | unknown;
  updatedBy: string;
  searchNormalized?: string;
  notes?: string;
}

export interface Organization extends Omit<AuditEnvelope, 'branchId'> {
  name: string;
  taxId?: string;
  phone?: string;
  email?: string;
  address?: string;
  logoUrl?: string;
  vatRate: number;
  currency: 'THB';
  timezone: 'Asia/Bangkok';
  dateCalendar: 'BE' | 'AD';
}

export interface Branch extends AuditEnvelope {
  code: string;
  name: string;
  phone: string;
  address: string;
  taxBranchCode: string;
  dailyCapacity: number;
}

export interface UserAccount extends AuditEnvelope {
  email: string;
  displayName: string;
  photoURL?: string;
  role: RoleKey;
  status: 'active' | 'pending' | 'suspended';
}

export interface Employee extends AuditEnvelope {
  userId?: string;
  employeeCode: string;
  fullName: string;
  department: string;
  position: string;
  specialty: string;
  role: RoleKey;
  phone: string;
  hourlyRateSatang: number;
  commissionPercent: number;
  workStatus: 'available' | 'busy' | 'off_duty';
}

export interface Customer extends AuditEnvelope {
  customerCode: string;
  customerType: 'individual' | 'corporate';
  fullName: string;
  companyName?: string;
  phone: string;
  lineUserId?: string;
  email?: string;
  address?: string;
  taxId?: string;
  taxBranch?: string;
  photoURL?: string;
  totalSpentSatang: number;
  outstandingBalanceSatang: number;
  notificationConsent: boolean;
}

export type VehicleCategory = 'sedan' | 'pickup' | 'van' | 'truck' | 'ev' | 'suv';
export type FuelType = 'gasoline' | 'diesel' | 'hybrid' | 'ev' | 'lpg';

export interface Vehicle extends AuditEnvelope {
  vehicleCode: string;
  customerId: string;
  customerName: string;
  plateNumber: string;
  province: string;
  brand: string;
  model: string;
  subModel?: string;
  year: number;
  colorName: string;
  paintCode?: string;
  vin?: string;
  engineNumber?: string;
  engineType?: string;
  vehicleCategory: VehicleCategory;
  fuelType: FuelType;
  mileage: number;
  mileageHistory?: Array<{ mileage: number; recordedAt: string; note?: string }>;
  insuranceCompanyId?: string;
  insuranceCompanyName?: string;
  policyNumber?: string;
  policyExpiry?: string;
  photoUrl?: string;
}

export type AppointmentType =
  | 'checkin_repair'
  | 'estimate'
  | 'inspection'
  | 'insurance_claim'
  | 'painting'
  | 'maintenance'
  | 'delivery';

export interface Appointment extends AuditEnvelope {
  appointmentCode: string;
  customerId: string;
  customerName: string;
  vehicleId: string;
  plateNumber: string;
  appointmentType: AppointmentType;
  scheduledDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  durationMinutes: number;
  bayId: string;
  bayName: string;
  assigneeId?: string;
  assigneeName?: string;
  description: string;
}

export interface CheckinChecklistItem {
  key: string;
  label: string;
  condition: 'normal' | 'damaged' | 'missing' | 'na';
  note?: string;
}

export interface VehicleCheckin extends AuditEnvelope {
  checkinNumber: string;
  checkinAt: string;
  customerId: string;
  customerName: string;
  vehicleId: string;
  plateNumber: string;
  vehicleSummary: string;
  mileage: number;
  fuelLevel: 'E' | '1/4' | '1/2' | '3/4' | 'F';
  symptoms: string;
  damageSummary: string;
  repairCategory: 'engine' | 'body_paint' | 'maintenance' | 'electrical' | 'other';
  paymentType: 'cash' | 'insurance';
  advisorId: string;
  advisorName: string;
  expectedFinishDate: string;
  urgency: 'normal' | 'high' | 'urgent';
  parkingBay: string;
  checklist: CheckinChecklistItem[];
  customerValuables?: string;
  customerSignature?: string;
  staffSignature?: string;
  portalTokenId?: string;
}

export type DamageView = 'top' | 'front' | 'rear' | 'left' | 'right';
export type DamageType =
  | 'scratch'
  | 'dent'
  | 'paint_peel'
  | 'broken'
  | 'rust'
  | 'structural_bend'
  | 'repair_needed'
  | 'replace_part'
  | 'repaint';

export interface DamageMarker {
  id: string;
  view: DamageView;
  xPercent: number;
  yPercent: number;
  damageType: DamageType;
  severity: 'low' | 'medium' | 'high' | 'critical';
  estimatedCostSatang: number;
  photoUrl?: string;
  note: string;
  phase: 'before' | 'after';
}

export interface DamageReport extends AuditEnvelope {
  jobId?: string;
  checkinId?: string;
  vehicleId: string;
  plateNumber: string;
  markers: DamageMarker[];
}

export type PhotoCategory =
  | 'before_checkin'
  | 'damage'
  | 'insurance_claim'
  | 'disassembly'
  | 'body_repair'
  | 'surface_prep'
  | 'painting'
  | 'reassembly'
  | 'qc'
  | 'after_repair'
  | 'delivery';

export interface JobPhoto extends AuditEnvelope {
  jobId: string;
  jobNumber: string;
  vehicleId: string;
  category: PhotoCategory;
  imageUrl: string;
  storagePath: string;
  capturedAt: string;
  capturedByName: string;
  publishToPortal: boolean;
  caption?: string;
}

export type QuotationItemCategory =
  | 'labor_engine'
  | 'labor_body'
  | 'labor_disassembly'
  | 'labor_paint'
  | 'parts'
  | 'paint_material'
  | 'consumables'
  | 'subcontract'
  | 'other';

export interface QuotationItem {
  id: string;
  code: string;
  category: QuotationItemCategory;
  description: string;
  qty: number;
  unit: string;
  costSatang: number;
  unitPriceSatang: number;
  discountSatang: number;
  vatExempt: boolean;
  lineTotalSatang: number;
}

export interface Quotation extends AuditEnvelope {
  quotationNumber: string;
  revision: number;
  customerId: string;
  customerName: string;
  vehicleId: string;
  plateNumber: string;
  vehicleSummary: string;
  checkinId?: string;
  claimId?: string;
  items: QuotationItem[];
  vatRate: number;
  subtotalSatang: number;
  discountSatang: number;
  vatSatang: number;
  grandTotalSatang: number;
  totalCostSatang: number;
  validUntil: string;
  approvedAt?: string;
  approvedByCustomer?: string;
  customerSignature?: string;
  convertedJobId?: string;
}

export type ClaimStage =
  | 'reported'
  | 'doc_review'
  | 'estimate_sent'
  | 'pending_approval'
  | 'approved'
  | 'repairing'
  | 'billed'
  | 'awaiting_payment'
  | 'paid'
  | 'closed';

export interface InsuranceCompany extends AuditEnvelope {
  code: string;
  name: string;
  contactName: string;
  phone: string;
  creditDays: number;
}

export interface InsuranceClaim extends AuditEnvelope {
  claimNumber: string;
  policyNumber: string;
  insuranceCompanyId: string;
  insuranceCompanyName: string;
  insuranceType: 'class_1' | 'class_2_plus' | 'class_3_plus' | 'class_3' | 'compulsory';
  incidentDate: string;
  reportedDate: string;
  surveyorName?: string;
  officerName?: string;
  coordinatorPhone?: string;
  accidentDetails: string;
  coverageLimitSatang: number;
  deductibleSatang: number;
  estimatedSatang: number;
  approvedSatang: number;
  customerExcessSatang: number;
  billedSatang: number;
  receivableSatang: number;
  paidSatang: number;
  paidDate?: string;
  customerId: string;
  customerName: string;
  vehicleId: string;
  plateNumber: string;
  jobId?: string;
  stage: ClaimStage;
  supplementalAmountSatang?: number;
  documentUrls?: string[];
}

export interface JobOrder extends AuditEnvelope {
  jobNumber: string;
  checkinId?: string;
  quotationId?: string;
  claimId?: string;
  customerId: string;
  customerName: string;
  vehicleId: string;
  plateNumber: string;
  vehicleSummary: string;
  repairType: 'engine' | 'body_paint' | 'maintenance' | 'insurance';
  urgency: 'normal' | 'high' | 'urgent';
  workflowStep: WorkflowStepKey;
  completedSteps: WorkflowStepKey[];
  progressPercent: number;
  startDate: string;
  dueDate: string;
  leadTechnicianId?: string;
  leadTechnicianName?: string;
  bayId?: string;
  bayName?: string;
  standardHours: number;
  actualHours: number;
  estimatedRevenueSatang: number;
  actualRevenueSatang: number;
  estimatedCostSatang: number;
  partsCostSatang: number;
  paintCostSatang: number;
  laborCostSatang: number;
  subcontractCostSatang: number;
  reworkCostSatang: number;
  qcPassed: boolean;
  isRework?: boolean;
  parentJobId?: string;
  portalTokenId?: string;
  repairSummary: string;
}

export interface JobTask extends AuditEnvelope {
  jobId: string;
  jobNumber: string;
  plateNumber: string;
  title: string;
  department: 'mechanic' | 'body_tech' | 'painter' | 'qc';
  assigneeId: string;
  assigneeName: string;
  taskState: 'assigned' | 'accepted' | 'in_progress' | 'paused' | 'review' | 'completed' | 'issue';
  standardMinutes: number;
  actualMinutes: number;
  startedAtMs?: number;
  hourlyRateSatang: number;
  commissionSatang: number;
  issueNote?: string;
}

export interface PaintFormula extends AuditEnvelope {
  brand: string;
  model: string;
  paintCode: string;
  colorName: string;
  paintBrand: string;
  paintType: 'solid' | 'metallic' | 'pearl' | 'matte';
  primerMix: string;
  baseMix: string;
  clearCoatMix: string;
  thinnerRatio: string;
  hardenerRatio: string;
  costPerLiterSatang: number;
}

export interface PaintUsage extends AuditEnvelope {
  jobId: string;
  jobNumber: string;
  plateNumber: string;
  paintCode: string;
  colorName: string;
  panelsPainted: string;
  primerMl: number;
  baseMl: number;
  clearMl: number;
  thinnerMl: number;
  hardenerMl: number;
  materialCostSatang: number;
  mixerName: string;
  painterName: string;
  boothId: string;
  boothName: string;
  shadeCheckResult: 'pass' | 'adjust' | 'pending';
}

export interface PaintBooth extends AuditEnvelope {
  code: string;
  name: string;
  boothStatus: 'available' | 'occupied' | 'baking' | 'maintenance';
  currentJobId?: string;
  currentPlate?: string;
  bookedUntil?: string;
}

export interface Product extends AuditEnvelope {
  itemCode: string;
  partNumber: string;
  barcode?: string;
  name: string;
  category:
    | 'spare_part'
    | 'car_paint'
    | 'engine_oil'
    | 'lubricant'
    | 'paint_supply'
    | 'sandpaper'
    | 'repair_tool'
    | 'consumable'
    | 'equipment';
  brand: string;
  compatibleModels?: string;
  unit: string;
  costSatang: number;
  sellPriceSatang: number;
  minStock: number;
  maxStock: number;
  reorderPoint: number;
  warehouseId: string;
  binLocation: string;
  supplierId?: string;
  supplierName?: string;
  quantityOnHand: number;
  reservedQty: number;
}

export interface StockMovement extends AuditEnvelope {
  productId: string;
  itemCode: string;
  productName: string;
  movementType: 'receive' | 'issue' | 'return' | 'adjust' | 'transfer' | 'write_off';
  quantity: number;
  unitCostSatang: number;
  totalCostSatang: number;
  balanceAfter: number;
  jobId?: string;
  jobNumber?: string;
  poId?: string;
  referenceNo?: string;
}

export interface Supplier extends AuditEnvelope {
  supplierCode: string;
  name: string;
  contactName: string;
  phone: string;
  address: string;
  taxId?: string;
  creditDays: number;
  bankInfo?: string;
  avgDeliveryDays: number;
  rating: number;
  totalPurchasedSatang: number;
}

export interface PurchaseOrder extends AuditEnvelope {
  poNumber: string;
  prNumber?: string;
  supplierId: string;
  supplierName: string;
  expectedDate: string;
  items: Array<{
    productId: string;
    itemCode: string;
    productName: string;
    qtyOrdered: number;
    qtyReceived: number;
    unitCostSatang: number;
    linkedJobId?: string;
  }>;
  totalAmountSatang: number;
  poStatus: 'draft' | 'rfq' | 'approved' | 'ordered' | 'partial_received' | 'received' | 'cancelled';
}

export interface QCInspection extends AuditEnvelope {
  jobId: string;
  jobNumber: string;
  plateNumber: string;
  inspectionType: 'body_paint' | 'mechanical';
  inspectorId: string;
  inspectorName: string;
  items: Array<{
    key: string;
    label: string;
    result: 'pass' | 'fail' | 'na';
    note?: string;
  }>;
  overallPassed: boolean;
  roadTestNote?: string;
  inspectorSignature?: string;
}

export interface VehicleDelivery extends AuditEnvelope {
  deliveryNumber: string;
  jobId: string;
  jobNumber: string;
  customerId: string;
  customerName: string;
  vehicleId: string;
  plateNumber: string;
  deliveryAt: string;
  mileageOut: number;
  deliveredByName: string;
  receivedByName: string;
  paymentCleared: boolean;
  insuranceCreditApproved: boolean;
  customerSignature?: string;
  satisfactionScore: number;
  feedbackComment?: string;
  warrantyMonths: number;
}

export interface Warranty extends AuditEnvelope {
  warrantyNumber: string;
  jobId: string;
  jobNumber: string;
  customerId: string;
  customerName: string;
  vehicleId: string;
  plateNumber: string;
  workCategory: string;
  startDate: string;
  expiryDate: string;
  coverageTerms: string;
  claimCount: number;
}

export type BillingDocType =
  | 'cash_bill'
  | 'receipt'
  | 'tax_invoice'
  | 'receipt_tax_invoice'
  | 'invoice'
  | 'billing_note'
  | 'deposit'
  | 'credit_note';

export interface BillingLineItem {
  id: string;
  code?: string;
  description: string;
  qty: number;
  unit: string;
  unitPriceSatang: number;
  discountSatang?: number;
  totalSatang: number;
}

export interface Invoice extends AuditEnvelope {
  invoiceNumber: string;
  bookNumber?: string;
  docType: BillingDocType;
  docDate?: string;
  jobId?: string;
  jobNumber?: string;
  customerId: string;
  customerName: string;
  customerAddress?: string;
  customerTaxId?: string;
  customerBranchType?: 'hq' | 'branch';
  customerBranchCode?: string;
  vehicleId?: string;
  plateNumber?: string;
  vehicleSummary?: string;
  insuranceCompanyId?: string;
  issuerName?: string;
  issuerAddress?: string;
  issuerPhone?: string;
  issuerTaxId?: string;
  vatMode?: 'none' | 'exclude' | 'include';
  items?: BillingLineItem[];
  discountSatang?: number;
  subtotalSatang: number;
  vatRate: number;
  vatSatang: number;
  grandTotalSatang: number;
  paidSatang: number;
  balanceDueSatang: number;
  dueDate: string;
  paymentMethod?: 'cash' | 'transfer' | 'qr' | 'credit_card' | 'cheque' | 'credit';
  paymentStatus: 'unpaid' | 'partial' | 'paid' | 'voided';
}

export interface PaymentRecord extends AuditEnvelope {
  receiptNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  jobId?: string;
  payerType: 'customer' | 'insurance';
  payerName: string;
  method: 'cash' | 'transfer' | 'qr' | 'credit_card' | 'cheque' | 'credit' | 'insurance';
  amountSatang: number;
  paidAt: string;
  slipUrl?: string;
  verifiedByStaff: boolean;
  verifiedByName?: string;
}

export interface ExpenseRecord extends AuditEnvelope {
  voucherNumber: string;
  category: string;
  payee: string;
  amountSatang: number;
  expenseDate: string;
  jobId?: string;
  description: string;
}

export interface ToolEquipment extends AuditEnvelope {
  assetCode: string;
  name: string;
  category: 'lift' | 'frame_puller' | 'welder' | 'compressor' | 'paint_booth' | 'baking_lamp' | 'scanner' | 'hand_tool';
  machineStatus: 'operational' | 'in_use' | 'maintenance' | 'broken';
  borrowedBy?: string;
  lastMaintenanceDate?: string;
  nextPmDate: string;
}

export interface NotificationItem extends AuditEnvelope {
  targetUserId: string;
  category: string;
  title: string;
  body: string;
  linkMenu?: MenuId;
  referenceId?: string;
  isRead: boolean;
}

export interface PortalPublicView {
  id: string;
  organizationId: string;
  jobId: string;
  jobNumber: string;
  maskedPlate: string;
  vehicleSummary: string;
  workflowStatus: string;
  progressPercent: number;
  estimatedFinishDate?: string;
  publicPhotos?: Array<{ url: string; category: string; capturedAt: string }>;
  quotationSummary?: {
    quotationNumber: string;
    grandTotalSatang: number;
    status: string;
  };
  revoked: boolean;
  updatedAt: Timestamp | unknown;
}
