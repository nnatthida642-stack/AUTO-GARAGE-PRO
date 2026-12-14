import React, { useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import {
  Package, ShoppingCart, Truck, Plus, QrCode, ArrowDownUp, AlertTriangle, CheckCircle2, Edit3, Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useFirestoreCollection } from '../hooks/useFirestoreCollection';
import { DEFAULT_BRANCH_ID, DEFAULT_ORG_ID } from '../lib/constants';
import { formatTHB, formatThaiDate, fromSatang, normalizeThaiSearch, toSatang, todayBangkokISO } from '../lib/formatters';
import {
  createAuditDoc,
  executeStockMovement,
  generateDocumentNumber,
  makeDocId,
  softDeleteAuditDoc,
  updateAuditDoc,
} from '../services/firestoreService';
import type { JobOrder, Product, PurchaseOrder, StockMovement, Supplier } from '../types/garage';
import { EmptyState, ErrorState, LoadingState } from '../components/common/StateViews';
import { QRScannerModal } from '../components/common/QRTools';

type SupplyMode = 'inventory' | 'purchasing' | 'suppliers';

const PRODUCT_CATEGORIES: Array<{ value: Product['category']; label: string }> = [
  { value: 'spare_part', label: 'อะไหล่รถยนต์' },
  { value: 'car_paint', label: 'สีพ่นรถยนต์' },
  { value: 'engine_oil', label: 'น้ำมันเครื่อง' },
  { value: 'lubricant', label: 'สารหล่อลื่น' },
  { value: 'paint_supply', label: 'วัสดุพ่นสี (ทินเนอร์/แลคเกอร์)' },
  { value: 'sandpaper', label: 'กระดาษทราย/วัสดุขัด' },
  { value: 'repair_tool', label: 'อุปกรณ์งานซ่อม' },
  { value: 'consumable', label: 'วัสดุสิ้นเปลือง' },
  { value: 'equipment', label: 'อุปกรณ์ประกอบ' },
];

export const InventoryPurchasingModule: React.FC<{ mode: SupplyMode }> = ({ mode }) => {
  const { userProfile, activeBranchId, settings, can } = useAuth();
  const orgId = userProfile?.organizationId || DEFAULT_ORG_ID;
  const branchId = !activeBranchId || activeBranchId === 'all' ? DEFAULT_BRANCH_ID : activeBranchId;
  const calendar = settings?.dateCalendar || 'BE';

  const productsState = useFirestoreCollection<Product>('products', { realtime: true });
  const movementsState = useFirestoreCollection<StockMovement>('stock_movements', { realtime: true });
  const suppliersState = useFirestoreCollection<Supplier>('suppliers', { realtime: true });
  const poState = useFirestoreCollection<PurchaseOrder>('purchase_orders', { realtime: true });
  const jobsState = useFirestoreCollection<JobOrder>('job_orders');

  const [search, setSearch] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Product modal
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [savingProd, setSavingProd] = useState(false);
  const [prodForm, setProdForm] = useState({
    partNumber: '',
    barcode: '',
    name: '',
    category: 'spare_part' as Product['category'],
    brand: '',
    compatibleModels: '',
    unit: 'ชิ้น',
    costBaht: 0,
    sellPriceBaht: 0,
    minStock: 2,
    maxStock: 50,
    reorderPoint: 5,
    binLocation: 'A1-01',
    supplierId: '',
    initialQty: 0,
  });

  // Stock Movement modal
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [savingMove, setSavingMove] = useState(false);
  const [moveForm, setMoveForm] = useState({
    productId: '',
    movementType: 'issue' as StockMovement['movementType'],
    quantity: 1,
    unitCostBaht: 0,
    jobId: '',
    referenceNo: '',
    notes: '',
  });

  // Supplier modal
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [editingSupId, setEditingSupId] = useState<string | null>(null);
  const [savingSup, setSavingSup] = useState(false);
  const [supForm, setSupForm] = useState({
    name: '',
    contactName: '',
    phone: '',
    address: '',
    taxId: '',
    creditDays: 30,
    avgDeliveryDays: 2,
    rating: 5,
  });

  // PO modal
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [editingPOId, setEditingPOId] = useState<string | null>(null);
  const [savingPO, setSavingPO] = useState(false);
  const [receivingPOId, setReceivingPOId] = useState<string | null>(null);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poExpectedDate, setPoExpectedDate] = useState(todayBangkokISO());
  const [poItems, setPoItems] = useState<Array<{ productId: string; qtyOrdered: number; unitCostBaht: number; linkedJobId: string }>>([
    { productId: '', qtyOrdered: 1, unitCostBaht: 0, linkedJobId: '' },
  ]);

  const lowStockProducts = useMemo(
    () => productsState.data.filter((p) => Number(p.quantityOnHand || 0) <= Number(p.reorderPoint || 0)),
    [productsState.data],
  );

  const openNewProduct = () => {
    setEditingProdId(null);
    setProdForm({
      partNumber: '',
      barcode: '',
      name: '',
      category: 'spare_part',
      brand: '',
      compatibleModels: '',
      unit: 'ชิ้น',
      costBaht: 0,
      sellPriceBaht: 0,
      minStock: 2,
      maxStock: 50,
      reorderPoint: 5,
      binLocation: 'A1-01',
      supplierId: '',
      initialQty: 0,
    });
    setProdModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProdId(p.id);
    setProdForm({
      partNumber: p.partNumber || '',
      barcode: p.barcode || '',
      name: p.name,
      category: p.category,
      brand: p.brand || '',
      compatibleModels: p.compatibleModels || '',
      unit: p.unit || 'ชิ้น',
      costBaht: fromSatang(p.costSatang || 0),
      sellPriceBaht: fromSatang(p.sellPriceSatang || 0),
      minStock: Number(p.minStock || 0),
      maxStock: Number(p.maxStock || 0),
      reorderPoint: Number(p.reorderPoint || 0),
      binLocation: p.binLocation || 'A1-01',
      supplierId: p.supplierId || '',
      initialQty: 0,
    });
    setProdModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingProd) return;

    if (!editingProdId) {
      const normName = normalizeThaiSearch(prodForm.name);
      const normPart = prodForm.partNumber.trim().toLowerCase();
      const normBarcode = prodForm.barcode.trim().toLowerCase();
      const dupProd = productsState.data.find(
        (p) =>
          (normName && normalizeThaiSearch(p.name) === normName) ||
          (normPart && (p.partNumber || '').trim().toLowerCase() === normPart) ||
          (normBarcode && (p.barcode || '').trim().toLowerCase() === normBarcode),
      );
      if (dupProd) {
        const confirmDup = await Swal.fire({
          icon: 'warning',
          title: 'พบสินค้าที่มีชื่อหรือรหัสซ้ำกันในคลัง',
          text: `${dupProd.itemCode} · ${dupProd.name} (คงเหลือ ${dupProd.quantityOnHand} ${dupProd.unit}) ต้องการเพิ่มซ้ำใช่หรือไม่?`,
          showCancelButton: true,
          confirmButtonText: 'บันทึกเพิ่ม',
          cancelButtonText: 'ยกเลิก',
        });
        if (!confirmDup.isConfirmed) return;
      }
    }

    setSavingProd(true);
    try {
      const sup = suppliersState.data.find((s) => s.id === prodForm.supplierId);
      const costSatang = toSatang(prodForm.costBaht);

      if (editingProdId) {
        const existing = productsState.data.find((p) => p.id === editingProdId);
        await updateAuditDoc('products', editingProdId, userProfile.id, {
          partNumber: prodForm.partNumber || existing?.partNumber || existing?.itemCode || '',
          barcode: prodForm.barcode || existing?.barcode || existing?.itemCode || '',
          name: prodForm.name,
          category: prodForm.category,
          brand: prodForm.brand || '-',
          compatibleModels: prodForm.compatibleModels,
          unit: prodForm.unit,
          costSatang,
          sellPriceSatang: toSatang(prodForm.sellPriceBaht),
          minStock: Number(prodForm.minStock || 0),
          maxStock: Number(prodForm.maxStock || 0),
          reorderPoint: Number(prodForm.reorderPoint || 0),
          binLocation: prodForm.binLocation,
          supplierId: sup?.id || '',
          supplierName: sup?.name || '',
          searchNormalized: normalizeThaiSearch(
            existing?.itemCode || '',
            prodForm.partNumber,
            prodForm.barcode,
            prodForm.name,
            prodForm.brand,
          ),
        });
        setProdModalOpen(false);
        setEditingProdId(null);
        await Swal.fire({ icon: 'success', title: 'แก้ไขข้อมูลสินค้าสำเร็จ', timer: 1400, showConfirmButton: false });
      } else {
        const prodId = makeDocId('prd');
        const itemCode = await generateDocumentNumber(orgId, branchId, userProfile.id, 'SKU');

        await createAuditDoc(
          'products',
          prodId,
          orgId,
          branchId,
          userProfile.id,
          {
            itemCode,
            partNumber: prodForm.partNumber || itemCode,
            barcode: prodForm.barcode || itemCode,
            name: prodForm.name,
            category: prodForm.category,
            brand: prodForm.brand || '-',
            compatibleModels: prodForm.compatibleModels,
            unit: prodForm.unit,
            costSatang,
            sellPriceSatang: toSatang(prodForm.sellPriceBaht),
            minStock: Number(prodForm.minStock || 0),
            maxStock: Number(prodForm.maxStock || 0),
            reorderPoint: Number(prodForm.reorderPoint || 0),
            warehouseId: 'wh_main',
            binLocation: prodForm.binLocation,
            supplierId: sup?.id || '',
            supplierName: sup?.name || '',
            quantityOnHand: 0,
            reservedQty: 0,
            searchNormalized: normalizeThaiSearch(itemCode, prodForm.partNumber, prodForm.barcode, prodForm.name, prodForm.brand),
          },
          'active',
        );

        if (prodForm.initialQty > 0) {
          await executeStockMovement({
            orgId,
            branchId,
            userId: userProfile.id,
            productId: prodId,
            movementType: 'receive',
            quantity: Number(prodForm.initialQty),
            unitCostSatang: costSatang,
            referenceNo: 'OPENING',
            notes: 'ยอดยกมาเริ่มต้น',
          });
        }

        setProdModalOpen(false);
        await Swal.fire({ icon: 'success', title: 'เพิ่มสินค้าในคลังสำเร็จ', timer: 1400, showConfirmButton: false });
      }
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'บันทึกข้อมูลสินค้าไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setSavingProd(false);
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบสินค้า ${p.name}?`,
      text: `รหัส ${p.itemCode} · ระบบจะซ่อนรายการนี้และบันทึกประวัติการลบ (Audit Log)`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบสินค้า',
      cancelButtonText: 'ยกเลิก',
    });
    if (!confirm.isConfirmed) return;
    try {
      await softDeleteAuditDoc('products', p.id, orgId, branchId, userProfile.id, `ลบสินค้า ${p.itemCode}`);
      await Swal.fire({ icon: 'success', title: 'ลบสินค้าเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ลบสินค้าไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  const handleExecuteMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || !moveForm.productId || savingMove) return;
    const job = jobsState.data.find((j) => j.id === moveForm.jobId);
    setSavingMove(true);
    try {
      const res = await executeStockMovement({
        orgId,
        branchId,
        userId: userProfile.id,
        productId: moveForm.productId,
        movementType: moveForm.movementType,
        quantity: Number(moveForm.quantity),
        unitCostSatang: toSatang(moveForm.unitCostBaht),
        jobId: job?.id,
        jobNumber: job?.jobNumber,
        referenceNo: moveForm.referenceNo,
        notes: moveForm.notes,
      });
      setMoveModalOpen(false);
      await Swal.fire({
        icon: 'success',
        title: 'บันทึกรายการเคลื่อนไหวคลังสำเร็จ',
        text: `คงเหลือล่าสุด ${res.balanceAfter} · ต้นทุนเฉลี่ย ${formatTHB(res.weightedAvgCostSatang)}`,
      });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ไม่สามารถตัดสต๊อกได้',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setSavingMove(false);
    }
  };

  const openNewSupplier = () => {
    setEditingSupId(null);
    setSupForm({
      name: '',
      contactName: '',
      phone: '',
      address: '',
      taxId: '',
      creditDays: 30,
      avgDeliveryDays: 2,
      rating: 5,
    });
    setSupModalOpen(true);
  };

  const openEditSupplier = (s: Supplier) => {
    setEditingSupId(s.id);
    setSupForm({
      name: s.name,
      contactName: s.contactName || '',
      phone: s.phone || '',
      address: s.address || '',
      taxId: s.taxId || '',
      creditDays: Number(s.creditDays || 0),
      avgDeliveryDays: Number(s.avgDeliveryDays || 1),
      rating: Number(s.rating || 5),
    });
    setSupModalOpen(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingSup) return;

    if (!editingSupId) {
      const normName = normalizeThaiSearch(supForm.name);
      const normPhone = supForm.phone.replace(/\D/g, '');
      const dupSup = suppliersState.data.find(
        (s) =>
          (normName && normalizeThaiSearch(s.name) === normName) ||
          (normPhone.length >= 9 && (s.phone || '').replace(/\D/g, '') === normPhone),
      );
      if (dupSup) {
        const confirmDup = await Swal.fire({
          icon: 'warning',
          title: 'พบข้อมูลผู้จำหน่ายที่อาจซ้ำกัน',
          text: `${dupSup.supplierCode} · ${dupSup.name} (${dupSup.phone}) ต้องการเพิ่มซ้ำใช่หรือไม่?`,
          showCancelButton: true,
          confirmButtonText: 'บันทึกเพิ่ม',
          cancelButtonText: 'ยกเลิก',
        });
        if (!confirmDup.isConfirmed) return;
      }
    }

    setSavingSup(true);
    try {
      if (editingSupId) {
        const existing = suppliersState.data.find((s) => s.id === editingSupId);
        await updateAuditDoc('suppliers', editingSupId, userProfile.id, {
          name: supForm.name,
          contactName: supForm.contactName,
          phone: supForm.phone,
          address: supForm.address,
          taxId: supForm.taxId,
          creditDays: Number(supForm.creditDays || 0),
          avgDeliveryDays: Number(supForm.avgDeliveryDays || 1),
          rating: Number(supForm.rating || 5),
          searchNormalized: normalizeThaiSearch(
            existing?.supplierCode || '',
            supForm.name,
            supForm.contactName,
            supForm.phone,
          ),
        });
        setSupModalOpen(false);
        setEditingSupId(null);
        await Swal.fire({ icon: 'success', title: 'แก้ไขข้อมูลผู้จำหน่ายสำเร็จ', timer: 1400, showConfirmButton: false });
      } else {
        const supId = makeDocId('sup');
        const supplierCode = await generateDocumentNumber(orgId, branchId, userProfile.id, 'SUP');
        await createAuditDoc(
          'suppliers',
          supId,
          orgId,
          branchId,
          userProfile.id,
          {
            supplierCode,
            name: supForm.name,
            contactName: supForm.contactName,
            phone: supForm.phone,
            address: supForm.address,
            taxId: supForm.taxId,
            creditDays: Number(supForm.creditDays || 0),
            avgDeliveryDays: Number(supForm.avgDeliveryDays || 1),
            rating: Number(supForm.rating || 5),
            totalPurchasedSatang: 0,
            searchNormalized: normalizeThaiSearch(supplierCode, supForm.name, supForm.contactName, supForm.phone),
          },
          'active',
        );
        setSupModalOpen(false);
        await Swal.fire({ icon: 'success', title: 'เพิ่มผู้จำหน่ายสำเร็จ', timer: 1400, showConfirmButton: false });
      }
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'บันทึกผู้จำหน่ายไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setSavingSup(false);
    }
  };

  const handleDeleteSupplier = async (s: Supplier) => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบผู้จำหน่าย ${s.name}?`,
      text: 'ระบบจะซ่อนรายการนี้และบันทึกประวัติการลบ (Audit Log)',
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบผู้จำหน่าย',
      cancelButtonText: 'ยกเลิก',
    });
    if (!confirm.isConfirmed) return;
    try {
      await softDeleteAuditDoc('suppliers', s.id, orgId, branchId, userProfile.id, `ลบผู้จำหน่าย ${s.supplierCode}`);
      await Swal.fire({ icon: 'success', title: 'ลบผู้จำหน่ายเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ลบผู้จำหน่ายไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  const openNewPO = () => {
    setEditingPOId(null);
    setPoSupplierId(suppliersState.data[0]?.id || '');
    setPoExpectedDate(todayBangkokISO());
    setPoItems([{ productId: '', qtyOrdered: 1, unitCostBaht: 0, linkedJobId: '' }]);
    setPoModalOpen(true);
  };

  const openEditPO = (po: PurchaseOrder) => {
    setEditingPOId(po.id);
    setPoSupplierId(po.supplierId);
    setPoExpectedDate(po.expectedDate || todayBangkokISO());
    setPoItems(
      po.items.length > 0
        ? po.items.map((it) => ({
            productId: it.productId,
            qtyOrdered: it.qtyOrdered,
            unitCostBaht: fromSatang(it.unitCostSatang || 0),
            linkedJobId: it.linkedJobId || '',
          }))
        : [{ productId: '', qtyOrdered: 1, unitCostBaht: 0, linkedJobId: '' }],
    );
    setPoModalOpen(true);
  };

  const handleSavePO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || savingPO) return;
    const sup = suppliersState.data.find((s) => s.id === poSupplierId);
    if (!sup) {
      await Swal.fire({ icon: 'warning', title: 'กรุณาเลือกผู้จำหน่าย' });
      return;
    }
    const items = poItems
      .filter((i) => i.productId && i.qtyOrdered > 0)
      .map((i) => {
        const p = productsState.data.find((pr) => pr.id === i.productId);
        return {
          productId: i.productId,
          itemCode: p?.itemCode || '',
          productName: p?.name || '',
          qtyOrdered: Number(i.qtyOrdered),
          qtyReceived: 0,
          unitCostSatang: toSatang(i.unitCostBaht),
          linkedJobId: i.linkedJobId || undefined,
        };
      });

    if (items.length === 0) {
      await Swal.fire({ icon: 'warning', title: 'กรุณาเพิ่มรายการสินค้าอย่างน้อย 1 รายการ' });
      return;
    }

    if (!editingPOId) {
      const dupPO = poState.data.find(
        (p) => p.supplierId === sup.id && p.expectedDate === poExpectedDate && p.poStatus !== 'received',
      );
      if (dupPO) {
        const confirmDup = await Swal.fire({
          icon: 'warning',
          title: 'พบใบสั่งซื้อค้างรับของผู้จำหน่ายนี้ในวันเดียวกัน',
          text: `${dupPO.poNumber} · ${dupPO.supplierName} ต้องการออกใบสั่งซื้อเพิ่มอีกใบหรือไม่?`,
          showCancelButton: true,
          confirmButtonText: 'ออกใบสั่งซื้อเพิ่ม',
          cancelButtonText: 'ยกเลิก',
        });
        if (!confirmDup.isConfirmed) return;
      }
    }

    setSavingPO(true);
    try {
      const totalAmountSatang = items.reduce((s, it) => s + it.qtyOrdered * it.unitCostSatang, 0);
      if (editingPOId) {
        await updateAuditDoc('purchase_orders', editingPOId, userProfile.id, {
          supplierId: sup.id,
          supplierName: sup.name,
          expectedDate: poExpectedDate,
          items,
          totalAmountSatang,
        });
        setPoModalOpen(false);
        setEditingPOId(null);
        await Swal.fire({ icon: 'success', title: 'แก้ไขใบสั่งซื้อ (PO) สำเร็จ', timer: 1400, showConfirmButton: false });
      } else {
        const poId = makeDocId('po');
        const poNumber = await generateDocumentNumber(orgId, branchId, userProfile.id, 'PO');

        await createAuditDoc(
          'purchase_orders',
          poId,
          orgId,
          branchId,
          userProfile.id,
          {
            poNumber,
            supplierId: sup.id,
            supplierName: sup.name,
            expectedDate: poExpectedDate,
            items,
            totalAmountSatang,
            poStatus: 'ordered',
          },
          'active',
        );
        setPoModalOpen(false);
        await Swal.fire({ icon: 'success', title: 'ออกใบสั่งซื้อ (PO) สำเร็จ', text: `เลขที่ ${poNumber}` });
      }
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'บันทึกใบสั่งซื้อไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setSavingPO(false);
    }
  };

  const handleDeletePO = async (po: PurchaseOrder) => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบใบสั่งซื้อ ${po.poNumber}?`,
      text: `${po.supplierName} · ยอด ${formatTHB(po.totalAmountSatang)}`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบใบสั่งซื้อ',
      cancelButtonText: 'ยกเลิก',
    });
    if (!confirm.isConfirmed) return;
    try {
      await softDeleteAuditDoc('purchase_orders', po.id, orgId, branchId, userProfile.id, `ลบใบสั่งซื้อ ${po.poNumber}`);
      await Swal.fire({ icon: 'success', title: 'ลบใบสั่งซื้อเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ลบใบสั่งซื้อไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    }
  };

  const handleReceivePO = async (po: PurchaseOrder) => {
    if (!userProfile || receivingPOId) return;
    const confirm = await Swal.fire({
      icon: 'question',
      title: `ยืนยันรับสินค้าเข้าคลังตามใบ ${po.poNumber}?`,
      text: 'ระบบจะอัปเดตสต๊อกคงเหลือและคำนวณต้นทุนเฉลี่ย (WAC) อัตโนมัติ',
      showCancelButton: true,
      confirmButtonText: 'รับสินค้าเข้าคลัง',
      cancelButtonText: 'ยกเลิก',
    });
    if (!confirm.isConfirmed) return;

    setReceivingPOId(po.id);
    try {
      for (const item of po.items) {
        const remaining = item.qtyOrdered - item.qtyReceived;
        if (remaining > 0) {
          await executeStockMovement({
            orgId,
            branchId,
            userId: userProfile.id,
            productId: item.productId,
            movementType: 'receive',
            quantity: remaining,
            unitCostSatang: item.unitCostSatang,
            poId: po.id,
            referenceNo: po.poNumber,
            notes: `รับสินค้าจาก PO ${po.poNumber}`,
          });
        }
      }

      const updatedItems = po.items.map((it) => ({ ...it, qtyReceived: it.qtyOrdered }));
      await updateAuditDoc('purchase_orders', po.id, userProfile.id, {
        items: updatedItems,
        poStatus: 'received',
        status: 'closed',
      });

      await createAuditDoc(
        'goods_receipts',
        makeDocId('gr'),
        orgId,
        branchId,
        userProfile.id,
        {
          poId: po.id,
          poNumber: po.poNumber,
          supplierId: po.supplierId,
          supplierName: po.supplierName,
          receivedDate: todayBangkokISO(),
          totalAmountSatang: po.totalAmountSatang,
        },
        'received',
      );

      const sup = suppliersState.data.find((s) => s.id === po.supplierId);
      if (sup) {
        await updateAuditDoc('suppliers', sup.id, userProfile.id, {
          totalPurchasedSatang: Number(sup.totalPurchasedSatang || 0) + po.totalAmountSatang,
        });
      }

      await Swal.fire({ icon: 'success', title: 'รับสินค้าเข้าคลังครบถ้วนแล้ว' });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'รับสินค้าเข้าคลังไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setReceivingPOId(null);
    }
  };

  if (productsState.loading || poState.loading || suppliersState.loading) {
    return <LoadingState />;
  }
  if (productsState.error || poState.error || suppliersState.error) {
    return <ErrorState message={productsState.error || poState.error || suppliersState.error || 'เกิดข้อผิดพลาด'} />;
  }

  // ---------------- INVENTORY VIEW ----------------
  if (mode === 'inventory') {
    const filtered = productsState.data.filter((p) => {
      if (!search.trim()) return true;
      return normalizeThaiSearch(p.itemCode, p.partNumber, p.barcode, p.name, p.brand).includes(normalizeThaiSearch(search));
    });

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">คลังอะไหล่ สี และวัสดุสิ้นเปลือง</h2>
            <p className="text-xs text-slate-500">คำนวณต้นทุนเฉลี่ยถ่วงน้ำหนัก (WAC) และเชื่อมโยงต้นทุนเข้าใบสั่งซ่อมอัตโนมัติ</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหารหัส / บาร์โค้ด / ชื่ออะไหล่..."
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            />
            <button
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
            >
              <QrCode className="h-4 w-4 text-[#2563EB]" /> สแกนบาร์โค้ด
            </button>
            {can('inventory', 'create') && (
              <>
                <button
                  onClick={() => {
                    setMoveForm({
                      productId: productsState.data[0]?.id || '',
                      movementType: 'issue',
                      quantity: 1,
                      unitCostBaht: fromSatang(productsState.data[0]?.costSatang || 0),
                      jobId: '',
                      referenceNo: '',
                      notes: '',
                    });
                    setMoveModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#2563EB] text-[#2563EB] px-3 py-2 text-xs font-medium"
                >
                  <ArrowDownUp className="h-4 w-4" /> รับเข้า / เบิกจ่าย
                </button>
                <button
                  onClick={openNewProduct}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Plus className="h-4 w-4" /> เพิ่มสินค้าใหม่
                </button>
              </>
            )}
          </div>
        </div>

        {lowStockProducts.length > 0 && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#D97706] mb-1">
              <AlertTriangle className="h-4 w-4" />
              แจ้งเตือนสินค้าถึงจุดสั่งซื้อซ้ำ ({lowStockProducts.length} รายการ)
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300">
              {lowStockProducts.map((p) => `${p.name} (เหลือ ${p.quantityOnHand} ${p.unit})`).join(' · ')}
            </div>
          </div>
        )}

        {filtered.length === 0 ? (
          <EmptyState
            title="ยังไม่มีรายการสินค้าในคลัง"
            description="เพิ่มทะเบียนอะไหล่ สีพ่นรถยนต์ และวัสดุสิ้นเปลือง เพื่อรองรับการรับเข้า เบิกใช้เข้าใบสั่งซ่อม และติดตามสต๊อกคงเหลือ"
            actionLabel={can('inventory', 'create') ? 'เพิ่มสินค้าใหม่' : undefined}
            onAction={openNewProduct}
          />
        ) : (
          <div className="overflow-x-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4 text-left font-semibold">รหัส / พาร์ทนัมเบอร์</th>
                  <th className="py-3 px-4 text-left font-semibold">ชื่อสินค้า / ยี่ห้อ</th>
                  <th className="py-3 px-4 text-left font-semibold">ตำแหน่งจัดเก็บ</th>
                  <th className="py-3 px-4 text-right font-semibold">ต้นทุนเฉลี่ย (WAC)</th>
                  <th className="py-3 px-4 text-right font-semibold">ราคาขาย</th>
                  <th className="py-3 px-4 text-right font-semibold">คงเหลือ</th>
                  <th className="py-3 px-4 text-right font-semibold">ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((p) => {
                  const isLow = p.quantityOnHand <= p.reorderPoint;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-[#2563EB]">{p.itemCode}</div>
                        <div className="text-[11px] text-slate-500">{p.partNumber}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium">{p.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {PRODUCT_CATEGORIES.find((c) => c.value === p.category)?.label} · {p.brand}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500">{p.binLocation}</td>
                      <td className="py-3 px-4 text-right tabular-nums">{formatTHB(p.costSatang)}</td>
                      <td className="py-3 px-4 text-right tabular-nums">{formatTHB(p.sellPriceSatang)}</td>
                      <td className={`py-3 px-4 text-right tabular-nums font-bold ${isLow ? 'text-[#EF4444]' : 'text-[#22C55E]'}`}>
                        {p.quantityOnHand} {p.unit}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => {
                              setMoveForm({
                                productId: p.id,
                                movementType: 'issue',
                                quantity: 1,
                                unitCostBaht: fromSatang(p.costSatang),
                                jobId: '',
                                referenceNo: '',
                                notes: '',
                              });
                              setMoveModalOpen(true);
                            }}
                            className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] hover:border-[#2563EB]"
                          >
                            เบิก/รับ
                          </button>
                          {can('inventory', 'edit') && (
                            <button
                              type="button"
                              onClick={() => openEditProduct(p)}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#2563EB] hover:text-[#2563EB]"
                            >
                              <Edit3 className="h-3 w-3" /> แก้ไข
                            </button>
                          )}
                          {can('inventory', 'delete') && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteProduct(p)}
                              className="inline-flex items-center gap-1 rounded border border-red-200 dark:border-red-900/50 px-2 py-1 text-[11px] font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                            >
                              <Trash2 className="h-3 w-3" /> ลบ
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Stock Card Ledger */}
        {movementsState.data.length > 0 && (
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Package className="h-4 w-4 text-[#2563EB]" />
              ประวัติเคลื่อนไหวคลังล่าสุด (Stock Card)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 text-left">วันที่</th>
                    <th className="py-2 text-left">รายการสินค้า</th>
                    <th className="py-2 text-left">ประเภท</th>
                    <th className="py-2 text-right">จำนวน</th>
                    <th className="py-2 text-right">คงเหลือหลังทำรายการ</th>
                    <th className="py-2 text-left pl-4">อ้างอิงใบงาน / PO</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {movementsState.data.slice(0, 15).map((m) => (
                    <tr key={m.id}>
                      <td className="py-2 text-slate-500">{formatThaiDate(m.createdAt as string, calendar, true)}</td>
                      <td className="py-2 font-medium">{m.productName}</td>
                      <td className="py-2">
                        <span className={m.movementType === 'receive' || m.movementType === 'return' ? 'text-[#22C55E]' : 'text-[#F59E0B]'}>
                          {m.movementType === 'receive' ? 'รับเข้า' : m.movementType === 'issue' ? 'เบิกใช้' : m.movementType === 'return' ? 'รับคืน' : m.movementType}
                        </span>
                      </td>
                      <td className="py-2 text-right tabular-nums">{m.quantity}</td>
                      <td className="py-2 text-right tabular-nums font-semibold">{m.balanceAfter}</td>
                      <td className="py-2 pl-4 text-slate-500">{m.jobNumber || m.referenceNo || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Create / Edit Product Modal */}
        {prodModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
            <form onSubmit={handleSaveProduct} className="w-full max-w-xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 my-auto">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">{editingProdId ? 'แก้ไขข้อมูลสินค้า / อะไหล่' : 'เพิ่มสินค้า / อะไหล่ใหม่'}</h3>
                <button type="button" onClick={() => setProdModalOpen(false)} className="text-xs text-slate-500">ปิด</button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="sm:col-span-2">
                  <label className="block font-medium mb-1">ชื่ออะไหล่ / สี / สินค้า *</label>
                  <input required value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">หมวดหมู่</label>
                  <select value={prodForm.category} onChange={(e) => setProdForm({ ...prodForm, category: e.target.value as Product['category'] })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    {PRODUCT_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Part Number / รหัสผู้ผลิต</label>
                  <input value={prodForm.partNumber} onChange={(e) => setProdForm({ ...prodForm, partNumber: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">ยี่ห้อ</label>
                  <input value={prodForm.brand} onChange={(e) => setProdForm({ ...prodForm, brand: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">หน่วยนับ</label>
                  <input required value={prodForm.unit} onChange={(e) => setProdForm({ ...prodForm, unit: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">ราคาทุน{editingProdId ? ' (บาท)' : 'เริ่มต้น (บาท)'}</label>
                  <input type="number" step="0.01" min={0} value={prodForm.costBaht} onChange={(e) => setProdForm({ ...prodForm, costBaht: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
                </div>
                <div>
                  <label className="block font-medium mb-1">ราคาขายมาตรฐาน (บาท)</label>
                  <input type="number" step="0.01" min={0} value={prodForm.sellPriceBaht} onChange={(e) => setProdForm({ ...prodForm, sellPriceBaht: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
                </div>
                {!editingProdId && (
                  <div>
                    <label className="block font-medium mb-1">จำนวนยกมาเริ่มต้น</label>
                    <input type="number" min={0} value={prodForm.initialQty} onChange={(e) => setProdForm({ ...prodForm, initialQty: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
                  </div>
                )}
                <div>
                  <label className="block font-medium mb-1">จุดสั่งซื้อซ้ำ (Reorder Point)</label>
                  <input type="number" min={0} value={prodForm.reorderPoint} onChange={(e) => setProdForm({ ...prodForm, reorderPoint: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
                </div>
                <div>
                  <label className="block font-medium mb-1">ตำแหน่งจัดเก็บ (Bin)</label>
                  <input value={prodForm.binLocation} onChange={(e) => setProdForm({ ...prodForm, binLocation: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Barcode</label>
                  <input value={prodForm.barcode} onChange={(e) => setProdForm({ ...prodForm, barcode: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setProdModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs">ยกเลิก</button>
                <button type="submit" disabled={savingProd} className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white disabled:opacity-50">
                  {savingProd ? 'กำลังบันทึก...' : editingProdId ? 'บันทึกการแก้ไข' : 'บันทึกสินค้า'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Stock Movement Modal */}
        {moveModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <form onSubmit={handleExecuteMovement} className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">เบิกจ่าย / รับเข้า / ปรับสต๊อก</h3>
                <button type="button" onClick={() => setMoveModalOpen(false)} className="text-slate-500">ปิด</button>
              </div>
              <div>
                <label className="block font-medium mb-1">สินค้า</label>
                <select required value={moveForm.productId} onChange={(e) => setMoveForm({ ...moveForm, productId: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                  <option value="">-- เลือกสินค้า --</option>
                  {productsState.data.map((p) => (
                    <option key={p.id} value={p.id}>{p.itemCode} · {p.name} (เหลือ {p.quantityOnHand})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">ประเภท</label>
                  <select value={moveForm.movementType} onChange={(e) => setMoveForm({ ...moveForm, movementType: e.target.value as StockMovement['movementType'] })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    <option value="issue">เบิกใช้เข้าใบซ่อม</option>
                    <option value="receive">รับสินค้าเข้าคลัง</option>
                    <option value="return">รับคืนเข้าคลัง</option>
                    <option value="adjust">ปรับยอดคงเหลือ</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">จำนวน</label>
                  <input type="number" min={1} required value={moveForm.quantity} onChange={(e) => setMoveForm({ ...moveForm, quantity: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
                </div>
              </div>
              {moveForm.movementType === 'receive' && (
                <div>
                  <label className="block font-medium mb-1">ต้นทุนต่อหน่วย (บาท)</label>
                  <input type="number" step="0.01" min={0} value={moveForm.unitCostBaht} onChange={(e) => setMoveForm({ ...moveForm, unitCostBaht: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
                </div>
              )}
              {(moveForm.movementType === 'issue' || moveForm.movementType === 'return') && (
                <div>
                  <label className="block font-medium mb-1">ผูกใบสั่งซ่อม (คำนวณต้นทุนเข้า Job อัตโนมัติ)</label>
                  <select value={moveForm.jobId} onChange={(e) => setMoveForm({ ...moveForm, jobId: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    <option value="">-- ไม่ผูกใบงาน --</option>
                    {jobsState.data.filter((j) => j.status !== 'closed').map((j) => (
                      <option key={j.id} value={j.id}>{j.jobNumber} · {j.plateNumber}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-medium mb-1">หมายเหตุ</label>
                <input value={moveForm.notes} onChange={(e) => setMoveForm({ ...moveForm, notes: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setMoveModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
                <button type="submit" disabled={savingMove} className="rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white disabled:opacity-50">
                  {savingMove ? 'กำลังบันทึก...' : 'บันทึกรายการ'}
                </button>
              </div>
            </form>
          </div>
        )}

        <QRScannerModal
          open={scannerOpen}
          title="สแกนบาร์โค้ด / QR อะไหล่"
          onClose={() => setScannerOpen(false)}
          onScan={(code) => {
            setSearch(code);
          }}
        />
      </div>
    );
  }

  // ---------------- PURCHASING VIEW ----------------
  if (mode === 'purchasing') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">ระบบจัดซื้อ (PR / PO / รับสินค้า)</h2>
            <p className="text-xs text-slate-500">ออกใบสั่งซื้อและรับสินค้าเข้าคลังแบบอัปเดตต้นทุน WAC อัตโนมัติ</p>
          </div>
          {can('purchasing', 'create') && (
            <button
              onClick={openNewPO}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              <ShoppingCart className="h-4 w-4" /> สร้างใบสั่งซื้อ (PO)
            </button>
          )}
        </div>

        {poState.data.length === 0 ? (
          <EmptyState
            title="ยังไม่มีใบสั่งซื้อในระบบ"
            description="สร้างใบสั่งซื้อ (PO) ไปยังผู้จำหน่ายเพื่อสั่งซื้ออะไหล่หรือสีพ่นรถยนต์"
            actionLabel={can('purchasing', 'create') ? 'สร้างใบสั่งซื้อ (PO)' : undefined}
            onAction={openNewPO}
          />
        ) : (
          <div className="overflow-x-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4 text-left font-semibold">เลขที่ PO</th>
                  <th className="py-3 px-4 text-left font-semibold">ผู้จำหน่าย</th>
                  <th className="py-3 px-4 text-left font-semibold">รายการ</th>
                  <th className="py-3 px-4 text-right font-semibold">ยอดสั่งซื้อ</th>
                  <th className="py-3 px-4 text-left font-semibold">กำหนดส่ง</th>
                  <th className="py-3 px-4 text-left font-semibold">สถานะ</th>
                  <th className="py-3 px-4 text-right font-semibold">ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {poState.data.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono font-semibold text-[#2563EB]">{po.poNumber}</td>
                    <td className="py-3 px-4 font-medium">{po.supplierName}</td>
                    <td className="py-3 px-4 text-slate-500">{po.items.length} รายการ</td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold">{formatTHB(po.totalAmountSatang)}</td>
                    <td className="py-3 px-4 text-slate-500">{formatThaiDate(po.expectedDate, calendar)}</td>
                    <td className="py-3 px-4">
                      <span className={po.poStatus === 'received' ? 'text-[#22C55E] font-semibold' : 'text-[#F59E0B] font-semibold'}>
                        {po.poStatus === 'received' ? 'รับของครบแล้ว' : 'รอรับสินค้า'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {po.poStatus !== 'received' && can('purchasing', 'edit') && (
                          <>
                            <button
                              disabled={receivingPOId === po.id}
                              onClick={() => void handleReceivePO(po)}
                              className="inline-flex items-center gap-1 rounded bg-[#22C55E] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> {receivingPOId === po.id ? 'กำลังรับ...' : 'รับสินค้าเข้าคลัง'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditPO(po)}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#2563EB] hover:text-[#2563EB]"
                            >
                              <Edit3 className="h-3 w-3" /> แก้ไข
                            </button>
                          </>
                        )}
                        {can('purchasing', 'delete') && (
                          <button
                            type="button"
                            onClick={() => void handleDeletePO(po)}
                            className="inline-flex items-center gap-1 rounded border border-red-200 dark:border-red-900/50 px-2 py-1 text-[11px] font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-3 w-3" /> ลบ
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {poModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
            <form onSubmit={handleSavePO} className="w-full max-w-2xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 my-auto text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">{editingPOId ? 'แก้ไขใบสั่งซื้อ (PO)' : 'สร้างใบสั่งซื้อ (PO)'}</h3>
                <button type="button" onClick={() => setPoModalOpen(false)} className="text-slate-500">ปิด</button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">ผู้จำหน่าย *</label>
                  <select required value={poSupplierId} onChange={(e) => setPoSupplierId(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    <option value="">-- เลือกผู้จำหน่าย --</option>
                    {suppliersState.data.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} (เครดิต {s.creditDays} วัน)</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">วันที่คาดว่าจะได้รับสินค้า</label>
                  <input type="date" required value={poExpectedDate} onChange={(e) => setPoExpectedDate(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between font-medium">
                  <span>รายการสั่งซื้อ</span>
                  <button
                    type="button"
                    onClick={() => setPoItems((prev) => [...prev, { productId: '', qtyOrdered: 1, unitCostBaht: 0, linkedJobId: '' }])}
                    className="text-[#2563EB] hover:underline"
                  >
                    + เพิ่มแถว
                  </button>
                </div>
                {poItems.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      className="col-span-6 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                      value={row.productId}
                      onChange={(e) => {
                        const prod = productsState.data.find((p) => p.id === e.target.value);
                        setPoItems((prev) =>
                          prev.map((it, i) =>
                            i === idx ? { ...it, productId: e.target.value, unitCostBaht: prod ? fromSatang(prod.costSatang) : 0 } : it,
                          ),
                        );
                      }}
                    >
                      <option value="">-- เลือกสินค้า --</option>
                      {productsState.data.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <input
                      type="number"
                      min={1}
                      placeholder="จำนวน"
                      className="col-span-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 tabular-nums"
                      value={row.qtyOrdered}
                      onChange={(e) => setPoItems((prev) => prev.map((it, i) => (i === idx ? { ...it, qtyOrdered: Number(e.target.value) } : it)))}
                    />
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      placeholder="ราคา/หน่วย"
                      className="col-span-3 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 tabular-nums"
                      value={row.unitCostBaht}
                      onChange={(e) => setPoItems((prev) => prev.map((it, i) => (i === idx ? { ...it, unitCostBaht: Number(e.target.value) } : it)))}
                    />
                    <button
                      type="button"
                      onClick={() => setPoItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-[#EF4444] text-center"
                    >
                      ลบ
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setPoModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
                <button type="submit" disabled={savingPO} className="rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white disabled:opacity-50">
                  {savingPO ? 'กำลังบันทึก...' : editingPOId ? 'บันทึกการแก้ไข' : 'บันทึกใบสั่งซื้อ'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ---------------- SUPPLIERS VIEW ----------------
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">ทะเบียนผู้จำหน่าย / ซัพพลายเออร์</h2>
          <p className="text-xs text-slate-500">ข้อมูลผู้ติดต่อ เงื่อนไขเครดิต ระยะเวลาจัดส่งเฉลี่ย และยอดสั่งซื้อสะสม</p>
        </div>
        {can('suppliers', 'create') && (
          <button
            onClick={openNewSupplier}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Truck className="h-4 w-4" /> เพิ่มผู้จำหน่าย
          </button>
        )}
      </div>

      {suppliersState.data.length === 0 ? (
        <EmptyState
          title="ยังไม่มีข้อมูลผู้จำหน่าย"
          description="เพิ่มรายชื่อร้านอะไหล่ ศูนย์จำหน่ายสี หรือผู้รับเหมาช่วง เพื่อใช้ในระบบสั่งซื้อ"
          actionLabel={can('suppliers', 'create') ? 'เพิ่มผู้จำหน่าย' : undefined}
          onAction={openNewSupplier}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {suppliersState.data.map((s) => (
            <div key={s.id} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2 text-xs">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-mono font-semibold text-[#2563EB]">{s.supplierCode}</div>
                  <h3 className="text-sm font-bold mt-0.5">{s.name}</h3>
                </div>
                <span className="font-semibold text-[#F59E0B]">{s.rating}/5 ★</span>
              </div>
              <div className="text-slate-600 dark:text-slate-300 space-y-1">
                <div>ผู้ติดต่อ: {s.contactName} · โทร: {s.phone}</div>
                <div>เครดิต {s.creditDays} วัน · ส่งเฉลี่ย {s.avgDeliveryDays} วัน</div>
                <div className="font-semibold text-[#0F172A] dark:text-white tabular-nums">
                  ยอดสั่งซื้อสะสม: {formatTHB(s.totalPurchasedSatang || 0)}
                </div>
              </div>
              {(can('suppliers', 'edit') || can('suppliers', 'delete')) && (
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {can('suppliers', 'edit') && (
                    <button
                      type="button"
                      onClick={() => openEditSupplier(s)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#2563EB] hover:text-[#2563EB]"
                    >
                      <Edit3 className="h-3 w-3" /> แก้ไข
                    </button>
                  )}
                  {can('suppliers', 'delete') && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteSupplier(s)}
                      className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/50 px-2.5 py-1 text-[11px] font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="h-3 w-3" /> ลบ
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {supModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleSaveSupplier} className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{editingSupId ? 'แก้ไขข้อมูลผู้จำหน่าย' : 'เพิ่มผู้จำหน่าย'}</h3>
              <button type="button" onClick={() => setSupModalOpen(false)} className="text-slate-500">ปิด</button>
            </div>
            <div>
              <label className="block font-medium mb-1">ชื่อบริษัท / ร้านค้า *</label>
              <input required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">ชื่อผู้ติดต่อ</label>
                <input required value={supForm.contactName} onChange={(e) => setSupForm({ ...supForm, contactName: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">เบอร์โทรศัพท์</label>
                <input required value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">เครดิต (วัน)</label>
                <input type="number" min={0} value={supForm.creditDays} onChange={(e) => setSupForm({ ...supForm, creditDays: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
              </div>
              <div>
                <label className="block font-medium mb-1">ระยะเวลาส่งเฉลี่ย (วัน)</label>
                <input type="number" min={1} value={supForm.avgDeliveryDays} onChange={(e) => setSupForm({ ...supForm, avgDeliveryDays: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">ที่อยู่</label>
              <input value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setSupModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
              <button type="submit" disabled={savingSup} className="rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white disabled:opacity-50">
                {savingSup ? 'กำลังบันทึก...' : editingSupId ? 'บันทึกการแก้ไข' : 'บันทึกผู้จำหน่าย'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
