import assert from 'node:assert/strict';
import {
  calcJobProfitability,
  calcQuotationTotals,
  calcWorkflowProgress,
  formatTHB,
  formatThaiBillDate,
  fromSatang,
  maskPlateForPortal,
  normalizeThaiSearch,
  toSatang,
  toThaiBahtText,
} from '../src/lib/formatters';
import { REPORT_CATALOG, SIDEBAR_MENUS, WORKFLOW_STEPS, hasRolePermission } from '../src/lib/constants';
import { buildIOSMobileConfigXml, normalizeSafeAppUrl } from '../src/lib/iosMobileConfig';

console.log('Running AUTO GARAGE PRO domain & calculation tests...');

// 1. Satang integer precision (no IEEE-754 drift)
assert.equal(toSatang(19.99), 1999);
assert.equal(fromSatang(1999), 19.99);
assert.equal(toSatang(1000.55) + toSatang(200.45), 120100);
assert.ok(formatTHB(120100).includes('1,201.00'));

// 2. Quotation totals & VAT calculation
const quote = calcQuotationTotals(
  [
    { qty: 2, unitPriceSatang: toSatang(1500), discountSatang: toSatang(200), costSatang: toSatang(800), vatExempt: false },
    { qty: 1, unitPriceSatang: toSatang(1000), discountSatang: 0, costSatang: toSatang(500), vatExempt: true },
  ],
  7,
  toSatang(100),
);
// Taxable net = 2800, exempt = 1000, subtotal = 3800, after header discount = 3700
assert.equal(quote.subtotalSatang, 380000);
assert.equal(quote.totalCostSatang, 210000);
assert.ok(quote.vatSatang > 0 && quote.grandTotalSatang > 370000);

// 3. Job profitability math
const prof = calcJobProfitability({
  revenueBeforeVatSatang: toSatang(20000),
  partsCostSatang: toSatang(5000),
  paintCostSatang: toSatang(2500),
  laborCostSatang: toSatang(2500),
  subcontractCostSatang: 0,
  reworkCostSatang: 0,
});
assert.equal(prof.directCostSatang, toSatang(10000));
assert.equal(prof.grossProfitSatang, toSatang(10000));
assert.equal(prof.grossMarginPercent, 50);

// 4. 26-step Workflow & Progress Calculation
assert.equal(WORKFLOW_STEPS.length, 26);
assert.equal(calcWorkflowProgress('body_paint', ['checkin', 'damage_inspect'], 'closed'), 100);
assert.ok(calcWorkflowProgress('maintenance', ['appointment', 'checkin', 'estimating'], 'estimating') > 20);

// 5. Portal masking & Thai search normalization
assert.equal(maskPlateForPortal('กข 1234'), 'กข **34');
assert.equal(normalizeThaiSearch(' กข-1234 ', 'โตโยต้า  แคมรี่'), 'กข 1234 โตโยต้า แคมรี่');

// 6. RBAC Matrix, 26 Sidebar Menus & 25 Reports completeness
assert.equal(SIDEBAR_MENUS.length, 26);
assert.equal(REPORT_CATALOG.length, 25);
assert.equal(hasRolePermission('super_admin', 'settings', 'approve'), true);
assert.equal(hasRolePermission('accounting', 'billing_docs', 'create'), true);
assert.equal(hasRolePermission('mechanic', 'user_guide', 'view'), true);
assert.equal(hasRolePermission('mechanic', 'accounting', 'approve'), false);
assert.equal(hasRolePermission('qc_inspector', 'qc', 'approve'), true);
assert.equal(hasRolePermission('customer', 'job_orders', 'edit'), false);

// 7. Thai bill date & Baht text formatting
assert.equal(formatThaiBillDate('2026-12-02', 'BE'), '2 ธ.ค. 69');
assert.equal(toThaiBahtText(250000), 'สองพันห้าร้อยบาทถ้วน');
assert.equal(toThaiBahtText(107050), 'หนึ่งพันเจ็ดสิบบาทห้าสิบสตางค์');

// 8. Apple iOS .mobileconfig Web Clip generator
assert.equal(normalizeSafeAppUrl('javascript:alert(1)'), 'https://localhost:3000/');
assert.equal(normalizeSafeAppUrl('https://auto-garage-prosystem.netlify.app/foo'), 'https://auto-garage-prosystem.netlify.app/');
const plist = buildIOSMobileConfigXml({
  appUrl: 'https://auto-garage-prosystem.netlify.app/',
  appName: 'AUTO GARAGE PRO',
  iconBase64: 'AQID',
});
assert.ok(plist.includes('com.apple.webClip.managed'));
assert.ok(plist.includes('<string>https://auto-garage-prosystem.netlify.app/</string>'));
assert.ok(plist.includes('<data>AQID</data>'));

console.log('All AUTO GARAGE PRO unit tests PASSED.');
