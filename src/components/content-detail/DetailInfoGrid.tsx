import { useNavigate } from 'react-router-dom';
import { Info } from 'lucide-react';
import type { ContentDetail } from '../../types/ui';
import { cn } from '@/lib/utils';
import { buildInfoItems } from '../../utils/contentInfoItems';

interface DetailInfoGridProps {
  content: ContentDetail;
}

const LINK_CLASS =
  'text-sm font-semibold text-left underline decoration-dotted underline-offset-4 hover:decoration-solid';

/**
 * 情報タブの基本情報（リファレンス DetailB の3列グリッド）。
 *
 * **何を並べるかは `buildInfoItems` が決める**（種別・年齢区分・レーベル・発売日・巻数・
 * 最終アクセスは見出しが持つので入らない。価格はここのセルへ畳んである）。
 *
 * **列数はビューポートではなく置かれた箱の幅で決める。** タブは広い画面では右カラム・
 * 狭い画面では全幅に置かれるので、ビューポートで決めると同じ幅なのに列数が変わる。
 * 上限は DetailB と同じ3列。375px で3列にすると1列 110px しか無く、外部作品IDが読めない。
 */
export function DetailInfoGrid({ content }: DetailInfoGridProps) {
  const navigate = useNavigate();
  const items = buildInfoItems(content);
  if (items.length === 0) return null;

  return (
    <div className='@container'>
      <h3 className='mb-4 flex items-center gap-2 text-base font-semibold'>
        <Info className='size-4 shrink-0 text-muted-foreground' />
        基本情報
      </h3>
      <div className='grid grid-cols-2 gap-x-6 gap-y-4 @2xl:grid-cols-3'>
        {items.map((item) => (
          <div key={item.label} className='min-w-0'>
            <p className='mb-1.5 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase'>
              {item.label}
            </p>
            {item.to ? (
              <button
                type='button'
                onClick={() => navigate(item.to as string)}
                className={`${LINK_CLASS} block max-w-full truncate`}
              >
                {item.value}
              </button>
            ) : item.href ? (
              <a
                href={item.href}
                target='_blank'
                rel='noopener noreferrer'
                className={`${LINK_CLASS} block truncate`}
              >
                {item.value}
              </a>
            ) : (
              <p className={cn('text-sm font-semibold', !item.wrap && 'truncate')}>{item.value}</p>
            )}
            {item.note && (
              <p className='text-[11px] font-medium text-muted-foreground'>（{item.note}）</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
