import React, { useState } from 'react';
import { Search, X, ArrowRight } from 'lucide-react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { normalizeThaiSearch } from '../../lib/formatters';
import type { MenuId } from '../../types/garage';

interface SearchHit {
  id: string;
  category: string;
  menu: MenuId;
  title: string;
  subtitle: string;
}

export const GlobalSearchModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onNavigate: (menu: MenuId) => void;
}> = ({ open, onClose, onNavigate }) => {
  const { userProfile } = useAuth();
  const [term, setTerm] = useState('');
  const [searching, setSearching] = useState(false);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  if (!open) return null;

  const runSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || !term.trim()) return;
    setSearching(true);
    setHasSearched(true);
    const norm = normalizeThaiSearch(term);
    const orgId = userProfile.organizationId;

    const targets: Array<{ col: string; cat: string; menu: MenuId; titleKey: string; subKey: string }> = [
      { col: 'customers', cat: 'ลูกค้า', menu: 'customers', titleKey: 'fullName', subKey: 'phone' },
      { col: 'vehicles', cat: 'รถยนต์', menu: 'vehicles', titleKey: 'plateNumber', subKey: 'vin' },
      { col: 'job_orders', cat: 'ใบสั่งซ่อม', menu: 'job_orders', titleKey: 'jobNumber', subKey: 'plateNumber' },
      { col: 'quotations', cat: 'ใบเสนอราคา', menu: 'quotations', titleKey: 'quotationNumber', subKey: 'plateNumber' },
      { col: 'insurance_claims', cat: 'เคลมประกัน', menu: 'insurance', titleKey: 'claimNumber', subKey: 'plateNumber' },
      { col: 'invoices', cat: 'ใบแจ้งหนี้', menu: 'accounting', titleKey: 'invoiceNumber', subKey: 'customerName' },
      { col: 'products', cat: 'อะไหล่/วัสดุ', menu: 'inventory', titleKey: 'name', subKey: 'itemCode' },
      { col: 'employees', cat: 'ช่าง/พนักงาน', menu: 'employees', titleKey: 'fullName', subKey: 'specialty' },
    ];

    try {
      const results: SearchHit[] = [];
      await Promise.all(
        targets.map(async (t) => {
          const q = query(
            collection(db, t.col),
            where('organizationId', '==', orgId),
            limit(40),
          );
          const snap = await getDocs(q);
          for (const d of snap.docs) {
            const raw = d.data() as Record<string, unknown>;
            if (raw.isDeleted === true) continue;
            const hay = normalizeThaiSearch(
              String(raw.searchNormalized || ''),
              String(raw[t.titleKey] || ''),
              String(raw[t.subKey] || ''),
              String(raw.customerName || ''),
              String(raw.plateNumber || ''),
              String(raw.receiptNumber || ''),
            );
            if (hay.includes(norm)) {
              results.push({
                id: d.id,
                category: t.cat,
                menu: t.menu,
                title: String(raw[t.titleKey] || d.id),
                subtitle: String(raw[t.subKey] || raw.customerName || ''),
              });
            }
          }
        }),
      );
      setHits(results);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-16">
      <div className="w-full max-w-2xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <form onSubmit={runSearch} className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-3">
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="ค้นหา ทะเบียนรถ, VIN, ชื่อลูกค้า, เบอร์โทร, เลขใบงาน, ใบเสนอราคา, เคลม, รหัสอะไหล่..."
            className="flex-1 bg-transparent text-sm text-[#0F172A] dark:text-white outline-none"
          />
          <button
            type="submit"
            disabled={searching}
            className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap"
          >
            {searching ? 'กำลังค้นหา...' : 'ค้นหา'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </form>

        <div className="max-h-96 overflow-y-auto p-3">
          {!hasSearched ? (
            <p className="py-8 text-center text-xs text-slate-400">
              พิมพ์คำค้นหาแล้วกด Enter หรือปุ่ม "ค้นหา" เพื่อค้นหาข้ามโมดูลจากฐานข้อมูลจริง
            </p>
          ) : hits.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              ไม่พบข้อมูลที่ตรงกับ "{term}"
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {hits.map((hit) => (
                <button
                  key={`${hit.category}_${hit.id}`}
                  onClick={() => {
                    onNavigate(hit.menu);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs text-[#2563EB] font-medium">{hit.category}</div>
                    <div className="text-sm font-semibold text-[#0F172A] dark:text-white truncate">{hit.title}</div>
                    {hit.subtitle && (
                      <div className="text-xs text-slate-500 truncate">{hit.subtitle}</div>
                    )}
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
