import React, { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Swal from 'sweetalert2';
import { Plus, Search, Trash2, Edit3, Car, UserCheck, Download } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useFirestoreCollection } from '../hooks/useFirestoreCollection';
import {
  checkDuplicateCustomer,
  createAuditDoc,
  generateDocumentNumber,
  makeDocId,
  softDeleteAuditDoc,
  updateAuditDoc,
} from '../services/firestoreService';
import { exportRowsToExcel, formatTHB, normalizeThaiSearch } from '../lib/formatters';
import { DEFAULT_BRANCH_ID, DEFAULT_ORG_ID } from '../lib/constants';
import type { Customer, FuelType, Vehicle, VehicleCategory } from '../types/garage';
import { EmptyState, ErrorState, LoadingState } from '../components/common/StateViews';

const customerSchema = z.object({
  customerType: z.enum(['individual', 'corporate']),
  fullName: z.string().min(2, 'กรุณากรอกชื่อ-นามสกุล'),
  companyName: z.string().optional(),
  phone: z.string().min(9, 'กรุณากรอกเบอร์โทรศัพท์อย่างน้อย 9 หลัก'),
  lineUserId: z.string().optional(),
  email: z.string().optional(),
  address: z.string().optional(),
  taxId: z.string().optional(),
  taxBranch: z.string().optional(),
  notificationConsent: z.boolean(),
  notes: z.string().optional(),
});

const vehicleSchema = z.object({
  customerId: z.string().min(1, 'กรุณาเลือกเจ้าของรถ'),
  plateNumber: z.string().min(2, 'กรุณากรอกทะเบียนรถ'),
  province: z.string().min(2, 'กรุณากรอกจังหวัด'),
  brand: z.string().min(1, 'กรุณากรอกยี่ห้อ'),
  model: z.string().min(1, 'กรุณากรอกรุ่น'),
  subModel: z.string().optional(),
  year: z.coerce.number().min(1970).max(2035),
  colorName: z.string().min(1, 'กรุณากรอกสีรถ'),
  paintCode: z.string().optional(),
  vin: z.string().optional(),
  engineNumber: z.string().optional(),
  vehicleCategory: z.enum(['sedan', 'pickup', 'van', 'truck', 'ev', 'suv']),
  fuelType: z.enum(['gasoline', 'diesel', 'hybrid', 'ev', 'lpg']),
  mileage: z.coerce.number().min(0),
  insuranceCompanyName: z.string().optional(),
  policyNumber: z.string().optional(),
  policyExpiry: z.string().optional(),
});

type CustomerForm = z.infer<typeof customerSchema>;
type VehicleForm = z.infer<typeof vehicleSchema>;

