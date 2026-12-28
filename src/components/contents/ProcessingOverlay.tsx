import { AlertCircle, PauseCircle } from 'lucide-react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { cn } from '../../lib/utils';
import type { ProcessingInfo } from '../../hooks/useProcessingStatus';

interface ProcessingOverlayProps {
  info: ProcessingInfo;
}

function OverlayIcon({ status }: { status: ProcessingInfo['status'] }) {
  if (status === 'failed')
    return <AlertCircle className='size-8 text-on-art-danger' aria-hidden='true' role='img' />;
  if (status === 'awaiting_resume')
    return <PauseCircle className='size-8 text-on-art-warning' aria-hidden='true' role='img' />;
  return <BrandSpinner size={32} className='text-on-art-fg' />;
}

export function ProcessingOverlay({ info }: ProcessingOverlayProps) {
  return (
    <div
      data-testid='processing-overlay'
      data-status={info.status}
      aria-label={info.label}
      className={cn(
        'absolute inset-0 z-20 flex flex-col items-center justify-center gap-2',
        info.status === 'failed' ? 'bg-black/70' : 'bg-on-art-scrim'
      )}
    >
      <OverlayIcon status={info.status} />
      <span
        className={cn(
          'text-xs font-medium px-2 text-center',
          info.status === 'failed'
            ? 'text-on-art-danger'
            : info.status === 'awaiting_resume'
              ? 'text-on-art-warning'
              : 'text-on-art-fg'
        )}
      >
        {info.label}
      </span>
    </div>
  );
}
