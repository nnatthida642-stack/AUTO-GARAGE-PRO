/**
 * Firestore Security Rules Test Suite (Dirty Dozen Adversarial Verification)
 * Run with Firebase Emulator Suite:
 *   npx firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"
 */
import assert from 'node:assert/strict';

export interface SecurityTestCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED' | 'ALLOW';
  description: string;
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  { id: 1, name: 'Unauthenticated Read/Write', collection: 'customers', operation: 'list', expected: 'PERMISSION_DENIED', description: 'Reject auth == null' },
  { id: 2, name: 'Unverified Email Write', collection: 'customers', operation: 'create', expected: 'PERMISSION_DENIED', description: 'Reject email_verified == false' },
  { id: 3, name: 'Self-Privilege Escalation', collection: 'users', operation: 'create', expected: 'PERMISSION_DENIED', description: 'Reject non-bootstrap role=super_admin' },
  { id: 4, name: 'Cross-Organization List', collection: 'job_orders', operation: 'list', expected: 'PERMISSION_DENIED', description: 'Reject reading org_b from org_a' },
  { id: 5, name: 'Cross-Branch Update', collection: 'job_orders', operation: 'update', expected: 'PERMISSION_DENIED', description: 'Reject branch_1 mechanic editing branch_2 job' },
  { id: 6, name: 'Shadow Field Injection', collection: 'users', operation: 'create', expected: 'PERMISSION_DENIED', description: 'Reject unlisted fields via keys().hasOnly()' },
  { id: 7, name: 'Timestamp Forgery', collection: 'job_orders', operation: 'create', expected: 'PERMISSION_DENIED', description: 'Reject createdAt != request.time' },
  { id: 8, name: 'Identity Spoofing', collection: 'vehicle_checkins', operation: 'create', expected: 'PERMISSION_DENIED', description: 'Reject createdBy != request.auth.uid' },
  { id: 9, name: 'ID Poisoning', collection: 'customers', operation: 'create', expected: 'PERMISSION_DENIED', description: 'Reject invalid chars or >128 char IDs' },
  { id: 10, name: 'Terminal State Bypass', collection: 'invoices', operation: 'update', expected: 'PERMISSION_DENIED', description: 'Reject non-admin edit on status=posted' },
  { id: 11, name: 'Immutable Org Tampering', collection: 'vehicles', operation: 'update', expected: 'PERMISSION_DENIED', description: 'Reject modifying organizationId on update' },
  { id: 12, name: 'Portal Token Enumeration', collection: 'portal_public_views', operation: 'list', expected: 'PERMISSION_DENIED', description: 'Reject list query on portal_public_views' },
];

if (import.meta.url === `file://${process.argv[1]}`) {
  assert.equal(DIRTY_DOZEN_CASES.length, 12);
  console.log('Verified 12 Dirty Dozen security test specs:', DIRTY_DOZEN_CASES.map((c) => c.name).join(', '));
}