export const CrmVehiclesModule: React.FC<{ mode: 'customers' | 'vehicles' }> = ({ mode }) => {
  const { userProfile, activeBranchId, can } = useAuth();
  const customersState = useFirestoreCollection<Customer>('customers', { realtime: true });
  const vehiclesState = useFirestoreCollection<Vehicle>('vehicles', { realtime: true });

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const custForm = useForm<CustomerForm>({
    resolver: zodResolver(customerSchema),
    defaultValues: { customerType: 'individual', notificationConsent: true },
  });

  const vehForm = useForm<VehicleForm>({
    resolver: zodResolver(vehicleSchema) as never,
    defaultValues: { year: new Date().getFullYear(), vehicleCategory: 'sedan', fuelType: 'gasoline', mileage: 0 },
  });

  const filteredCustomers = useMemo(() => {
    const q = normalizeThaiSearch(search);
    if (!q) return customersState.data;
    return customersState.data.filter((c) => {
      const custVehicles = vehiclesState.data.filter((v) => v.customerId === c.id);
      const vehHay = custVehicles.map((v) => `${v.plateNumber} ${v.vin || ''}`).join(' ');
      return normalizeThaiSearch(c.customerCode, c.fullName, c.companyName, c.phone, vehHay).includes(q);
    });
  }, [customersState.data, vehiclesState.data, search]);

  const filteredVehicles = useMemo(() => {
    const q = normalizeThaiSearch(search);
    if (!q) return vehiclesState.data;
    return vehiclesState.data.filter((v) =>
      normalizeThaiSearch(v.vehicleCode, v.plateNumber, v.vin, v.brand, v.model, v.customerName).includes(q),
    );
  }, [vehiclesState.data, search]);

  const orgId = userProfile?.organizationId || DEFAULT_ORG_ID;
  const branchId = !activeBranchId || activeBranchId === 'all' ? DEFAULT_BRANCH_ID : activeBranchId;

  const openNewCustomer = () => {
    setEditingId(null);
    custForm.reset({ customerType: 'individual', fullName: '', phone: '', notificationConsent: true });
    setModalOpen(true);
  };

  const openEditCustomer = (c: Customer) => {
    setEditingId(c.id);
    custForm.reset({
      customerType: c.customerType,
      fullName: c.fullName,
      companyName: c.companyName || '',
      phone: c.phone,
      lineUserId: c.lineUserId || '',
      email: c.email || '',
      address: c.address || '',
      taxId: c.taxId || '',
      taxBranch: c.taxBranch || '',
      notificationConsent: c.notificationConsent,
      notes: c.notes || '',
    });
    setModalOpen(true);
  };

  const onSubmitCustomer = async (values: CustomerForm) => {
    if (!userProfile) return;
    setSaving(true);
    try {
      if (!editingId) {
        const dup = await checkDuplicateCustomer(orgId, values.phone, values.fullName);
        if (dup) {
          const confirm = await Swal.fire({
            icon: 'warning',
            title: 'พบข้อมูลลูกค้าที่อาจซ้ำกัน',
            text: `พบ "${dup.fullName}" เบอร์ ${dup.phone} (${dup.customerCode}) ต้องการบันทึกเพิ่มใช่หรือไม่?`,
            showCancelButton: true,
            confirmButtonText: 'บันทึกเพิ่ม',
            cancelButtonText: 'ยกเลิก',
          });
          if (!confirm.isConfirmed) {
            setSaving(false);
            return;
          }
        }
        const docId = makeDocId('cus');
        const customerCode = await generateDocumentNumber(orgId, branchId, userProfile.id, 'CUS');
        await createAuditDoc('customers', docId, orgId, branchId, userProfile.id, {
          ...values,
          customerCode,
          totalSpentSatang: 0,
          outstandingBalanceSatang: 0,
          searchNormalized: normalizeThaiSearch(customerCode, values.fullName, values.companyName, values.phone),
        });
        await Swal.fire({ icon: 'success', title: 'เพิ่มลูกค้าสำเร็จ', text: `รหัสลูกค้า ${customerCode}`, timer: 1600, showConfirmButton: false });
      } else {
        await updateAuditDoc('customers', editingId, userProfile.id, {
          ...values,
          searchNormalized: normalizeThaiSearch(values.fullName, values.companyName, values.phone),
        });
        await Swal.fire({ icon: 'success', title: 'อัปเดตข้อมูลลูกค้าแล้ว', timer: 1400, showConfirmButton: false });
      }
      setModalOpen(false);
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    } finally {
      setSaving(false);
    }
  };

  const openNewVehicle = () => {
    setEditingId(null);
    vehForm.reset({
      customerId: customersState.data[0]?.id || '',
      plateNumber: '',
      province: 'กรุงเทพมหานคร',
      brand: '',
      model: '',
      year: new Date().getFullYear(),
      colorName: '',
      vehicleCategory: 'sedan',
      fuelType: 'gasoline',
      mileage: 0,
    });
    setModalOpen(true);
  };

  const openEditVehicle = (v: Vehicle) => {
    setEditingId(v.id);
    vehForm.reset({
      customerId: v.customerId,
      plateNumber: v.plateNumber,
      province: v.province,
      brand: v.brand,
      model: v.model,
      subModel: v.subModel || '',
      year: v.year,
      colorName: v.colorName,
      paintCode: v.paintCode || '',
      vin: v.vin || '',
      engineNumber: v.engineNumber || '',
      vehicleCategory: v.vehicleCategory,
      fuelType: v.fuelType,
      mileage: v.mileage,
      insuranceCompanyName: v.insuranceCompanyName || '',
      policyNumber: v.policyNumber || '',
      policyExpiry: v.policyExpiry || '',
    });
    setModalOpen(true);
  };

  const onSubmitVehicle = async (values: VehicleForm) => {
    if (!userProfile || saving) return;
    const owner = customersState.data.find((c) => c.id === values.customerId);
    if (!owner) {
      await Swal.fire({ icon: 'warning', title: 'ไม่พบข้อมูลเจ้าของรถ' });
      return;
    }
    const normPlate = normalizeThaiSearch(values.plateNumber).replace(/[\s-]+/g, '');
    const dupVehicle = vehiclesState.data.find(
      (v) => v.id !== editingId && normalizeThaiSearch(v.plateNumber).replace(/[\s-]+/g, '') === normPlate,
    );
    if (dupVehicle) {
      const confirmDup = await Swal.fire({
        icon: 'warning',
        title: 'พบทะเบียนรถนี้ในระบบแล้ว',
        text: `ทะเบียน ${dupVehicle.plateNumber} (${dupVehicle.brand} ${dupVehicle.model} · เจ้าของ: ${dupVehicle.customerName}) ต้องการบันทึกซ้ำใช่หรือไม่?`,
        showCancelButton: true,
        confirmButtonText: 'บันทึกเพิ่ม',
        cancelButtonText: 'ยกเลิก',
      });
      if (!confirmDup.isConfirmed) return;
    }

    setSaving(true);
    try {
      if (!editingId) {
        const docId = makeDocId('veh');
        const vehicleCode = await generateDocumentNumber(orgId, branchId, userProfile.id, 'VEH');
        await createAuditDoc('vehicles', docId, orgId, branchId, userProfile.id, {
          ...values,
          vehicleCode,
          customerName: owner.fullName,
          mileageHistory: [{ mileage: values.mileage, recordedAt: new Date().toISOString(), note: 'ลงทะเบียนรถ' }],
          searchNormalized: normalizeThaiSearch(vehicleCode, values.plateNumber, values.vin, values.brand, values.model, owner.fullName),
        });
        await Swal.fire({ icon: 'success', title: 'ลงทะเบียนรถยนต์สำเร็จ', text: `ทะเบียน ${values.plateNumber}`, timer: 1600, showConfirmButton: false });
      } else {
        await updateAuditDoc('vehicles', editingId, userProfile.id, {
          ...values,
          customerName: owner.fullName,
          searchNormalized: normalizeThaiSearch(values.plateNumber, values.vin, values.brand, values.model, owner.fullName),
        });
        await Swal.fire({ icon: 'success', title: 'อัปเดตข้อมูลรถยนต์แล้ว', timer: 1400, showConfirmButton: false });
      }
      setModalOpen(false);
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (collection: 'customers' | 'vehicles', id: string, label: string) => {
    if (!userProfile) return;
    if (collection === 'customers' && vehiclesState.data.some((v) => v.customerId === id)) {
      await Swal.fire({
        icon: 'warning',
        title: 'ไม่สามารถลบลูกค้าได้',
        text: 'ลูกค้ายังมีรถยนต์ผูกอยู่ในระบบ กรุณาลบหรือโอนย้ายข้อมูลรถยนต์ก่อน',
      });
      return;
    }
    const res = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบ ${label}?`,
      showCancelButton: true,
      confirmButtonText: 'ลบข้อมูล',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#EF4444',
    });
    if (!res.isConfirmed) return;
    try {
      await softDeleteAuditDoc(collection, id, orgId, branchId, userProfile.id);
      await Swal.fire({ icon: 'success', title: 'ลบรายการเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: 'ลบไม่สำเร็จ',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการลบข้อมูล',
      });
    }
  };

  const state = mode === 'customers' ? customersState : vehiclesState;
  if (state.loading) return <LoadingState />;
  if (state.error) return <ErrorState message={state.error} onRetry={() => void state.reload()} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={mode === 'customers' ? 'ค้นหาชื่อ, เบอร์โทร, ทะเบียนรถ, เลขตัวถัง...' : 'ค้นหาทะเบียน, VIN, ยี่ห้อ/รุ่น, เจ้าของ...'}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              if (mode === 'customers') {
                exportRowsToExcel(
                  filteredCustomers.map((c) => ({
                    รหัสลูกค้า: c.customerCode,
                    ชื่อ: c.fullName,
                    บริษัท: c.companyName || '-',
                    โทรศัพท์: c.phone,
                    อีเมล: c.email || '-',
                    ยอดค้างชำระ: formatTHB(c.outstandingBalanceSatang),
                  })),
                  'customers_report',
                );
              } else {
                exportRowsToExcel(
                  filteredVehicles.map((v) => ({
                    รหัสรถ: v.vehicleCode,
                    ทะเบียน: `${v.plateNumber} ${v.province}`,
                    ยี่ห้อรุ่น: `${v.brand} ${v.model}`,
                    สี: v.colorName,
                    VIN: v.vin || '-',
                    เจ้าของ: v.customerName,
                  })),
                  'vehicles_report',
                );
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <Download className="h-3.5 w-3.5" />
            Export Excel
          </button>
          {can(mode, 'create') && (
            <button
              onClick={mode === 'customers' ? openNewCustomer : openNewVehicle}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              {mode === 'customers' ? 'เพิ่มลูกค้าใหม่' : 'เพิ่มรถยนต์ใหม่'}
            </button>
          )}
        </div>
      </div>

      {mode === 'customers' ? (
        filteredCustomers.length === 0 ? (
          <EmptyState
            title="ยังไม่มีข้อมูลลูกค้าในระบบ"
            description="เพิ่มข้อมูลลูกค้าบุคคลธรรมดาหรือนิติบุคคล เพื่อเชื่อมโยงกับรถยนต์และใบรับรถ"
            actionLabel="เพิ่มลูกค้าคนแรก"
            onAction={openNewCustomer}
          />
        ) : (
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">รหัสลูกค้า</th>
                  <th className="py-3 px-4">ชื่อ / บริษัท</th>
                  <th className="py-3 px-4">เบอร์โทร / LINE</th>
                  <th className="py-3 px-4">รถยนต์ในครอบครอง</th>
                  <th className="py-3 px-4 text-right">ยอดใช้บริการสะสม</th>
                  <th className="py-3 px-4 text-right">ค้างชำระ</th>
                  <th className="py-3 px-4 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredCustomers.map((c) => {
                  const vehs = vehiclesState.data.filter((v) => v.customerId === c.id);
                  return (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono font-medium text-[#2563EB]">{c.customerCode}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#0F172A] dark:text-white">{c.fullName}</div>
                        <div className="text-slate-500">{c.customerType === 'corporate' ? c.companyName || 'นิติบุคคล' : 'บุคคลธรรมดา'}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="tabular-nums">{c.phone}</div>
                        {c.lineUserId && <div className="text-slate-400 truncate max-w-[140px]">LINE: {c.lineUserId}</div>}
                      </td>
                      <td className="py-3 px-4">
                        {vehs.length === 0 ? '-' : vehs.map((v) => v.plateNumber).join(', ')}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">{formatTHB(c.totalSpentSatang || 0)}</td>
                      <td className="py-3 px-4 text-right tabular-nums text-[#EF4444]">
                        {formatTHB(c.outstandingBalanceSatang || 0)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {can('customers', 'edit') && (
                            <button
                              type="button"
                              onClick={() => openEditCustomer(c)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#2563EB] hover:text-[#2563EB]"
                            >
                              <Edit3 className="h-3.5 w-3.5" /> แก้ไข
                            </button>
                          )}
                          {can('customers', 'delete') && (
                            <button
                              type="button"
                              onClick={() => void handleDelete('customers', c.id, c.fullName)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 px-2 py-1 text-[11px] font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                            >
                              <Trash2 className="h-3.5 w-3.5" /> ลบ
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
        )
      ) : filteredVehicles.length === 0 ? (
        <EmptyState
          title="ยังไม่มีข้อมูลรถยนต์ในระบบ"
          description="ลงทะเบียนรถยนต์และผูกกับเจ้าของรถเพื่อใช้ในระบบนัดหมาย รับรถ และเคลมประกัน"
          actionLabel="ลงทะเบียนรถยนต์คันแรก"
          onAction={openNewVehicle}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredVehicles.map((v) => (
            <div key={v.id} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] flex items-center justify-center">
                    <Car className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#0F172A] dark:text-white">
                      {v.plateNumber} · {v.province}
                    </div>
                    <div className="text-xs text-slate-500">
                      {v.brand} {v.model} {v.subModel || ''} ({v.year})
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {can('vehicles', 'edit') && (
                    <button
                      type="button"
                      onClick={() => openEditVehicle(v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#2563EB] hover:text-[#2563EB]"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> แก้ไข
                    </button>
                  )}
                  {can('vehicles', 'delete') && (
                    <button
                      type="button"
                      onClick={() => void handleDelete('vehicles', v.id, v.plateNumber)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 px-2 py-1 text-[11px] font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> ลบ
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>เจ้าของ: <span className="font-medium">{v.customerName}</span></div>
                <div>สี / รหัสสี: {v.colorName} {v.paintCode ? `(${v.paintCode})` : ''}</div>
                <div>เชื้อเพลิง: {v.fuelType.toUpperCase()} · {v.vehicleCategory.toUpperCase()}</div>
                <div className="tabular-nums">เลขไมล์: {v.mileage.toLocaleString()} กม.</div>
                {v.vin && <div className="col-span-2 font-mono text-[11px] text-slate-500">VIN: {v.vin}</div>}
                {v.insuranceCompanyName && (
                  <div className="col-span-2 text-[11px] text-[#2563EB]">
                    ประกัน: {v.insuranceCompanyName} ({v.policyNumber || '-'})
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Form */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 my-auto">
            <h3 className="text-base font-bold mb-4 flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-[#2563EB]" />
              {mode === 'customers'
                ? editingId ? 'แก้ไขข้อมูลลูกค้า' : 'เพิ่มลูกค้าใหม่'
                : editingId ? 'แก้ไขข้อมูลรถยนต์' : 'ลงทะเบียนรถยนต์ใหม่'}
            </h3>

            {mode === 'customers' ? (
              <form onSubmit={custForm.handleSubmit(onSubmitCustomer)} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block mb-1 font-medium">ประเภทลูกค้า</label>
                    <select {...custForm.register('customerType')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                      <option value="individual">บุคคลธรรมดา</option>
                      <option value="corporate">นิติบุคคล</option>
                    </select>
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">ชื่อ-นามสกุล *</label>
                    <input {...custForm.register('fullName')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                    {custForm.formState.errors.fullName && <p className="text-[#EF4444] mt-0.5">{custForm.formState.errors.fullName.message}</p>}
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">ชื่อบริษัท (กรณีนิติบุคคล)</label>
                    <input {...custForm.register('companyName')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">เบอร์โทรศัพท์ *</label>
                    <input {...custForm.register('phone')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                    {custForm.formState.errors.phone && <p className="text-[#EF4444] mt-0.5">{custForm.formState.errors.phone.message}</p>}
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">LINE User ID</label>
                    <input {...custForm.register('lineUserId')} placeholder="Uxxxxxxxx" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">อีเมล</label>
                    <input {...custForm.register('email')} type="email" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">เลขประจำตัวผู้เสียภาษี</label>
                    <input {...custForm.register('taxId')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">สาขาออกใบกำกับภาษี</label>
                    <input {...custForm.register('taxBranch')} placeholder="สำนักงานใหญ่ / 00000" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  </div>
                </div>
                <div>
                  <label className="block mb-1 font-medium">ที่อยู่</label>
                  <textarea {...custForm.register('address')} rows={2} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
                <label className="flex items-center gap-2">
                  <input type="checkbox" {...custForm.register('notificationConsent')} />
                  <span>ยินยอมรับการแจ้งเตือนสถานะงานซ่อมผ่านระบบและ LINE OA</span>
                </label>
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
                  <button type="submit" disabled={saving} className="rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white">
                    {saving ? 'กำลังบันทึก...' : 'บันทึกข้อมูลลูกค้า'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={vehForm.handleSubmit(onSubmitVehicle)} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-medium">เจ้าของรถ *</label>
                    <select {...vehForm.register('customerId')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                      <option value="">-- เลือกลูกค้า --</option>
                      {customersState.data.map((c) => (
                        <option key={c.id} value={c.id}>{c.customerCode} · {c.fullName} ({c.phone})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">เลขทะเบียนรถ *</label>
                    <input {...vehForm.register('plateNumber')} placeholder="1กข 1234" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">จังหวัด *</label>
                    <input {...vehForm.register('province')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">ยี่ห้อ *</label>
                    <input {...vehForm.register('brand')} placeholder="Toyota, Honda, BYD..." className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">รุ่น *</label>
                    <input {...vehForm.register('model')} placeholder="Camry, Civic, Atto 3..." className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">ประเภทรถ</label>
                    <select {...vehForm.register('vehicleCategory')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                      {(['sedan', 'pickup', 'suv', 'van', 'truck', 'ev'] as VehicleCategory[]).map((cat) => (
                        <option key={cat} value={cat}>{cat.toUpperCase()}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">เชื้อเพลิง</label>
                    <select {...vehForm.register('fuelType')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                      {(['gasoline', 'diesel', 'hybrid', 'ev', 'lpg'] as FuelType[]).map((ft) => (
                        <option key={ft} value={ft}>{ft.toUpperCase()}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">สีรถ *</label>
                    <input {...vehForm.register('colorName')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">รหัสสีรถยนต์ (Paint Code)</label>
                    <input {...vehForm.register('paintCode')} placeholder="เช่น 040, NH-731P" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">เลขตัวถัง (VIN)</label>
                    <input {...vehForm.register('vin')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">เลขไมล์ล่าสุด (กม.)</label>
                    <input type="number" {...vehForm.register('mileage')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">บริษัทประกันภัย</label>
                    <input {...vehForm.register('insuranceCompanyName')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">เลขกรมธรรม์</label>
                    <input {...vehForm.register('policyNumber')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
                  <button type="submit" disabled={saving} className="rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white">
                    {saving ? 'กำลังบันทึก...' : 'บันทึกข้อมูลรถยนต์'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
