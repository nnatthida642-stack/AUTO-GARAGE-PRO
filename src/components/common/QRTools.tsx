import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, X } from 'lucide-react';

export const QRCodeDisplay: React.FC<{ value: string; size?: number; label?: string }> = ({
  value,
  size = 112,
  label,
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    if (!value) return;
    QRCode.toDataURL(value, { width: size * 2, margin: 1 })
      .then(setDataUrl)
      .catch(() => setDataUrl(''));
  }, [value, size]);

  if (!dataUrl) return null;

  return (
    <div className="inline-flex flex-col items-center gap-1">
      <img
        src={dataUrl}
        alt={label || 'QR Code'}
        style={{ width: size, height: size }}
        className="rounded border border-slate-200 bg-white p-1"
      />
      {label && <span className="text-[11px] text-slate-500">{label}</span>}
    </div>
  );
};

export const QRScannerModal: React.FC<{
  open: boolean;
  title?: string;
  onClose: () => void;
  onScan: (decodedText: string) => void;
}> = ({ open, title = 'สแกน QR Code / Barcode', onClose, onScan }) => {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const regionId = 'agp-qr-reader';

  useEffect(() => {
    if (!open) return;
    let active = true;
    const scanner = new Html5Qrcode(regionId);
    scannerRef.current = scanner;

    scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          if (!active) return;
          active = false;
          onScan(decodedText);
          void scanner.stop().catch(() => undefined);
          onClose();
        },
        () => undefined,
      )
      .catch((err) => {
        setErrorMsg(
          err instanceof Error
            ? `ไม่สามารถเปิดกล้องได้: ${err.message}`
            : 'กรุณาอนุญาตการใช้งานกล้องบนเบราว์เซอร์',
        );
      });

    return () => {
      active = false;
      if (scannerRef.current?.isScanning) {
        void scannerRef.current.stop().catch(() => undefined);
      }
    };
  }, [open, onClose, onScan]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A] dark:text-white">
            <Camera className="h-4 w-4 text-[#2563EB]" />
            <span>{title}</span>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div id={regionId} className="w-full overflow-hidden rounded-lg bg-slate-950 min-h-[260px]" />
        {errorMsg && (
          <p className="mt-3 text-xs text-[#EF4444] text-center">{errorMsg}</p>
        )}
      </div>
    </div>
  );
};
