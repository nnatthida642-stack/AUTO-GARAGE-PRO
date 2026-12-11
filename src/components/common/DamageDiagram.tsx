import React, { useState } from 'react';
import { Trash2, PlusCircle } from 'lucide-react';
import { DAMAGE_TYPE_LABELS } from '../../lib/constants';
import { formatTHB, fromSatang, toSatang } from '../../lib/formatters';
import type { DamageMarker, DamageType, DamageView } from '../../types/garage';

interface DamageDiagramProps {
  markers: DamageMarker[];
  onChange: (markers: DamageMarker[]) => void;
  readOnly?: boolean;
}

const VIEW_LABELS: Record<DamageView, string> = {
  top: 'ด้านบน (Top)',
  front: 'ด้านหน้า (Front)',
  rear: 'ด้านหลัง (Rear)',
  left: 'ด้านซ้าย (Left)',
  right: 'ด้านขวา (Right)',
};

const SEVERITY_COLORS: Record<DamageMarker['severity'], string> = {
  low: '#38BDF8',
  medium: '#F59E0B',
  high: '#F97316',
  critical: '#EF4444',
};

const SEVERITY_LABELS: Record<DamageMarker['severity'], string> = {
  low: 'เล็กน้อย',
  medium: 'ปานกลาง',
  high: 'รุนแรง',
  critical: 'เร่งด่วน/โครงสร้าง',
};

