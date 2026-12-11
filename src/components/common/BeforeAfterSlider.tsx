import React, { useState } from 'react';

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeLabel?: string;
  afterLabel?: string;
}

export const BeforeAfterSlider: React.FC<BeforeAfterSliderProps> = ({
  beforeUrl,
  afterUrl,
  beforeLabel = 'ก่อนซ่อม',
  afterLabel = 'หลังซ่อม',
}) => {
  const [position, setPosition] = useState(50);

  return (
    <div className="space-y-2">
      <div className="relative w-full aspect-video overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 select-none">
        <img
          src={afterUrl}
          alt={afterLabel}
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ width: `${position}%` }}
        >
          <img
            src={beforeUrl}
            alt={beforeLabel}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover max-w-none"
            style={{ width: '100vw', maxWidth: '100%' }}
          />
        </div>
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-white shadow-md"
          style={{ left: `${position}%` }}
        />
        <span className="absolute top-3 left-3 rounded bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white">
          {beforeLabel}
        </span>
        <span className="absolute top-3 right-3 rounded bg-[#22C55E]/90 px-2 py-0.5 text-[11px] font-medium text-white">
          {afterLabel}
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={position}
        onChange={(e) => setPosition(Number(e.target.value))}
        className="w-full accent-[#2563EB]"
        aria-label="เลื่อนเปรียบเทียบภาพก่อนและหลังซ่อม"
      />
    </div>
  );
};
