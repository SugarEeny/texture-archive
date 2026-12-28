import React, { useState, useRef, useMemo } from 'react';
import { useClampedTooltip } from '../hooks/useClampedTooltip';
import { computeFileBoundaries } from '../utils/cardSeekBar';

type FileEntry = { fileIndex: number; fileName: string | null; length: number | null };

function ProgressBarDividers({ files }: { files: FileEntry[] }) {
  const boundaries = computeFileBoundaries(files);
  if (!boundaries || boundaries.length < 2) return null;
  return (
    <>
      {boundaries.slice(0, -1).map((b) => (
        <div
          key={b.fileIndex}
          data-testid='file-divider'
          className='absolute top-0 bottom-0 w-px bg-white/40 pointer-events-none'
          style={{ left: `${b.endPct}%` }}
        />
      ))}
    </>
  );
}

interface Props {
  progressPercent: number | null;
  isCompleted: boolean;
  positionPercent?: number | null;
  label?: string | null;
  onSeek?: (positionPercent: number) => void;
  formatSeekLabel?: (positionPercent: number) => string | null;
  files?: FileEntry[];
  onSelectIntent?: (e?: React.MouseEvent) => boolean;
}

export function ContentProgressBar({
  progressPercent,
  isCompleted,
  positionPercent,
  label,
  onSeek,
  formatSeekLabel,
  files,
  onSelectIntent
}: Props) {
  const [hoverPercent, setHoverPercent] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const multiFiles = files && files.length > 0 ? files : null;

  const activePercent = hoverPercent ?? positionPercent ?? null;
  const activeLabel = useMemo(
    () => (hoverPercent != null && formatSeekLabel ? formatSeekLabel(hoverPercent) : label),
    [hoverPercent, formatSeekLabel, label]
  );

  const tooltipShown = activeLabel != null && activePercent != null;
  const tooltipRef = useClampedTooltip(containerRef, activePercent, tooltipShown);

  if (progressPercent === null) return null;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    setHoverPercent(pct);
  };
  const handleMouseLeave = () => setHoverPercent(null);
  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (onSelectIntent?.(e)) return;
    e.stopPropagation();
    if (hoverPercent != null) onSeek?.(hoverPercent);
  };

  return (
    <div
      ref={containerRef}
      data-testid='progress-bar-container'
      className='absolute bottom-0 left-0 right-0 h-1 bg-on-art-track'
    >
      {/* 作品画像の上に乗るのでテーマトークンを使わない（docs/design_system.md §1.5）。
          明るい絵にも暗い絵にも載るため、追従させるとどちらかで必ず消える */}
      <div
        role='progressbar'
        aria-valuenow={progressPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        className={isCompleted ? 'h-full bg-on-art-fg' : 'h-full bg-on-art-accent'}
        style={{ width: `${progressPercent}%` }}
      />
      {multiFiles && <ProgressBarDividers files={multiFiles} />}
      {activeLabel != null && activePercent != null && (
        <div
          ref={tooltipRef}
          data-testid='progress-tooltip'
          className='absolute bottom-3 px-1.5 py-0.5 rounded-sm text-[11px] bg-black/80 text-white whitespace-nowrap pointer-events-none opacity-0 group-hover/thumb:opacity-100 transition-opacity'
          style={{ transform: 'translateX(-50%)' }}
        >
          {activeLabel}
        </div>
      )}
      {label != null && positionPercent != null && (
        <div
          data-testid='progress-position-marker'
          className='absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white border border-black/40 shadow pointer-events-none opacity-0 group-hover/thumb:opacity-100 transition-opacity'
          style={{ left: `${positionPercent}%` }}
        />
      )}
      {onSeek && (
        <div
          data-testid='seek-zone'
          className='absolute bottom-0 left-0 right-0 h-6 bg-transparent cursor-pointer'
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          onClick={handleClick}
        />
      )}
    </div>
  );
}
