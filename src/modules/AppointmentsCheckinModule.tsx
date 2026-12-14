import React, { useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import { Calendar, Plus, Printer, Camera, CarFront, CheckCircle2, Edit3, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useFirestoreCollection } from '../hooks/useFirestoreCollection';
import {
  APPOINTMENT_TYPE_LABELS,
  CHECKIN_CHECKLIST_ITEMS,
  DEFAULT_BRANCH_ID,
  DEFAULT_ORG_ID,
  PHOTO_CATEGORY_LABELS,
} from '../lib/constants';
import { formatThaiDate, normalizeThaiSearch, todayBangkokISO } from '../lib/formatters';
import {
  createAuditDoc,
  generateDocumentNumber,
  makeDocId,
  softDeleteAuditDoc,
  updateAuditDoc,
  uploadGaragePhoto,
} from '../services/firestoreService';
import type {
  Appointment,
  AppointmentType,
  CheckinChecklistItem,
  Customer,
  DamageMarker,
  JobPhoto,
  PhotoCategory,
  Vehicle,
  VehicleCheckin,
} from '../types/garage';
import { EmptyState, ErrorState, LoadingState } from '../components/common/StateViews';
import { DamageDiagram } from '../components/common/DamageDiagram';
import { SignaturePad } from '../components/common/SignaturePad';
import { A4DocumentModal, type A4DocumentPayload } from '../components/common/A4DocumentModal';
import { BeforeAfterSlider } from '../components/common/BeforeAfterSlider';

export const AppointmentsCheckinModule: React.FC<{ mode: 'appointments' | 'checkins' }> = ({ mode }) => {
  const { userProfile, activeBranchId, can, settings } = useAuth();
  const orgId = userProfile?.organizationId || DEFAULT_ORG_ID;
  const branchId = !activeBranchId || activeBranchId === 'all' ? DEFAULT_BRANCH_ID : activeBranchId;
  const calendar = settings?.dateCalendar || 'BE';

  const appointmentsState = useFirestoreCollection<Appointment>('appointments', { realtime: true });
  const checkinsState = useFirestoreCollection<VehicleCheckin>('vehicle_checkins', { realtime: true });
  const customersState = useFirestoreCollection<Customer>('customers');
  const vehiclesState = useFirestoreCollection<Vehicle>('vehicles');
  const baysState = useFirestoreCollection<{ id: string; organizationId: string; branchId: string; code: string; name: string; status: string; isDeleted: boolean; createdAt: unknown; createdBy: string; updatedAt: unknown; updatedBy: string }>('repair_bays');
  const photosState = useFirestoreCollection<JobPhoto>('job_photos', { realtime: true });

  // Appointment states
  const [apptView, setApptView] = useState<'day' | 'week' | 'month'>('week');
  const [apptDate, setApptDate] = useState<string>(todayBangkokISO());
  const [apptModalOpen, setApptModalOpen] = useState(false);
  const [editingApptId, setEditingApptId] = useState<string | null>(null);
  const [apptForm, setApptForm] = useState({
    vehicleId: '',
    appointmentType: 'checkin_repair' as AppointmentType,
    scheduledDate: todayBangkokISO(),
    startTime: '09:00',
    durationMinutes: 60,
    bayId: 'bay_01',
    description: '',
  });

  // Check-in states
  const [checkinModalOpen, setCheckinModalOpen] = useState(false);
  const [editingCheckinId, setEditingCheckinId] = useState<string | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [mileage, setMileage] = useState('0');
  const [fuelLevel, setFuelLevel] = useState<VehicleCheckin['fuelLevel']>('1/2');
  const [symptoms, setSymptoms] = useState('');
  const [damageSummary, setDamageSummary] = useState('');
  const [repairCategory, setRepairCategory] = useState<VehicleCheckin['repairCategory']>('body_paint');
  const [paymentType, setPaymentType] = useState<VehicleCheckin['paymentType']>('cash');
  const [expectedFinishDate, setExpectedFinishDate] = useState(todayBangkokISO());
  const [urgency, setUrgency] = useState<VehicleCheckin['urgency']>('normal');
  const [parkingBay, setParkingBay] = useState('BAY-01');
  const [valuables, setValuables] = useState('');
  const [checklist, setChecklist] = useState<CheckinChecklistItem[]>(() =>
    CHECKIN_CHECKLIST_ITEMS.map((c) => ({ key: c.key, label: c.label, condition: 'normal' })),
  );
  const [damageMarkers, setDamageMarkers] = useState<DamageMarker[]>([]);
  const [customerSig, setCustomerSig] = useState('');
  const [staffSig, setStaffSig] = useState('');
  const [saving, setSaving] = useState(false);
  const [a4Doc, setA4Doc] = useState<A4DocumentPayload | null>(null);

  // Photo upload modal for check-in / evidence
  const [photoCheckin, setPhotoCheckin] = useState<VehicleCheckin | null>(null);
  const [photoCategory, setPhotoCategory] = useState<PhotoCategory>('before_checkin');
  const [publishToPortal, setPublishToPortal] = useState(true);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const visibleAppointments = useMemo(() => {
    return appointmentsState.data.filter((a) => {
      if (apptView === 'day') return a.scheduledDate === apptDate;
      if (apptView === 'month') return a.scheduledDate.slice(0, 7) === apptDate.slice(0, 7);
      // week
      const start = new Date(apptDate);
      const end = new Date(apptDate);
      end.setDate(end.getDate() + 7);
      const d = new Date(a.scheduledDate);
      return d >= start && d <= end;
    });
  }, [appointmentsState.data, apptView, apptDate]);

  const openNewAppointment = () => {
    setEditingApptId(null);
    setApptForm({
      vehicleId: vehiclesState.data[0]?.id || '',
      appointmentType: 'checkin_repair',
      scheduledDate: todayBangkokISO(),
      startTime: '09:00',
      durationMinutes: 60,
      bayId: baysState.data[0]?.id || 'bay_01',
      description: '',
    });
    setApptModalOpen(true);
  };

  const openEditAppointment = (a: Appointment) => {
    setEditingApptId(a.id);
    setApptForm({
      vehicleId: a.vehicleId,
      appointmentType: a.appointmentType,
      scheduledDate: a.scheduledDate,
      startTime: a.startTime,
      durationMinutes: a.durationMinutes,
      bayId: a.bayId,
      description: a.description || '',
    });
    setApptModalOpen(true);
  };

  const handleSaveAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || saving) return;
    const veh = vehiclesState.data.find((v) => v.id === apptForm.vehicleId);
    if (!veh) {
      await Swal.fire({ icon: 'warning', title: 'กรุณาเลือกรถยนต์' });
      return;
    }

    // Prevent double-booking the same bay at overlapping time
    const toMins = (t: string) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };
    const newStart = toMins(apptForm.startTime);
    const newEnd = newStart + apptForm.durationMinutes;
    const conflict = appointmentsState.data.find((a) => {
      if (a.id === editingApptId) return false;
      if (a.scheduledDate !== apptForm.scheduledDate || a.bayId !== apptForm.bayId || a.status === 'cancelled') {
        return false;
      }
      const exStart = toMins(a.startTime);
      const exEnd = exStart + a.durationMinutes;
      return newStart < exEnd && newEnd > exStart;
    });

    if (conflict) {
      await Swal.fire({
        icon: 'error',
        title: 'ช่องซ่อมถูกจองแล้วในช่วงเวลานี้',
        text: `ชนกับคิว ${conflict.plateNumber} เวลา ${conflict.startTime}`,
      });
      return;
    }

    if (!editingApptId) {
      const sameDayVehAppt = appointmentsState.data.find(
        (a) => a.vehicleId === veh.id && a.scheduledDate === apptForm.scheduledDate && a.status === 'active',
      );
      if (sameDayVehAppt) {
        const confirmDup = await Swal.fire({
          icon: 'warning',
          title: 'รถคันนี้มีนัดหมายในวันที่เลือกแล้ว',
          text: `พบคิว ${sameDayVehAppt.appointmentCode} (${sameDayVehAppt.plateNumber}) เวลา ${sameDayVehAppt.startTime} ต้องการสร้างคิวซ้ำเพิ่มหรือไม่?`,
          showCancelButton: true,
          confirmButtonText: 'ยืนยันสร้างเพิ่ม',
          cancelButtonText: 'ยกเลิก (ป้องกันซ้ำ)',
        });
        if (!confirmDup.isConfirmed) return;
      }
    }

    setSaving(true);
    try {
      const bay = baysState.data.find((b) => b.id === apptForm.bayId);
      if (editingApptId) {
        const existing = appointmentsState.data.find((a) => a.id === editingApptId);
        await updateAuditDoc('appointments', editingApptId, userProfile.id, {
          customerId: veh.customerId,
          customerName: veh.customerName,
          vehicleId: veh.id,
          plateNumber: veh.plateNumber,
          appointmentType: apptForm.appointmentType,
          scheduledDate: apptForm.scheduledDate,
          startTime: apptForm.startTime,
          durationMinutes: apptForm.durationMinutes,
          bayId: apptForm.bayId,
          bayName: bay?.name || apptForm.bayId,
          description: apptForm.description,
          searchNormalized: normalizeThaiSearch(existing?.appointmentCode || '', veh.plateNumber, veh.customerName),
        });
        setApptModalOpen(false);
        setEditingApptId(null);
        await Swal.fire({ icon: 'success', title: 'แก้ไขนัดหมายสำเร็จ', timer: 1400, showConfirmButton: false });
      } else {
        const apptId = makeDocId('apt');
        const code = await generateDocumentNumber(orgId, branchId, userProfile.id, 'APT');
        await createAuditDoc('appointments', apptId, orgId, branchId, userProfile.id, {
          appointmentCode: code,
          customerId: veh.customerId,
          customerName: veh.customerName,
          vehicleId: veh.id,
          plateNumber: veh.plateNumber,
          appointmentType: apptForm.appointmentType,
          scheduledDate: apptForm.scheduledDate,
          startTime: apptForm.startTime,
          durationMinutes: apptForm.durationMinutes,
          bayId: apptForm.bayId,
          bayName: bay?.name || apptForm.bayId,
          assigneeId: userProfile.id,
          assigneeName: userProfile.displayName,
          description: apptForm.description,
          searchNormalized: normalizeThaiSearch(code, veh.plateNumber, veh.customerName),
        });
        setApptModalOpen(false);
        await Swal.fire({ icon: 'success', title: 'บันทึกนัดหมายสำเร็จ', text: code, timer: 1500, showConfirmButton: false });
      }
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาด', text: err instanceof Error ? err.message : '' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAppointment = async (a: Appointment) => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบนัดหมาย ${a.appointmentCode}?`,
      text: `${a.plateNumber} · ${a.customerName}`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบนัดหมาย',
      cancelButtonText: 'ยกเลิก',
    });
    if (!confirm.isConfirmed) return;
    try {
      await softDeleteAuditDoc('appointments', a.id, orgId, branchId, userProfile.id, `ลบนัดหมาย ${a.appointmentCode}`);
      await Swal.fire({ icon: 'success', title: 'ลบนัดหมายเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'ลบนัดหมายไม่สำเร็จ', text: err instanceof Error ? err.message : '' });
    }
  };

  const openNewCheckin = () => {
    const firstV = vehiclesState.data[0];
    setEditingCheckinId(null);
    setSelectedVehicleId(firstV?.id || '');
    setMileage(String(firstV?.mileage || 0));
    setFuelLevel('1/2');
    setSymptoms('');
    setDamageSummary('');
    setRepairCategory('body_paint');
    setPaymentType('cash');
    setExpectedFinishDate(todayBangkokISO());
    setUrgency('normal');
    setParkingBay('BAY-01');
    setValuables('');
    setChecklist(CHECKIN_CHECKLIST_ITEMS.map((c) => ({ key: c.key, label: c.label, condition: 'normal' })));
    setDamageMarkers([]);
    setCustomerSig('');
    setStaffSig('');
    setCheckinModalOpen(true);
  };

  const openEditCheckin = (chk: VehicleCheckin) => {
    setEditingCheckinId(chk.id);
    setSelectedVehicleId(chk.vehicleId);
    setMileage(String(chk.mileage || 0));
    setFuelLevel(chk.fuelLevel || '1/2');
    setSymptoms(chk.symptoms || '');
    setDamageSummary(chk.damageSummary || '');
    setRepairCategory(chk.repairCategory || 'body_paint');
    setPaymentType(chk.paymentType || 'cash');
    setExpectedFinishDate(chk.expectedFinishDate || todayBangkokISO());
    setUrgency(chk.urgency || 'normal');
    setParkingBay(chk.parkingBay || 'BAY-01');
    setValuables(chk.customerValuables || '');
    setChecklist(
      chk.checklist?.length
        ? chk.checklist
        : CHECKIN_CHECKLIST_ITEMS.map((c) => ({ key: c.key, label: c.label, condition: 'normal' })),
    );
    setDamageMarkers([]);
    setCustomerSig(chk.customerSignature || '');
    setStaffSig(chk.staffSignature || '');
    setCheckinModalOpen(true);
  };

  const handleSaveCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || saving) return;
    const veh = vehiclesState.data.find((v) => v.id === selectedVehicleId);
    if (!veh) {
      await Swal.fire({ icon: 'warning', title: 'กรุณาเลือกรถยนต์' });
      return;
    }

    if (!editingCheckinId) {
      const todayIso = todayBangkokISO();
      const dupCheckin = checkinsState.data.find(
        (c) => c.vehicleId === veh.id && String(c.checkinAt).slice(0, 10) === todayIso,
      );
      if (dupCheckin) {
        const confirmDup = await Swal.fire({
          icon: 'warning',
          title: 'พบใบรับรถของรถคันนี้ในวันนี้แล้ว',
          text: `พบเลขที่ ${dupCheckin.checkinNumber} (${dupCheckin.plateNumber}) ต้องการเปิดใบรับรถซ้ำเพิ่มหรือไม่?`,
          showCancelButton: true,
          confirmButtonText: 'ยืนยันสร้างเพิ่ม',
          cancelButtonText: 'ยกเลิก (ป้องกันซ้ำ)',
        });
        if (!confirmDup.isConfirmed) return;
      }
    }

    setSaving(true);
    try {
      const mileageNum = Number(mileage) || veh.mileage;
      if (editingCheckinId) {
        const existing = checkinsState.data.find((c) => c.id === editingCheckinId);
        await updateAuditDoc('vehicle_checkins', editingCheckinId, userProfile.id, {
          customerId: veh.customerId,
          customerName: veh.customerName,
          vehicleId: veh.id,
          plateNumber: veh.plateNumber,
          vehicleSummary: `${veh.brand} ${veh.model} (${veh.colorName})`,
          mileage: mileageNum,
          fuelLevel,
          symptoms,
          damageSummary,
          repairCategory,
          paymentType,
          expectedFinishDate,
          urgency,
          parkingBay,
          checklist,
          customerValuables: valuables,
          customerSignature: customerSig,
          staffSignature: staffSig,
          searchNormalized: normalizeThaiSearch(existing?.checkinNumber || '', veh.plateNumber, veh.customerName, symptoms),
        });
        setCheckinModalOpen(false);
        setEditingCheckinId(null);
        await Swal.fire({ icon: 'success', title: 'แก้ไขใบรับรถเข้าซ่อมสำเร็จ', timer: 1400, showConfirmButton: false });
      } else {
        const checkinId = makeDocId('chk');
        const checkinNumber = await generateDocumentNumber(orgId, branchId, userProfile.id, 'CHK');

        await createAuditDoc('vehicle_checkins', checkinId, orgId, branchId, userProfile.id, {
          checkinNumber,
          checkinAt: new Date().toISOString(),
          customerId: veh.customerId,
          customerName: veh.customerName,
          vehicleId: veh.id,
          plateNumber: veh.plateNumber,
          vehicleSummary: `${veh.brand} ${veh.model} (${veh.colorName})`,
          mileage: mileageNum,
          fuelLevel,
          symptoms,
          damageSummary,
          repairCategory,
          paymentType,
          advisorId: userProfile.id,
          advisorName: userProfile.displayName,
          expectedFinishDate,
          urgency,
          parkingBay,
          checklist,
          customerValuables: valuables,
          customerSignature: customerSig,
          staffSignature: staffSig,
          searchNormalized: normalizeThaiSearch(checkinNumber, veh.plateNumber, veh.customerName, symptoms),
        });

        // Save interactive damage coordinates
        if (damageMarkers.length > 0) {
          await createAuditDoc('damage_reports', makeDocId('dmg'), orgId, branchId, userProfile.id, {
            checkinId,
            vehicleId: veh.id,
            plateNumber: veh.plateNumber,
            markers: damageMarkers,
          });
        }

        // Append mileage log on vehicle
        const nextHist = [
          ...(veh.mileageHistory || []),
          { mileage: mileageNum, recordedAt: new Date().toISOString(), note: `รับรถ ${checkinNumber}` },
        ].slice(-30);
        await updateAuditDoc('vehicles', veh.id, userProfile.id, {
          mileage: mileageNum,
          mileageHistory: nextHist,
        });

        setCheckinModalOpen(false);
        await Swal.fire({ icon: 'success', title: 'รับรถเข้าซ่อมสำเร็จ', text: `เลขที่ ${checkinNumber}`, timer: 1600, showConfirmButton: false });
      }
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'ไม่สามารถรับรถได้', text: err instanceof Error ? err.message : '' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCheckin = async (chk: VehicleCheckin) => {
    if (!userProfile) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันการลบใบรับรถ ${chk.checkinNumber}?`,
      text: `${chk.plateNumber} · ${chk.customerName}`,
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'ลบใบรับรถ',
      cancelButtonText: 'ยกเลิก',
    });
    if (!confirm.isConfirmed) return;
    try {
      await softDeleteAuditDoc('vehicle_checkins', chk.id, orgId, branchId, userProfile.id, `ลบใบรับรถ ${chk.checkinNumber}`);
      await Swal.fire({ icon: 'success', title: 'ลบใบรับรถเรียบร้อย', timer: 1200, showConfirmButton: false });
    } catch (err) {
      await Swal.fire({ icon: 'error', title: 'ลบใบรับรถไม่สำเร็จ', text: err instanceof Error ? err.message : '' });
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !photoCheckin || !userProfile) return;
    try {
      setUploadProgress(5);
      await uploadGaragePhoto({
        orgId,
        branchId,
        userId: userProfile.id,
        userName: userProfile.displayName,
        jobId: photoCheckin.id,
        jobNumber: photoCheckin.checkinNumber,
        vehicleId: photoCheckin.vehicleId,
        category: photoCategory,
        file,
        publishToPortal,
        onProgress: setUploadProgress,
      });
      setUploadProgress(null);
      await Swal.fire({ icon: 'success', title: 'อัปโหลดภาพหลักฐานสำเร็จ', timer: 1300, showConfirmButton: false });
    } catch (err) {
      setUploadProgress(null);
      await Swal.fire({ icon: 'error', title: 'อัปโหลดล้มเหลว', text: err instanceof Error ? err.message : '' });
    }
  };

  const openPrintCheckin = (chk: VehicleCheckin) => {
    const cust = customersState.data.find((c) => c.id === chk.customerId);
    setA4Doc({
      docTitle: 'ใบรับรถเข้าซ่อม / VEHICLE CHECK-IN',
      docNumber: chk.checkinNumber,
      docDate: chk.checkinAt,
      customerName: chk.customerName,
      customerPhone: cust?.phone,
      customerAddress: cust?.address,
      vehiclePlate: chk.plateNumber,
      vehicleSummary: chk.vehicleSummary,
      mileage: chk.mileage,
      items: [
        {
          code: 'CHK',
          description: `อาการแจ้งซ่อม: ${chk.symptoms || '-'} | ความเสียหาย: ${chk.damageSummary || '-'}`,
          qty: 1,
          unit: 'คัน',
          unitPriceSatang: 0,
          totalSatang: 0,
        },
        ...chk.checklist
          .filter((c) => c.condition !== 'normal')
          .map((c) => ({
            code: c.condition.toUpperCase(),
            description: `ตรวจสภาพ: ${c.label} (${c.condition})`,
            qty: 1,
            unit: 'รายการ',
            unitPriceSatang: 0,
            totalSatang: 0,
          })),
      ],
      subtotalSatang: 0,
      discountSatang: 0,
      vatRate: 0,
      vatSatang: 0,
      grandTotalSatang: 0,
      notes: `ระดับน้ำมัน: ${chk.fuelLevel} | ช่องจอด: ${chk.parkingBay} | ทรัพย์สินลูกค้า: ${chk.customerValuables || 'ไม่มี'}`,
      qrValue: `${window.location.origin}/?portal=${chk.portalTokenId || chk.checkinNumber}`,
      customerSignature: chk.customerSignature,
      staffSignature: chk.staffSignature,
      referenceCollection: 'vehicle_checkins',
      referenceId: chk.id,
    });
  };

  const state = mode === 'appointments' ? appointmentsState : checkinsState;
  if (state.loading) return <LoadingState />;
  if (state.error) return <ErrorState message={state.error} onRetry={() => void state.reload()} />;

  if (mode === 'appointments') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
              {(['day', 'week', 'month'] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setApptView(v)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                    apptView === v ? 'bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {v === 'day' ? 'รายวัน' : v === 'week' ? 'รายสัปดาห์' : 'รายเดือน'}
                </button>
              ))}
            </div>
            <input
              type="date"
              value={apptDate}
              onChange={(e) => setApptDate(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
            />
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500">
              คิววันนี้ {appointmentsState.data.filter((a) => a.scheduledDate === apptDate).length} / 12 คัน
            </span>
            {can('appointments', 'create') && (
              <button
                onClick={openNewAppointment}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                จองคิวนัดหมาย
              </button>
            )}
          </div>
        </div>

        {visibleAppointments.length === 0 ? (
          <EmptyState
            title="ไม่มีรายการนัดหมายในช่วงเวลานี้"
            description="สร้างนัดหมายรับรถ ประเมินราคา หรือทำสี พร้อมป้องกันการจองช่องซ่อมซ้ำอัตโนมัติ"
            actionLabel="จองคิวนัดหมายใหม่"
            onAction={openNewAppointment}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleAppointments.map((a) => (
              <div key={a.id} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-[#2563EB]">{a.appointmentCode}</span>
                  <span className="text-slate-500">{formatThaiDate(a.scheduledDate, calendar)} · {a.startTime}</span>
                </div>
                <div className="text-sm font-bold">{a.plateNumber} · {a.customerName}</div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {APPOINTMENT_TYPE_LABELS[a.appointmentType]} · {a.bayName} ({a.durationMinutes} นาที)
                </div>
                {a.description && <p className="text-xs text-slate-500">{a.description}</p>}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">ผู้รับผิดชอบ: {a.assigneeName || '-'}</span>
                  <div className="flex items-center gap-1.5">
                    {a.status === 'active' && (
                      <button
                        onClick={() => void updateAuditDoc('appointments', a.id, userProfile!.id, { status: 'completed' })}
                        className="inline-flex items-center gap-1 text-[#22C55E] font-medium hover:underline mr-1"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        เช็กอิน
                      </button>
                    )}
                    {can('appointments', 'edit') && (
                      <button
                        type="button"
                        onClick={() => openEditAppointment(a)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] font-medium hover:border-[#2563EB] hover:text-[#2563EB]"
                      >
                        <Edit3 className="h-3 w-3" /> แก้ไข
                      </button>
                    )}
                    {can('appointments', 'delete') && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteAppointment(a)}
                        className="inline-flex items-center gap-1 rounded border border-red-200 dark:border-red-900/50 px-2 py-0.5 text-[11px] font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3 w-3" /> ลบ
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {apptModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
              <h3 className="text-base font-bold mb-4 flex items-center gap-2">
                <Calendar className="h-5 w-5 text-[#2563EB]" />
                {editingApptId ? 'แก้ไขนัดหมายและช่องซ่อม' : 'สร้างนัดหมายและจองช่องซ่อม'}
              </h3>
              <form onSubmit={handleSaveAppointment} className="space-y-3 text-xs">
                <div>
                  <label className="block mb-1 font-medium">รถยนต์ *</label>
                  <select
                    value={apptForm.vehicleId}
                    onChange={(e) => setApptForm({ ...apptForm, vehicleId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    required
                  >
                    <option value="">-- เลือกรถยนต์ --</option>
                    {vehiclesState.data.map((v) => (
                      <option key={v.id} value={v.id}>{v.plateNumber} · {v.brand} {v.model} ({v.customerName})</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block mb-1 font-medium">ประเภทนัดหมาย</label>
                    <select
                      value={apptForm.appointmentType}
                      onChange={(e) => setApptForm({ ...apptForm, appointmentType: e.target.value as AppointmentType })}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    >
                      {(Object.keys(APPOINTMENT_TYPE_LABELS) as AppointmentType[]).map((k) => (
                        <option key={k} value={k}>{APPOINTMENT_TYPE_LABELS[k]}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">ช่องซ่อม</label>
                    <select
                      value={apptForm.bayId}
                      onChange={(e) => setApptForm({ ...apptForm, bayId: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    >
                      {baysState.data.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">วันที่นัด</label>
                    <input
                      type="date"
                      value={apptForm.scheduledDate}
                      onChange={(e) => setApptForm({ ...apptForm, scheduledDate: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">เวลาเริ่ม / ระยะเวลา (นาที)</label>
                    <div className="flex gap-2">
                      <input
                        type="time"
                        value={apptForm.startTime}
                        onChange={(e) => setApptForm({ ...apptForm, startTime: e.target.value })}
                        className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2"
                      />
                      <input
                        type="number"
                        min={15}
                        step={15}
                        value={apptForm.durationMinutes}
                        onChange={(e) => setApptForm({ ...apptForm, durationMinutes: Number(e.target.value) })}
                        className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2"
                      />
                    </div>
                  </div>
                </div>
                <div>
                  <label className="block mb-1 font-medium">รายละเอียด</label>
                  <textarea
                    rows={2}
                    value={apptForm.description}
                    onChange={(e) => setApptForm({ ...apptForm, description: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <button type="button" onClick={() => setApptModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
                  <button type="submit" disabled={saving} className="rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white">
                    {saving ? 'กำลังบันทึก...' : 'ยืนยันการจองคิว'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Vehicle Check-in Screen
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-xs text-slate-500">
          รายการรับรถทั้งหมด {checkinsState.data.length} รายการ
        </div>
        {can('checkins', 'create') && (
          <button
            onClick={openNewCheckin}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            รับรถเข้าซ่อมใหม่
          </button>
        )}
      </div>

      {checkinsState.data.length === 0 ? (
        <EmptyState
          title="ยังไม่มีใบรับรถเข้าซ่อม"
          description="บันทึกรับรถพร้อม 19 จุดตรวจสภาพ แผนผังระบุตำแหน่งความเสียหาย ลายเซ็น และภาพถ่ายจากกล้องมือถือ"
          actionLabel="สร้างใบรับรถใบแรก"
          onAction={openNewCheckin}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {checkinsState.data.map((chk) => {
            const jobPhotos = photosState.data.filter((p) => p.jobId === chk.id);
            const beforePhoto = jobPhotos.find((p) => p.category === 'before_checkin' || p.category === 'damage');
            const afterPhoto = jobPhotos.find((p) => p.category === 'after_repair' || p.category === 'delivery');
            return (
              <div key={chk.id} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-xs font-mono font-semibold text-[#2563EB]">{chk.checkinNumber}</div>
                    <div className="text-sm font-bold">{chk.plateNumber} · {chk.vehicleSummary}</div>
                    <div className="text-xs text-slate-500">ลูกค้า: {chk.customerName} · ไมล์ {chk.mileage.toLocaleString()} กม.</div>
                  </div>
                  <span className="text-xs font-medium text-[#F59E0B]">
                    {chk.paymentType === 'insurance' ? 'เคลมประกัน' : 'ซ่อมเงินสด'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">อาการ: {chk.symptoms || '-'}</p>

                {beforePhoto && afterPhoto && (
                  <BeforeAfterSlider beforeUrl={beforePhoto.imageUrl} afterUrl={afterPhoto.imageUrl} />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <span className="text-slate-400">
                    รับรถเมื่อ {formatThaiDate(chk.checkinAt, calendar, true)} · รูปภาพ {jobPhotos.length} รูป
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => setPhotoCheckin(chk)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      ถ่าย/อัปโหลดภาพ
                    </button>
                    <button
                      onClick={() => openPrintCheckin(chk)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0F172A] dark:bg-[#2563EB] text-white px-2.5 py-1.5"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      พิมพ์ใบรับรถ A4
                    </button>
                    {can('checkins', 'edit') && (
                      <button
                        type="button"
                        onClick={() => openEditCheckin(chk)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 font-medium hover:border-[#2563EB] hover:text-[#2563EB]"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> แก้ไข
                      </button>
                    )}
                    {can('checkins', 'delete') && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteCheckin(chk)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/50 px-2.5 py-1.5 font-medium text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> ลบ
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Check-in Full Modal */}
      {checkinModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-6 overflow-y-auto">
          <div className="w-full max-w-4xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 my-auto max-h-[92vh] overflow-y-auto">
            <h3 className="text-base font-bold mb-4 flex items-center gap-2">
              <CarFront className="h-5 w-5 text-[#2563EB]" />
              {editingCheckinId ? 'แก้ไขใบรับรถเข้าซ่อม' : 'แบบฟอร์มรับรถเข้าซ่อม (Vehicle Check-in & Interactive Damage Map)'}
            </h3>
            <form onSubmit={handleSaveCheckin} className="space-y-5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block mb-1 font-medium">เลือกรถยนต์ *</label>
                  <select
                    value={selectedVehicleId}
                    onChange={(e) => {
                      setSelectedVehicleId(e.target.value);
                      const found = vehiclesState.data.find((v) => v.id === e.target.value);
                      if (found) setMileage(String(found.mileage));
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    required
                  >
                    <option value="">-- เลือกรถยนต์ --</option>
                    {vehiclesState.data.map((v) => (
                      <option key={v.id} value={v.id}>{v.plateNumber} · {v.brand} {v.model} ({v.customerName})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">เลขไมล์ล่าสุด (กม.)</label>
                  <input type="number" value={mileage} onChange={(e) => setMileage(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 tabular-nums" />
                </div>
                <div>
                  <label className="block mb-1 font-medium">ระดับน้ำมัน</label>
                  <select value={fuelLevel} onChange={(e) => setFuelLevel(e.target.value as VehicleCheckin['fuelLevel'])} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    {(['E', '1/4', '1/2', '3/4', 'F'] as const).map((lv) => (
                      <option key={lv} value={lv}>{lv}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">ประเภทงานซ่อม</label>
                  <select value={repairCategory} onChange={(e) => setRepairCategory(e.target.value as VehicleCheckin['repairCategory'])} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    <option value="body_paint">เคาะตัวถังและพ่นสี</option>
                    <option value="engine">เครื่องยนต์/ช่วงล่าง</option>
                    <option value="maintenance">เช็กระยะ</option>
                    <option value="electrical">ระบบไฟฟ้า/EV</option>
                    <option value="other">อื่น ๆ</option>
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">ประเภทการชำระ</label>
                  <select value={paymentType} onChange={(e) => setPaymentType(e.target.value as VehicleCheckin['paymentType'])} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    <option value="cash">ซ่อมเงินสด</option>
                    <option value="insurance">เคลมประกันภัย</option>
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">วันที่คาดว่าจะเสร็จ</label>
                  <input type="date" value={expectedFinishDate} onChange={(e) => setExpectedFinishDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
                <div>
                  <label className="block mb-1 font-medium">ความเร่งด่วน</label>
                  <select value={urgency} onChange={(e) => setUrgency(e.target.value as VehicleCheckin['urgency'])} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    <option value="normal">ปกติ</option>
                    <option value="high">ด่วน</option>
                    <option value="urgent">ด่วนมาก</option>
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">ช่องจอดรถ</label>
                  <input value={parkingBay} onChange={(e) => setParkingBay(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 font-medium">อาการเสีย / สิ่งที่ลูกค้าแจ้ง *</label>
                  <textarea rows={2} required value={symptoms} onChange={(e) => setSymptoms(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
                <div>
                  <label className="block mb-1 font-medium">รายละเอียดความเสียหาย / ทรัพย์สินฝากไว้</label>
                  <textarea rows={2} value={damageSummary} onChange={(e) => setDamageSummary(e.target.value)} placeholder="ระบุจุดเสียหายหรือทรัพย์สินในรถ" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
              </div>

              {/* 19-point Checklist */}
              <div className="space-y-2">
                <div className="font-semibold">รายการตรวจสภาพรถก่อนรับเข้าซ่อม (19 จุด)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {checklist.map((item, idx) => (
                    <div key={item.key} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1.5">
                      <span className="truncate">{item.label}</span>
                      <select
                        value={item.condition}
                        onChange={(e) => {
                          const next = [...checklist];
                          next[idx] = { ...item, condition: e.target.value as CheckinChecklistItem['condition'] };
                          setChecklist(next);
                        }}
                        className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-[11px]"
                      >
                        <option value="normal">ปกติ</option>
                        <option value="damaged">เสียหาย</option>
                        <option value="missing">สูญหาย</option>
                        <option value="na">ไม่มี</option>
                      </select>
                    </div>
                  ))}
                </div>
                <input
                  type="text"
                  value={valuables}
                  onChange={(e) => setValuables(e.target.value)}
                  placeholder="ระบุรายการทรัพย์สินที่ลูกค้าฝากไว้ (ถ้ามี)"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>

              {/* Interactive Damage Diagram */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <div className="font-semibold mb-2">แผนผังระบุตำแหน่งความเสียหาย (Interactive Damage Map)</div>
                <DamageDiagram markers={damageMarkers} onChange={setDamageMarkers} />
              </div>

              {/* Touch Signatures */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-200 dark:border-slate-800 pt-4">
                <SignaturePad label="ลายเซ็นลูกค้า / ผู้ส่งรถ" value={customerSig} onChange={setCustomerSig} />
                <SignaturePad label="ลายเซ็นพนักงานรับรถ" value={staffSig} onChange={setStaffSig} />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setCheckinModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2">ยกเลิก</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-[#2563EB] px-5 py-2 font-semibold text-white">
                  {saving ? 'กำลังบันทึก...' : 'บันทึกใบรับรถเข้าซ่อม'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mobile Camera / Photo Evidence Upload Modal */}
      {photoCheckin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h3 className="text-sm font-bold">ถ่ายภาพและจัดเก็บหลักฐาน · {photoCheckin.checkinNumber}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block mb-1 font-medium">หมวดหมู่ภาพ</label>
                <select value={photoCategory} onChange={(e) => setPhotoCategory(e.target.value as PhotoCategory)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                  {(Object.keys(PHOTO_CATEGORY_LABELS) as PhotoCategory[]).map((k) => (
                    <option key={k} value={k}>{PHOTO_CATEGORY_LABELS[k]}</option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 pt-5">
                <input type="checkbox" checked={publishToPortal} onChange={(e) => setPublishToPortal(e.target.checked)} />
                <span>เผยแพร่ให้ลูกค้าดูใน Portal</span>
              </label>
            </div>
            <label className="block w-full cursor-pointer rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 p-6 text-center hover:border-[#2563EB]">
              <Camera className="h-6 w-6 mx-auto text-[#2563EB] mb-2" />
              <div className="text-xs font-medium">แตะเพื่อถ่ายภาพจากกล้องมือถือ หรือเลือกไฟล์ภาพ</div>
              <input type="file" accept="image/*" capture="environment" onChange={(e) => void handlePhotoUpload(e)} className="hidden" />
            </label>
            {uploadProgress !== null && (
              <div className="text-xs text-[#2563EB]">กำลังบีบอัดและอัปโหลด... {uploadProgress}%</div>
            )}
            <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto">
              {photosState.data
                .filter((p) => p.jobId === photoCheckin.id)
                .map((p) => (
                  <div key={p.id} className="rounded border border-slate-200 dark:border-slate-700 overflow-hidden">
                    <img src={p.imageUrl} alt={p.category} referrerPolicy="no-referrer" className="w-full h-20 object-cover" />
                    <div className="p-1 text-[10px] truncate">{PHOTO_CATEGORY_LABELS[p.category]}</div>
                  </div>
                ))}
            </div>
            <div className="flex justify-end">
              <button onClick={() => setPhotoCheckin(null)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs">ปิด</button>
            </div>
          </div>
        </div>
      )}

      <A4DocumentModal docData={a4Doc} onClose={() => setA4Doc(null)} />
    </div>
  );
};
