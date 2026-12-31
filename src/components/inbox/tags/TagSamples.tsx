import { useState } from 'react';
import { FileText } from 'lucide-react';
import { SquareThumb } from '../../common/SquareThumb';
import type { TagSample } from '../../../services/api/inboxTagsApi';
import { Eyebrow } from '../../folder-import/Eyebrow';

interface Props {
  /** 読み込み中は null。枠だけを出して、下の欄を動かさない */
  samples: readonly TagSample[] | null;
}

const PAGE = 4;

/** 何のタグかを確かめるための、採録の例。4 件ずつ送る */
export function TagSamples({ samples }: Props) {
  const [start, setStart] = useState(0);
  const count = samples?.length ?? 0;
  const next = start + PAGE < count ? start + PAGE : 0;
  return (
    <div className='flex flex-col gap-2'>
      <div className='flex items-center justify-between'>
        <Eyebrow>このタグの付いた採録の例</Eyebrow>
        {count > PAGE && (
          <button
            type='button'
            onClick={() => setStart(next)}
            className='text-xs font-semibold text-primary underline'
          >
            ほかの例を見る
          </button>
        )}
      </div>
      <ul className='grid grid-cols-4 gap-2' aria-busy={samples === null}>
        {samples === null
          ? Array.from({ length: PAGE }, (_, i) => (
              <li key={i} className='flex flex-col gap-1'>
                <SquareThumb alt='' className='rounded-sm' fallback={<span />} />
                <span className='h-3.5' />
              </li>
            ))
          : samples.slice(start, start + PAGE).map((sample) => (
              <li key={sample.collectedId} className='flex min-w-0 flex-col gap-1'>
                <SquareThumb
                  src={sample.thumbnailUrl}
                  alt=''
                  className='rounded-sm'
                  fallback={<FileText size={20} aria-hidden />}
                />
                <span className='truncate text-[11px] leading-3.5 font-medium' title={sample.title}>
                  {sample.title}
                </span>
              </li>
            ))}
      </ul>
    </div>
  );
}
