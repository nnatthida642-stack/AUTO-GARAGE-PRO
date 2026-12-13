import {
  collection,
  doc,
  FieldValue,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  DEFAULT_BRANCH_ID,
  DEFAULT_ORG_ID,
  WORKFLOW_STEPS,
} from '../lib/constants';
import {
  calcWorkflowProgress,
  compressImageFile,
  generateSecureToken,
  maskPlateForPortal,
  normalizeThaiSearch,
} from '../lib/formatters';
import type {
  AuditEnvelope,
  Branch,
  Customer,
  JobOrder,
  JobPhoto,
  Organization,
  PhotoCategory,
  PortalPublicView,
  Product,
  UserAccount,
  WorkflowStepKey,
} from '../types/garage';

function isPlainObject(obj: unknown): obj is Record<string, unknown> {
  if (obj === null || typeof obj !== 'object') return false;
  const proto = Object.getPrototypeOf(obj);
  return proto === Object.prototype || proto === null;
}

export function stripUndefined<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (
    isPlainObject(obj) &&
    !(obj instanceof Date) &&
    !(obj instanceof Timestamp) &&
    !(obj instanceof FieldValue)
  ) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return obj;
}

export function makeDocId(prefix = 'doc'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export async function listCollectionDocs<T extends AuditEnvelope>(
  collectionName: string,
  orgId: string,
  extraConstraints: QueryConstraint[] = [],
  maxDocs = 100,
): Promise<T[]> {
  try {
    const q = query(
      collection(db, collectionName),
      where('organizationId', '==', orgId),
      where('isDeleted', '==', false),
      ...extraConstraints,
      limit(maxDocs),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

export function subscribeCollectionDocs<T extends AuditEnvelope>(
  collectionName: string,
  orgId: string,
  onData: (rows: T[]) => void,
  onError?: (err: Error) => void,
  extraConstraints: QueryConstraint[] = [],
  maxDocs = 100,
): Unsubscribe {
  const q = query(
    collection(db, collectionName),
    where('organizationId', '==', orgId),
    where('isDeleted', '==', false),
    ...extraConstraints,
    limit(maxDocs),
  );

  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => ({ ...d.data(), id: d.id }) as T);
      onData(rows);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, collectionName);
    },
  );
}

