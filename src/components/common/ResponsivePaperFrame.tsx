import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';

interface ResponsivePaperFrameProps {
  children: React.ReactNode;
  baseWidth?: number;
  className?: string;
}

/**
 * Keeps A4 / Thai bill documents at a fixed crisp paper width (`baseWidth`)
 * and proportionally scales them to fit desktop, tablet, and mobile viewports
 * without squeezing columns or breaking line layout, while printing at 1:1 A4 size.
 */
export const ResponsivePaperFrame: React.FC<ResponsivePaperFrameProps> = ({
  children,
  baseWidth = 780,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(baseWidth);
  const [naturalHeight, setNaturalHeight] = useState<number>(0);
  const [zoomMode, setZoomMode] = useState<'fit' | 'actual'>('fit');

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateWidth = () => {
      const next = el.clientWidth;
      if (next > 0) setContainerWidth(next);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = sheetRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateHeight = () => {
      setNaturalHeight(el.scrollHeight || el.offsetHeight || 0);
    };
    updateHeight();
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children]);

  const needsScale = containerWidth > 0 && containerWidth < baseWidth;
  const scale = needsScale && zoomMode === 'fit' ? containerWidth / baseWidth : 1;
  const scaledWidth = needsScale && zoomMode === 'fit' ? Math.floor(baseWidth * scale) : undefined;
  const scaledHeight =
    needsScale && zoomMode === 'fit' && naturalHeight > 0
      ? Math.ceil(naturalHeight * scale)
      : undefined;

  return (
    <div ref={containerRef} className={`w-full ${className}`}>
      {needsScale && (
        <div className="no-print mb-2 flex items-center justify-between gap-2 rounded-lg bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1.5 text-[11px] text-slate-600 dark:text-slate-300">
          <span>
            {zoomMode === 'fit'
              ? `ย่อพอดีหน้าจอ (${Math.round(scale * 100)}%)`
              : 'ขนาดจริง 100% (เลื่อนซ้าย-ขวาได้)'}
          </span>
          <button
            type="button"
            onClick={() => setZoomMode((m) => (m === 'fit' ? 'actual' : 'fit'))}
            className="inline-flex items-center gap-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1 font-semibold text-[#2563EB] shadow-xs"
          >
            {zoomMode === 'fit' ? (
              <>
                <Maximize2 className="h-3 w-3" /> ขยาย 100%
              </>
            ) : (
              <>
                <Minimize2 className="h-3 w-3" /> พอดีหน้าจอ
              </>
            )}
          </button>
        </div>
      )}

      <div
        className={
          zoomMode === 'actual' && needsScale
            ? 'overflow-x-auto pb-2 print:overflow-visible print:pb-0'
            : 'overflow-hidden print:overflow-visible'
        }
      >
        <div
          className="paper-fit-wrapper mx-auto"
          style={
            needsScale && zoomMode === 'fit'
              ? {
                  width: scaledWidth ? `${scaledWidth}px` : '100%',
                  height: scaledHeight ? `${scaledHeight}px` : 'auto',
                }
              : {
                  width: needsScale ? `${baseWidth}px` : '100%',
                  maxWidth: needsScale ? undefined : '860px',
                }
          }
        >
          <div
            ref={sheetRef}
            className="paper-fit-sheet"
            style={
              needsScale && zoomMode === 'fit'
                ? {
                    width: `${baseWidth}px`,
                    transform: `scale(${scale})`,
                    transformOrigin: 'top left',
                  }
                : {
                    width: needsScale ? `${baseWidth}px` : '100%',
                  }
            }
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};
