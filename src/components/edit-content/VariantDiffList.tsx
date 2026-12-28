import {
  BookOpen,
  FilePlus,
  Image as ImageIcon,
  ShieldCheck,
  Star,
  type LucideIcon
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { VariantDiff } from '../../hooks/useContentDiff';
import { SquareThumb } from '../common/SquareThumb';
import { ConfirmCreatorChip, ConfirmTagChip } from './confirm/ConfirmChips';
import type { ConfirmEntitySources } from './confirm/confirmEntityVisual';

const NO_SOURCES: ConfirmEntitySources = {
  publishers: [],
  creators: [],
  series: [],
  platforms: []
};

function Line({ icon: Icon, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <div className='flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground'>
      {Icon && <Icon className='size-3.5 shrink-0' aria-hidden />}
      {children}
    </div>
  );
}

function ChangeLines({ item }: { item: VariantDiff }) {
  return (
    <>
      {item.fileAddedCount > 0 && (
        <Line icon={FilePlus}>
          <span>ファイル {item.fileAddedCount} 件を追加</span>
        </Line>
      )}
      {item.contentTypeChanged && (
        <Line icon={BookOpen}>
          <span>作品形式を変更</span>
        </Line>
      )}
      {item.maturityChanged && (
        <Line icon={ShieldCheck}>
          <span>レーティングを変更</span>
        </Line>
      )}
      {item.scoreChanged && (
        <Line icon={Star}>
          <span>評価を変更</span>
        </Line>
      )}
      {item.thumbnailChanged && (
        <Line icon={ImageIcon}>
          <span>サムネイルを変更</span>
        </Line>
      )}
    </>
  );
}

function VariantDiffItem({ item, sources }: { item: VariantDiff; sources: ConfirmEntitySources }) {
  const chips = item.tagsAdded.length + item.tagsRemoved.length;
  const people = item.creatorsAdded.length + item.creatorsRemoved.length;
  return (
    <div className='flex items-start gap-3 border-b border-border/60 py-2 last:border-b-0'>
      <div className='size-8 shrink-0'>
        <SquareThumb
          src={item.thumbnailUrl}
          alt={item.label ?? 'バリアント'}
          contentTypeId={item.contentTypeId ?? undefined}
          iconSize={16}
          className='rounded-sm'
        />
      </div>
      <div className='flex min-w-0 flex-1 flex-col gap-1'>
        <p className='text-sm font-medium'>
          {item.label ?? '(ラベルなし)'}
          {item.isNew && <span className='ml-1.5 text-xs text-success'>新規</span>}
        </p>
        <ChangeLines item={item} />
        {chips > 0 && (
          <div className='flex flex-wrap gap-1'>
            {item.tagsAdded.map((n) => (
              <ConfirmTagChip key={`+${n}`} name={n} change='add' />
            ))}
            {item.tagsRemoved.map((n) => (
              <ConfirmTagChip key={`-${n}`} name={n} change='del' />
            ))}
          </div>
        )}
        {people > 0 && (
          <div className='flex flex-wrap gap-1'>
            {item.creatorsAdded.map((c, i) => (
              <ConfirmCreatorChip key={`+${i}`} creator={c} change='add' sources={sources} />
            ))}
            {item.creatorsRemoved.map((c, i) => (
              <ConfirmCreatorChip key={`-${i}`} creator={c} change='del' sources={sources} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface Props {
  items: VariantDiff[];
  /** クリエイターのアバターを引く元。省略すると頭文字だけになる */
  sources?: ConfirmEntitySources;
}

/** バリアントごとの変更（32px サムネ + ラベル + 変更の行 + タグ / クリエイターのチップ） */
export function VariantDiffList({ items, sources = NO_SOURCES }: Props) {
  if (items.length === 0) return null;
  return (
    <div className='flex flex-col'>
      {items.map((item) => (
        <VariantDiffItem key={item.key} item={item} sources={sources} />
      ))}
    </div>
  );
}