export async function getCollectionDoc<T>(collectionName: string, docId: string): Promise<T | null> {
  const path = `${collectionName}/${docId}`;
  try {
    const snap = await getDoc(doc(db, collectionName, docId));
    if (!snap.exists()) return null;
    return { ...snap.data(), id: snap.id } as T;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createAuditDoc<T extends Record<string, unknown>>(
  collectionName: string,
  docId: string,
  orgId: string,
  branchId: string,
  userId: string,
  data: T,
  status = 'active',
): Promise<string> {
  const path = `${collectionName}/${docId}`;
  const safeOrgId = orgId || DEFAULT_ORG_ID;
  const safeBranchId = !branchId || branchId === 'all' ? DEFAULT_BRANCH_ID : branchId;
  try {
    const payload = stripUndefined({
      ...data,
      id: docId,
      organizationId: safeOrgId,
      branchId: safeBranchId,
      status,
      isDeleted: false,
      createdAt: serverTimestamp(),
      createdBy: userId,
      updatedAt: serverTimestamp(),
      updatedBy: userId,
    });
    await setDoc(doc(db, collectionName, docId), payload);
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAuditDoc(
  collectionName: string,
  docId: string,
  userId: string,
  updates: Record<string, unknown>,
): Promise<void> {
  const path = `${collectionName}/${docId}`;
  try {
    const payload = stripUndefined({
      ...updates,
      updatedAt: serverTimestamp(),
      updatedBy: userId,
    });
    await updateDoc(doc(db, collectionName, docId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function softDeleteAuditDoc(
  collectionName: string,
  docId: string,
  orgId: string,
  branchId: string,
  userId: string,
  reason = 'ลบรายการจากระบบ',
): Promise<void> {
  const path = `${collectionName}/${docId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, collectionName, docId), {
      isDeleted: true,
      updatedAt: serverTimestamp(),
      updatedBy: userId,
    });
    const auditId = makeDocId('aud');
    batch.set(doc(db, 'audit_logs', auditId), {
      id: auditId,
      organizationId: orgId,
      branchId,
      action: 'soft_delete',
      targetCollection: collectionName,
      targetId: docId,
      reason,
      status: 'recorded',
      isDeleted: false,
      createdAt: serverTimestamp(),
      createdBy: userId,
      updatedAt: serverTimestamp(),
      updatedBy: userId,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function writeAuditLog(
  orgId: string,
  branchId: string,
  userId: string,
  action: string,
  targetCollection: string,
  targetId: string,
  summary: string,
): Promise<void> {
  const auditId = makeDocId('aud');
  await createAuditDoc(
    'audit_logs',
    auditId,
    orgId,
    branchId,
    userId,
    { action, targetCollection, targetId, summary },
    'recorded',
  );
}

// Atomic document number generator preventing duplicate sequence numbers under concurrency
export async function generateDocumentNumber(
  orgId: string,
  branchId: string,
  userId: string,
  prefix: string,
): Promise<string> {
  const safeOrgId = orgId || DEFAULT_ORG_ID;
  const safeBranchId = !branchId || branchId === 'all' ? DEFAULT_BRANCH_ID : branchId;
  const now = new Date();
  const yyyymm = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const seqId = `${safeOrgId}_${prefix}_${yyyymm}`;
  const seqRef = doc(db, 'document_sequences', seqId);

  try {
    const nextNum = await runTransaction(db, async (tx) => {
      const snap = await tx.get(seqRef);
      if (!snap.exists()) {
        tx.set(seqRef, {
          id: seqId,
          organizationId: safeOrgId,
          branchId: safeBranchId,
          prefix,
          period: yyyymm,
          lastNumber: 1,
          status: 'active',
          isDeleted: false,
          createdAt: serverTimestamp(),
          createdBy: userId,
          updatedAt: serverTimestamp(),
          updatedBy: userId,
        });
        return 1;
      }
      const current = Number(snap.data().lastNumber || 0);
      const incremented = current + 1;
      tx.update(seqRef, {
        lastNumber: incremented,
        updatedAt: serverTimestamp(),
        updatedBy: userId,
      });
      return incremented;
    });

    return `${prefix}-${yyyymm}-${String(nextNum).padStart(4, '0')}`;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `document_sequences/${seqId}`);
  }
}

// Atomic Inventory Transaction with Weighted Average Cost (WAC) and non-negative stock guard
export async function executeStockMovement(params: {
  orgId: string;
  branchId: string;
  userId: string;
  productId: string;
  movementType: 'receive' | 'issue' | 'return' | 'adjust' | 'transfer' | 'write_off';
  quantity: number;
  unitCostSatang: number;
  jobId?: string;
  jobNumber?: string;
  poId?: string;
  referenceNo?: string;
  notes?: string;
}): Promise<{ balanceAfter: number; weightedAvgCostSatang: number }> {
  const { orgId, branchId, userId, productId, movementType, quantity, unitCostSatang } = params;
  if (quantity <= 0) {
    throw new Error('จำนวนสินค้าต้องมากกว่า 0');
  }

  const productRef = doc(db, 'products', productId);
  const movementId = makeDocId('mov');
  const movementRef = doc(db, 'stock_movements', movementId);

  try {
    return await runTransaction(db, async (tx) => {
      const prodSnap = await tx.get(productRef);
      if (!prodSnap.exists()) {
        throw new Error('ไม่พบข้อมูลสินค้าในระบบคลัง');
      }
      const prod = prodSnap.data() as Product;
      const oldQty = Number(prod.quantityOnHand || 0);
      const oldCost = Number(prod.costSatang || 0);

      let newQty = oldQty;
      let newCost = oldCost;
      let movementUnitCost = unitCostSatang || oldCost;

      if (movementType === 'receive' || movementType === 'return') {
        newQty = oldQty + quantity;
        if (movementType === 'receive' && newQty > 0) {
          const totalValue = oldQty * oldCost + quantity * unitCostSatang;
          newCost = Math.round(totalValue / newQty);
        }
      } else if (movementType === 'issue' || movementType === 'write_off' || movementType === 'transfer') {
        if (oldQty < quantity) {
          throw new Error(`สต๊อกคงเหลือไม่เพียงพอ (คงเหลือ ${oldQty} ${prod.unit})`);
        }
        newQty = oldQty - quantity;
        movementUnitCost = oldCost;
      } else if (movementType === 'adjust') {
        newQty = quantity;
        movementUnitCost = oldCost;
      }

      let jobSnapData: JobOrder | null = null;
      const jobRef = params.jobId ? doc(db, 'job_orders', params.jobId) : null;
      if (jobRef && (movementType === 'issue' || movementType === 'return')) {
        const jSnap = await tx.get(jobRef);
        if (jSnap.exists()) {
          jobSnapData = jSnap.data() as JobOrder;
        }
      }

      tx.update(productRef, {
        quantityOnHand: newQty,
        costSatang: newCost,
        updatedAt: serverTimestamp(),
        updatedBy: userId,
      });

      const totalCostSatang = Math.round(quantity * movementUnitCost);
      tx.set(
        movementRef,
        stripUndefined({
          id: movementId,
          organizationId: orgId,
          branchId,
          productId,
          itemCode: prod.itemCode,
          productName: prod.name,
          movementType,
          quantity,
          unitCostSatang: movementUnitCost,
          totalCostSatang,
          balanceAfter: newQty,
          jobId: params.jobId,
          jobNumber: params.jobNumber,
          poId: params.poId,
          referenceNo: params.referenceNo,
          notes: params.notes,
          status: 'posted',
          isDeleted: false,
          createdAt: serverTimestamp(),
          createdBy: userId,
          updatedAt: serverTimestamp(),
          updatedBy: userId,
        }),
      );

      if (jobRef && jobSnapData) {
        const currentPartsCost = Number(jobSnapData.partsCostSatang || 0);
        const delta = movementType === 'issue' ? totalCostSatang : -totalCostSatang;
        tx.update(jobRef, {
          partsCostSatang: Math.max(0, currentPartsCost + delta),
          updatedAt: serverTimestamp(),
          updatedBy: userId,
        });
      }

      return { balanceAfter: newQty, weightedAvgCostSatang: newCost };
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('สต๊อก') || error.message.includes('จำนวน'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `products/${productId}`);
  }
}

export async function transitionJobWorkflow(params: {
  job: JobOrder;
  nextStep: WorkflowStepKey;
  userId: string;
  userName: string;
  note?: string;
  bypassQcCheck?: boolean;
}): Promise<void> {
  const { job, nextStep, userId, userName, note, bypassQcCheck } = params;
  if ((nextStep === 'ready_delivery' || nextStep === 'delivered' || nextStep === 'closed') && !job.qcPassed && !bypassQcCheck) {
    throw new Error('ไม่สามารถเปลี่ยนเป็นพร้อมส่งมอบหรือปิดงานได้ หากรายการ QC ยังไม่ผ่านการตรวจสอบ');
  }

  const completed = Array.from(new Set([...(job.completedSteps || []), job.workflowStep, nextStep]));
  const progressPercent = calcWorkflowProgress(job.repairType, completed, nextStep);
  const newStatus = nextStep === 'closed' ? 'closed' : nextStep === 'delivered' ? 'delivered' : 'active';
  const stepLabel = WORKFLOW_STEPS.find((s) => s.key === nextStep)?.label ?? nextStep;

  try {
    const batch = writeBatch(db);
    const jobRef = doc(db, 'job_orders', job.id);
    batch.update(jobRef, {
      workflowStep: nextStep,
      completedSteps: completed,
      progressPercent,
      status: newStatus,
      updatedAt: serverTimestamp(),
      updatedBy: userId,
    });

    const histId = makeDocId('hist');
    batch.set(
      doc(db, 'job_status_history', histId),
      stripUndefined({
        id: histId,
        organizationId: job.organizationId,
        branchId: job.branchId,
        jobId: job.id,
        jobNumber: job.jobNumber,
        fromStep: job.workflowStep,
        toStep: nextStep,
        toStepLabel: stepLabel,
        changedByName: userName,
        notes: note || `เปลี่ยนสถานะเป็น ${stepLabel}`,
        status: 'recorded',
        isDeleted: false,
        createdAt: serverTimestamp(),
        createdBy: userId,
        updatedAt: serverTimestamp(),
        updatedBy: userId,
      }),
    );

    if (job.portalTokenId) {
      batch.set(
        doc(db, 'portal_public_views', job.portalTokenId),
        {
          id: job.portalTokenId,
          organizationId: job.organizationId,
          jobId: job.id,
          jobNumber: job.jobNumber,
          maskedPlate: maskPlateForPortal(job.plateNumber),
          vehicleSummary: job.vehicleSummary,
          workflowStatus: stepLabel,
          progressPercent,
          estimatedFinishDate: job.dueDate,
          revoked: false,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `job_orders/${job.id}`);
  }
}

export async function createOrRefreshPortalToken(params: {
  job: JobOrder;
  userId: string;
}): Promise<string> {
  const { job, userId } = params;
  const token = job.portalTokenId && job.portalTokenId.length >= 24 ? job.portalTokenId : generateSecureToken(32);
  const stepLabel = WORKFLOW_STEPS.find((s) => s.key === job.workflowStep)?.label ?? job.workflowStep;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'customer_portal_tokens', token), {
      id: token,
      organizationId: job.organizationId,
      branchId: job.branchId,
      jobId: job.id,
      jobNumber: job.jobNumber,
      customerId: job.customerId,
      revoked: false,
      status: 'active',
      isDeleted: false,
      createdAt: serverTimestamp(),
      createdBy: userId,
      updatedAt: serverTimestamp(),
      updatedBy: userId,
    });

    const publicView: PortalPublicView = {
      id: token,
      organizationId: job.organizationId,
      jobId: job.id,
      jobNumber: job.jobNumber,
      maskedPlate: maskPlateForPortal(job.plateNumber),
      vehicleSummary: job.vehicleSummary,
      workflowStatus: stepLabel,
      progressPercent: job.progressPercent,
      estimatedFinishDate: job.dueDate,
      revoked: false,
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'portal_public_views', token), stripUndefined(publicView));

    batch.update(doc(db, 'job_orders', job.id), {
      portalTokenId: token,
      updatedAt: serverTimestamp(),
      updatedBy: userId,
    });

    await batch.commit();
    return token;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `customer_portal_tokens/${token}`);
  }
}

export async function uploadGaragePhoto(params: {
  orgId: string;
  branchId: string;
  userId: string;
  userName: string;
  jobId: string;
  jobNumber: string;
  vehicleId: string;
  category: PhotoCategory;
  file: File;
  publishToPortal: boolean;
  caption?: string;
  onProgress?: (pct: number) => void;
}): Promise<JobPhoto> {
  const compressed = await compressImageFile(params.file);
  const photoId = makeDocId('pho');
  const storagePath = `orgs/${params.orgId}/${params.branchId}/${params.category}/${photoId}.jpg`;
  const storageRef = ref(storage, storagePath);

  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, compressed, { contentType: 'image/jpeg' });
    task.on(
      'state_changed',
      (snap) => {
        if (params.onProgress && snap.totalBytes > 0) {
          params.onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (err) => reject(err),
      () => resolve(),
    );
  });

  const imageUrl = await getDownloadURL(storageRef);
  const capturedAt = new Date().toISOString();

  await createAuditDoc(
    'job_photos',
    photoId,
    params.orgId,
    params.branchId,
    params.userId,
    {
      jobId: params.jobId,
      jobNumber: params.jobNumber,
      vehicleId: params.vehicleId,
      category: params.category,
      imageUrl,
      storagePath,
      capturedAt,
      capturedByName: params.userName,
      publishToPortal: params.publishToPortal,
      caption: params.caption || '',
    },
    'active',
  );

  return {
    id: photoId,
    organizationId: params.orgId,
    branchId: params.branchId,
    jobId: params.jobId,
    jobNumber: params.jobNumber,
    vehicleId: params.vehicleId,
    category: params.category,
    imageUrl,
    storagePath,
    capturedAt,
    capturedByName: params.userName,
    publishToPortal: params.publishToPortal,
    caption: params.caption || '',
    status: 'active',
    isDeleted: false,
    createdAt: capturedAt,
    createdBy: params.userId,
    updatedAt: capturedAt,
    updatedBy: params.userId,
  };
}

export async function checkDuplicateCustomer(orgId: string, phone: string, fullName: string): Promise<Customer | null> {
  try {
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    if (cleanPhone.length >= 9) {
      const q = query(
        collection(db, 'customers'),
        where('organizationId', '==', orgId),
        where('isDeleted', '==', false),
        where('phone', '==', phone.trim()),
        limit(1),
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        return { ...snap.docs[0].data(), id: snap.docs[0].id } as Customer;
      }
    }
    const norm = normalizeThaiSearch(fullName);
    if (norm.length >= 3) {
      const q2 = query(
        collection(db, 'customers'),
        where('organizationId', '==', orgId),
        where('isDeleted', '==', false),
        where('searchNormalized', '==', norm),
        limit(1),
      );
      const snap2 = await getDocs(q2);
      if (!snap2.empty) {
        return { ...snap2.docs[0].data(), id: snap2.docs[0].id } as Customer;
      }
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'customers');
  }
}

export async function ensureInitialBootstrap(firebaseUser: User): Promise<{
  userProfile: UserAccount;
  organization: Organization | null;
  branches: Branch[];
}> {
  const uid = firebaseUser.uid;
  const email = (firebaseUser.email || '').toLowerCase();
  const isOwnerEmail = email === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

  let userProfile = await getCollectionDoc<UserAccount>('users', uid);

  if (!userProfile) {
    const newProfile = {
      id: uid,
      organizationId: DEFAULT_ORG_ID,
      branchId: isOwnerEmail ? 'all' : DEFAULT_BRANCH_ID,
      email: email.slice(0, 160),
      displayName: (firebaseUser.displayName || email.split('@')[0] || 'ผู้ใช้งาน').slice(0, 160),
      photoURL: (firebaseUser.photoURL || '').slice(0, 1000),
      role: isOwnerEmail ? 'super_admin' : 'customer',
      status: 'active',
      isDeleted: false,
      createdAt: serverTimestamp(),
      createdBy: uid,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    };
    try {
      await setDoc(doc(db, 'users', uid), stripUndefined(newProfile));
      userProfile = await getCollectionDoc<UserAccount>('users', uid);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
    }
  } else if (
    isOwnerEmail &&
    (userProfile.role !== 'super_admin' || userProfile.status !== 'active' || userProfile.branchId !== 'all')
  ) {
    try {
      await updateDoc(doc(db, 'users', uid), {
        role: 'super_admin',
        status: 'active',
        branchId: 'all',
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
      userProfile = {
        ...userProfile,
        role: 'super_admin',
        status: 'active',
        branchId: 'all',
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  }

  const orgId = userProfile?.organizationId || DEFAULT_ORG_ID;
  let organization = await getCollectionDoc<Organization>('organizations', orgId);

  // Bootstrap initial system configuration ONLY (no fake customers/vehicles/transactions)
  if (!organization && isOwnerEmail) {
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'organizations', DEFAULT_ORG_ID), {
        id: DEFAULT_ORG_ID,
        name: 'AUTO GARAGE PRO ศูนย์ซ่อมตัวถังและสีมาตรฐาน',
        taxId: '',
        phone: '',
        email,
        address: '',
        vatRate: 7,
        currency: 'THB',
        timezone: 'Asia/Bangkok',
        dateCalendar: 'BE',
        status: 'active',
        isDeleted: false,
        createdAt: serverTimestamp(),
        createdBy: uid,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });

      batch.set(doc(db, 'branches', DEFAULT_BRANCH_ID), {
        id: DEFAULT_BRANCH_ID,
        organizationId: DEFAULT_ORG_ID,
        branchId: DEFAULT_BRANCH_ID,
        code: 'HQ-01',
        name: 'สาขาสำนักงานใหญ่',
        phone: '',
        address: '',
        taxBranchCode: '00000',
        dailyCapacity: 12,
        status: 'active',
        isDeleted: false,
        createdAt: serverTimestamp(),
        createdBy: uid,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });

      batch.set(doc(db, 'warehouses', 'wh_main'), {
        id: 'wh_main',
        organizationId: DEFAULT_ORG_ID,
        branchId: DEFAULT_BRANCH_ID,
        code: 'WH-MAIN',
        name: 'คลังอะไหล่และสีหลัก',
        status: 'active',
        isDeleted: false,
        createdAt: serverTimestamp(),
        createdBy: uid,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });

      batch.set(doc(db, 'repair_bays', 'bay_01'), {
        id: 'bay_01',
        organizationId: DEFAULT_ORG_ID,
        branchId: DEFAULT_BRANCH_ID,
        code: 'BAY-01',
        name: 'ช่องซ่อม 1 (เครื่องยนต์/ช่วงล่าง)',
        bayType: 'mechanical',
        status: 'active',
        isDeleted: false,
        createdAt: serverTimestamp(),
        createdBy: uid,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });

      batch.set(doc(db, 'repair_bays', 'bay_02'), {
        id: 'bay_02',
        organizationId: DEFAULT_ORG_ID,
        branchId: DEFAULT_BRANCH_ID,
        code: 'BAY-02',
        name: 'ช่องเคาะตัวถัง 1',
        bayType: 'body',
        status: 'active',
        isDeleted: false,
        createdAt: serverTimestamp(),
        createdBy: uid,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });

      batch.set(doc(db, 'paint_booths', 'booth_01'), {
        id: 'booth_01',
        organizationId: DEFAULT_ORG_ID,
        branchId: DEFAULT_BRANCH_ID,
        code: 'BOOTH-01',
        name: 'ห้องพ่น-อบสีมาตรฐาน 1',
        boothStatus: 'available',
        status: 'active',
        isDeleted: false,
        createdAt: serverTimestamp(),
        createdBy: uid,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });

      batch.set(doc(db, 'system_settings', 'default'), {
        id: 'default',
        organizationId: DEFAULT_ORG_ID,
        branchId: DEFAULT_BRANCH_ID,
        vatRate: 7,
        defaultWarrantyMonths: 6,
        dateCalendar: 'BE',
        timezone: 'Asia/Bangkok',
        docPrefixes: {
          checkin: 'CHK',
          quotation: 'QT',
          job: 'JOB',
          invoice: 'INV',
          receipt: 'REC',
          po: 'PO',
          claim: 'CLM',
          warranty: 'WAR',
        },
        documentFooterNote: 'ขอบคุณที่ใช้บริการ AUTO GARAGE PRO',
        status: 'active',
        isDeleted: false,
        createdAt: serverTimestamp(),
        createdBy: uid,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });

      await batch.commit();
      organization = await getCollectionDoc<Organization>('organizations', DEFAULT_ORG_ID);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${DEFAULT_ORG_ID}`);
    }
  }

  if (isOwnerEmail) {
    try {
      const { isDemoCleanupDone, clearDemoGarageData } = await import('./demoSeedService');
      const alreadyCleared = await isDemoCleanupDone(orgId);
      if (!alreadyCleared) {
        await clearDemoGarageData({
          userId: uid,
          orgId,
          branchId: DEFAULT_BRANCH_ID,
        });
      }
    } catch (cleanupErr) {
      console.warn('Initial demo cleanup skipped:', cleanupErr);
    }
  }

  let branches: Branch[] = [];
  if (userProfile && userProfile.role !== 'customer') {
    branches = (await listCollectionDocs<Branch>('branches', orgId, [], 30)).sort((a, b) =>
      (a.code || '').localeCompare(b.code || ''),
    );
  }

  return {
    userProfile: userProfile!,
    organization,
    branches,
  };
}