export const DamageDiagram: React.FC<DamageDiagramProps> = ({ markers, onChange, readOnly = false }) => {
  const [activeView, setActiveView] = useState<DamageView>('top');
  const [activePhase, setActivePhase] = useState<'before' | 'after'>('before');
  const [damageType, setDamageType] = useState<DamageType>('dent');
  const [severity, setSeverity] = useState<DamageMarker['severity']>('medium');
  const [estCostBaht, setEstCostBaht] = useState<string>('2500');
  const [note, setNote] = useState<string>('');

  const viewMarkers = markers.filter((m) => m.view === activeView && m.phase === activePhase);

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (readOnly) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPercent = Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10;
    const yPercent = Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10;

    const newMarker: DamageMarker = {
      id: `dmg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      view: activeView,
      xPercent,
      yPercent,
      damageType,
      severity,
      estimatedCostSatang: toSatang(Number(estCostBaht) || 0),
      note: note.trim() || DAMAGE_TYPE_LABELS[damageType],
      phase: activePhase,
    };
    onChange([...markers, newMarker]);
    setNote('');
  };

  const removeMarker = (id: string) => {
    if (readOnly) return;
    onChange(markers.filter((m) => m.id !== id));
  };

  const renderBlueprintSvg = () => {
    switch (activeView) {
      case 'top':
        return (
          <g stroke="currentColor" strokeWidth="2" fill="none" className="text-slate-400 dark:text-slate-500">
            <rect x="65" y="25" width="170" height="350" rx="45" />
            <rect x="82" y="95" width="136" height="65" rx="12" />
            <rect x="88" y="168" width="124" height="90" rx="8" />
            <rect x="84" y="266" width="132" height="48" rx="10" />
            <line x1="65" y1="155" x2="45" y2="145" />
            <line x1="235" y1="155" x2="255" y2="145" />
            <line x1="65" y1="210" x2="235" y2="210" strokeDasharray="4 4" />
            <text x="150" y="18" textAnchor="middle" className="fill-slate-400 text-[10px] stroke-none">หน้า</text>
            <text x="150" y="392" textAnchor="middle" className="fill-slate-400 text-[10px] stroke-none">หลัง</text>
          </g>
        );
      case 'front':
        return (
          <g stroke="currentColor" strokeWidth="2" fill="none" className="text-slate-400 dark:text-slate-500">
            <path d="M55 240 L70 165 L100 110 L200 110 L230 165 L245 240 Z" />
            <rect x="60" y="240" width="180" height="45" rx="10" />
            <rect x="96" y="122" width="108" height="42" rx="6" />
            <rect x="110" y="205" width="80" height="24" rx="4" />
            <circle cx="82" cy="215" r="14" />
            <circle cx="218" cy="215" r="14" />
            <rect x="66" y="285" width="28" height="25" rx="4" />
            <rect x="206" y="285" width="28" height="25" rx="4" />
          </g>
        );
      case 'rear':
        return (
          <g stroke="currentColor" strokeWidth="2" fill="none" className="text-slate-400 dark:text-slate-500">
            <path d="M55 240 L70 165 L100 115 L200 115 L230 165 L245 240 Z" />
            <rect x="60" y="240" width="180" height="45" rx="10" />
            <rect x="96" y="125" width="108" height="38" rx="6" />
            <rect x="68" y="195" width="38" height="18" rx="3" />
            <rect x="194" y="195" width="38" height="18" rx="3" />
            <rect x="122" y="205" width="56" height="22" rx="3" />
            <rect x="66" y="285" width="28" height="25" rx="4" />
            <rect x="206" y="285" width="28" height="25" rx="4" />
          </g>
        );
      case 'left':
      case 'right':
        return (
          <g stroke="currentColor" strokeWidth="2" fill="none" className="text-slate-400 dark:text-slate-500">
            <path d="M30 225 L45 185 L95 170 L135 125 L220 125 L265 170 L280 225 Z" />
            <circle cx="80" cy="235" r="24" />
            <circle cx="225" cy="235" r="24" />
            <line x1="155" y1="125" x2="155" y2="225" />
            <line x1="100" y1="170" x2="255" y2="170" />
            <text x="150" y="108" textAnchor="middle" className="fill-slate-400 text-[10px] stroke-none">
              {activeView === 'left' ? 'ฝั่งซ้ายตัวรถ' : 'ฝั่งขวาตัวรถ'}
            </text>
          </g>
        );
    }
  };

  const beforeCount = markers.filter((m) => m.phase === 'before').length;
  const afterCount = markers.filter((m) => m.phase === 'after').length;
  const totalEst = markers
    .filter((m) => m.phase === 'before')
    .reduce((acc, m) => acc + (m.estimatedCostSatang || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          {(Object.keys(VIEW_LABELS) as DamageView[]).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setActiveView(v)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeView === v
                  ? 'bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0F172A]'
              }`}
            >
              {VIEW_LABELS[v]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setActivePhase('before')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              activePhase === 'before'
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            ก่อนซ่อม ({beforeCount})
          </button>
          <button
            type="button"
            onClick={() => setActivePhase('after')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              activePhase === 'after'
                ? 'bg-[#22C55E] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            หลังซ่อม ({afterCount})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 flex flex-col items-center">
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
            {readOnly ? 'ตำแหน่งจุดเสียหายที่บันทึกไว้' : 'แตะหรือคลิกบนแผนผังตัวรถเพื่อปักหมุดตำแหน่งความเสียหาย'}
          </p>
          <svg
            viewBox="0 0 300 400"
            onClick={handleSvgClick}
            className={`w-full max-w-[280px] h-[340px] select-none ${readOnly ? '' : 'cursor-crosshair'}`}
          >
            {renderBlueprintSvg()}
            {viewMarkers.map((m, idx) => (
              <g key={m.id} transform={`translate(${(m.xPercent / 100) * 300}, ${(m.yPercent / 100) * 400})`}>
                <circle r="11" fill={SEVERITY_COLORS[m.severity]} fillOpacity="0.9" stroke="#FFFFFF" strokeWidth="2" />
                <text y="3.5" textAnchor="middle" className="fill-white text-[10px] font-bold">
                  {idx + 1}
                </text>
              </g>
            ))}
          </svg>
        </div>

        <div className="lg:col-span-6 space-y-4">
          {!readOnly && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A] dark:text-white">
                <PlusCircle className="h-4 w-4 text-[#2563EB]" />
                <span>ตั้งค่าหมุดความเสียหายก่อนคลิกบนภาพ</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">ประเภทความเสียหาย</label>
                  <select
                    value={damageType}
                    onChange={(e) => setDamageType(e.target.value as DamageType)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs"
                  >
                    {(Object.keys(DAMAGE_TYPE_LABELS) as DamageType[]).map((dt) => (
                      <option key={dt} value={dt}>
                        {DAMAGE_TYPE_LABELS[dt]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">ระดับความรุนแรง</label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as DamageMarker['severity'])}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs"
                  >
                    {(Object.keys(SEVERITY_LABELS) as DamageMarker['severity'][]).map((sv) => (
                      <option key={sv} value={sv}>
                        {SEVERITY_LABELS[sv]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">ประเมินค่าซ่อมเบื้องต้น (บาท)</label>
                  <input
                    type="number"
                    min="0"
                    value={estCostBaht}
                    onChange={(e) => setEstCostBaht(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">หมายเหตุ</label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="เช่น กันชนหน้าขวาครูด"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#0F172A] dark:text-white">
                รายการจุดเสียหาย ({VIEW_LABELS[activeView]} · {activePhase === 'before' ? 'ก่อนซ่อม' : 'หลังซ่อม'})
              </span>
              <span className="text-xs font-semibold text-[#2563EB] tabular-nums">
                ประเมินรวม {formatTHB(totalEst)}
              </span>
            </div>

            {viewMarkers.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                ยังไม่มีจุดเสียหายในมุมมองนี้
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
                {viewMarkers.map((m, idx) => (
                  <div key={m.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-[#0F172A] dark:text-slate-100 truncate">
                        #{idx + 1} · {DAMAGE_TYPE_LABELS[m.damageType]} · {SEVERITY_LABELS[m.severity]}
                      </div>
                      <div className="text-slate-500 truncate">
                        {m.note} · พิกัด ({m.xPercent}%, {m.yPercent}%) · {formatTHB(m.estimatedCostSatang)}
                      </div>
                    </div>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => removeMarker(m.id)}
                        className="p-1.5 text-slate-400 hover:text-[#EF4444]"
                        title="ลบจุด"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {markers.some((m) => m.phase === 'before') && (
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between px-1">
              <span>สรุปรวมทั้งหมด: ก่อนซ่อม {beforeCount} จุด / หลังซ่อม {afterCount} จุด</span>
              <span className="tabular-nums font-medium">
                ~{formatNumber(fromSatang(totalEst))} บาท
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

function formatNumber(n: number): string {
  return new Intl.NumberFormat('th-TH').format(n);
}
