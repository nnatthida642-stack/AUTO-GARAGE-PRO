import React from 'react';
import { AlertCircle, Inbox, Plus, RotateCcw } from 'lucide-react';

export const LoadingState: React.FC<{ label?: string }> = ({ label = 'กำลังโหลดข้อมูลจากฐานข้อมูล...' }) => (
  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8">
    <div className="space-y-3 animate-pulse">
      <div className="h-4 w-1/3 rounded bg-slate-200 dark:bg-slate-800" />
      <div className="h-10 w-full rounded bg-slate-100 dark:bg-slate-800/60" />
      <div className="h-10 w-full rounded bg-slate-100 dark:bg-slate-800/60" />
      <div className="h-10 w-3/4 rounded bg-slate-100 dark:bg-slate-800/60" />
    </div>
    <p className="mt-4 text-center text-xs text-slate-500 dark:text-slate-400">{label}</p>
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
      <Inbox className="h-6 w-6" />
    </div>
    <h3 className="text-base font-semibold text-[#0F172A] dark:text-white">{title}</h3>
    <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">{description}</p>
    {actionLabel && onAction && (
      <button
        onClick={onAction}
        className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
      >
        <Plus className="h-4 w-4" />
        {actionLabel}
      </button>
    )}
  </div>
);

export const ErrorState: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => (
  <div className="rounded-xl bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/50 p-6 text-center">
    <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-red-50 dark:bg-red-950/60 text-[#EF4444]">
      <AlertCircle className="h-5 w-5" />
    </div>
    <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">ไม่สามารถดึงข้อมูลได้</h3>
    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 break-words max-w-lg mx-auto">{message}</p>
    {onRetry && (
      <button
        onClick={onRetry}
        className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        ลองใหม่อีกครั้ง
      </button>
    )}
  </div>
);
