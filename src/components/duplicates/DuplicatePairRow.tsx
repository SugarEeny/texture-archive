import { Button } from '@/components/ui/button';
import { Tag } from '@/components/common/Tag';
import { DUPLICATE_KIND_LABEL } from '@/utils/duplicatePlan';
import { DuplicateMatchBand } from './DuplicateMatchBand';
import { DuplicateSideBySide } from './DuplicateSideBySide';
import type { DuplicatePair } from '@/types/duplicates';

interface Props {
  pair: DuplicatePair;
  busy: boolean;
  onDismiss: (pair: DuplicatePair) => void;
  onOrganize: (pair: DuplicatePair) => void;
}

/**
 * 候補ペア 1 件。**別プラットフォーム版どうしを目立たせる**（この機能の主目的）。
 * 一致の根拠は `DuplicateMatchBand` が持つ（一致文が主役。94% のような大きな数字は出さない）。
 */
export function DuplicatePairRow({ pair, busy, onDismiss, onOrganize }: Props) {
  return (
    <li className='rounded-xl border border-border bg-card p-4'>
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div className='flex flex-wrap items-center gap-2'>
          <Tag>{DUPLICATE_KIND_LABEL[pair.kind]}</Tag>
          {pair.samePlatform ? (
            <Tag>同一プラットフォーム</Tag>
          ) : (
            <Tag variant='accent'>
              別プラットフォーム {pair.a.platformName ?? '未設定'} ↔{' '}
              {pair.b.platformName ?? '未設定'}
            </Tag>
          )}
        </div>
        <div className='flex shrink-0 gap-2'>
          <Button
            variant='outline'
            size='sm'
            disabled={busy}
            aria-label={`${pair.a.title} と ${pair.b.title} を却下`}
            onClick={() => onDismiss(pair)}
          >
            却下
          </Button>
          <Button
            variant='outline'
            size='sm'
            disabled={busy}
            aria-label={`${pair.a.title} と ${pair.b.title} を統合`}
            onClick={() => onOrganize(pair)}
          >
            統合
          </Button>
        </div>
      </div>

      <div className='mt-2'>
        <DuplicateMatchBand pair={pair} />
      </div>

      <DuplicateSideBySide a={pair.a} b={pair.b} />
    </li>
  );
}
