# AUTO GARAGE PRO – ระบบบริหารจัดการอู่ซ่อมและทำสีรถยนต์ครบวงจร

เว็บแอปพลิเคชันระดับองค์กรสำหรับบริหารจัดการอู่ซ่อมรถยนต์ เคาะตัวถัง พ่นสี และเคลมประกันภัยครบวงจร พัฒนาด้วย **React 19 + TypeScript + Tailwind CSS v4 + Express + Firebase (Auth, Cloud Firestore, Storage) + PWA**

## ความสามารถหลักของระบบ
- **24 เมนูหลัก + 14 บทบาทสิทธิ์ (RBAC)** บังคับสิทธิ์ทั้งในระดับ UI และ `firestore.rules` (Super Admin, Owner, Manager, Service Advisor, Estimator, Insurance Officer, Mechanic, Body Tech, Painter, QC Inspector, Warehouse, Purchasing, Accounting, Customer)
- **ขั้นตอนงานซ่อมและทำสี 26 ขั้นตอน**: นัดหมาย → รับรถเข้าซ่อม → ตรวจสภาพ (19 จุด + แผนผังความเสียหาย 5 มุมมอง) → ประเมินราคา → เคลมประกัน 10 ขั้นตอน → เคาะตัวถัง → ผสมสีและอบสี → ประกอบ → QC Gate (10+7 จุด) → ล้างทำความสะอาด → ส่งมอบพร้อมลายเซ็นดิจิทัล → ใบรับประกันงานซ่อม
- **คลังอะไหล่และจัดซื้อแบบถัวเฉลี่ยถ่วงน้ำหนัก (WAC)**: ตัดสต๊อกแบบ Atomic Transaction ป้องกันติดลบ และผูกต้นทุนเข้าใบสั่งซ่อมอัตโนมัติ
- **บัญชีและการเงิน (ความละเอียดสตางค์)**: ใบแจ้งหนี้, ใบกำกับภาษี, ใบวางบิล, ใบรับมัดจำ, ใบลดหนี้, รับชำระแบ่งจ่าย + ตรวจสอบสลิปโดยเจ้าหน้าที่, วิเคราะห์กำไรขั้นต้นต่อใบงาน
- **Dashboard & Report Center (25 รายงาน)**: กราฟวิเคราะห์แบบ Real-time, คลิกเจาะลึก (Drill-down), ส่งออก Excel / CSV และพิมพ์เอกสาร A4
- **Customer Portal & LINE OA**: ติดตามสถานะงานซ่อมผ่านลิงก์ Token ไม่เปิดเผยข้อมูลส่วนตัว (Non-PII) และส่ง LINE Flex Message ผ่าน Express Server Proxy

---

## การตั้งค่าและเริ่มต้นใช้งาน

### 1. ติดตั้ง Dependencies
```bash
npm install
```

### 2. ตั้งค่า Environment Variables (`.env`)
คัดลอก `.env.example` และตั้งค่าบน Server Secrets สำหรับ LINE Messaging API (ไม่เก็บ Secret ในฝั่ง Client เด็ดขาด):
- `LINE_CHANNEL_ACCESS_TOKEN`
- `LINE_CHANNEL_SECRET`
- `PORT=3000`

### 3. Firebase Configuration & Security Rules
- ไฟล์ตั้งค่า: `/firebase-applet-config.json`
- Schema Blueprint: `/firebase-blueprint.json`
- Firestore Rules: `/firestore.rules`
- Storage Rules: `/storage.rules`
- Composite Indexes: `/firestore.indexes.json`
- บัญชีผู้ดูแลระบบเริ่มต้น (Bootstrap Admin): `nnatthida642@gmail.com`

### 4. การทดสอบ (Unit Tests & Security Rules Check)
```bash
npx eslint DRAFT_firestore.rules firestore.rules
npx tsx firestore.rules.test.ts
npx tsx tests/garage.test.ts
```

### 5. รันเซิร์ฟเวอร์พัฒนาและ Build สำหรับ Production
```bash
# Development server (Express + Vite Middleware on port 3000)
npm run dev

# Production build & start
npm run build
npm start
```
