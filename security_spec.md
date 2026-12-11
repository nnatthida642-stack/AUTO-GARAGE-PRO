# Security Specification & Payload-First TDD — AUTO GARAGE PRO

## 1. Core Data Invariants
1. **Organization & Branch Isolation**: Every operational document (`customers`, `vehicles`, `job_orders`, `invoices`, etc.) MUST carry `organizationId` and `branchId` matching the authenticated user's authorized scope, and `organizationId` is immutable after creation.
2. **No Self-Assigned Privileges**: A newly registered user cannot assign themselves `super_admin`, `owner`, `manager`, or staff roles in `users/{uid}` unless their verified Google email matches the bootstrapped owner email (`nnatthida642@gmail.com`) or an existing `super_admin`/`owner` performs the update.
3. **Strict Identity & Temporal Integrity**: `createdBy` must equal `request.auth.uid` on create, `updatedBy` must equal `request.auth.uid` on create/update, and `createdAt`/`updatedAt` must equal `request.time`.
4. **QC & Financial Terminal Locking**: Closed or cancelled `job_orders`, approved/posted `invoices`, `receipts`, `credit_notes`, and `stock_movements` cannot be arbitrarily deleted or altered by non-admin staff once finalized.
5. **PII & Internal Cost Isolation**: Customer PII (`customers`) and employee compensation (`employees`) require active staff/owner role in the same organization; public customer portal views (`portal_public_views/{tokenId}`) forbid `list` queries and contain zero raw PII or internal cost data.
6. **Zero-Blanket Reads & Bounded Strings**: Every `allow list` validates `resource.data.organizationId` against the caller's membership; all IDs match `^[a-zA-Z0-9_\-]+$` and all strings have explicit `.size()` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Read `customers` or write `job_orders` with `auth = null`.
2. **Unverified Email Write**: Signed-in user with `email_verified = false` attempting to create a `customers` document.
3. **Self-Privilege Escalation**: Authenticated user writing `users/{uid}` with `role: "super_admin"` when email is not bootstrapped admin.
4. **Cross-Organization Read/List**: User in `org_a` running `list` on `job_orders` with `organizationId == "org_b"`.
5. **Cross-Branch Modification**: Branch-scoped `mechanic` in `branch_1` attempting `update` on a `job_orders` document in `branch_2`.
6. **Shadow / Ghost Field Injection**: Sending valid `customers` fields plus an unlisted ghost field `isVipBypass: true` (blocked by `keys().hasOnly(...)`).
7. **Timestamp Forgery**: Creating a `job_orders` doc with client-forged `createdAt` not equal to `request.time`.
8. **Identity Spoofing**: Creating a `vehicle_checkins` doc with `createdBy` set to another user's `uid`.
9. **ID Poisoning**: Creating a document at `/customers/../../admin` or with a 500-char ID (blocked by `isValidId()`).
10. **Terminal State Bypass**: Non-admin user attempting to modify a `status: "closed"` `job_orders` or `status: "posted"` `invoices` document.
11. **Immutable Owner/Org Tampering**: Updating a `vehicles` document to change `organizationId` or `createdBy`.
12. **Portal Enumeration Attack**: Unauthenticated or unauthorized caller executing `list` on `portal_public_views` or `customer_portal_tokens`.
