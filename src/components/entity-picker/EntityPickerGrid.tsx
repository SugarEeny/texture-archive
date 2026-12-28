import { Fragment } from 'react';
import { Check } from 'lucide-react';
import { PeopleCard, type PeopleCardPerson } from '../people/PeopleCard';
import { cn } from '@/lib/utils';
import type { EntityPickerKind } from '@/utils/entityPickerOverviewCache';

interface EntityPickerGridProps {
  kind: EntityPickerKind;
  entities: readonly PeopleCardPerson[];
  selectedIds: ReadonlySet<number>;
  onToggle: (id: number) => void;
  /** 実績あり／なしの境界に入れる見出しを、この id のカードの直後へ置く。未指定なら境界なし */
  boundaryAfterId?: number | null;
  boundaryLabel?: string;
  /** 年齢区分バッジの名前解決用（id → name）。カードごとの find を避けるため呼び出し側で構築する */
  maturityNameById?: Map<string, string>;
  className?: string;
}

const DEFAULT_BOUNDARY_LABEL = '実績なし';

/**
 * 人物選択モーダルのカード表示。一覧の `PeopleCard` をそのまま並べ、選択状態だけを
 * ラッパ側（`relative` な div）で重ねて表現する。選択の概念を `PeopleCard` へ持ち込むと
 * 閲覧用の一覧まで巻き込むため、カード本体は 1 文字も変えずに再利用する。
 * カードの `onClick` は人物ページへの遷移ではなく選択トグルに差し替える。サムネ帯と
 * 「もっと見る」も同じトグルに繋ぐ: モーダル内では作品詳細へ飛ばす先が無く、無効化すると
 * カード面積の大半（サムネ帯）が無反応になるため。
 * 区切り見出しはグリッドの直接の子として `col-span-full` で挟む（行の途中で割り込まない）。
 */
export function EntityPickerGrid({
  kind,
  entities,
  selectedIds,
  onToggle,
  boundaryAfterId,
  boundaryLabel,
  maturityNameById,
  className
}: EntityPickerGridProps) {
  return (
    <div
      data-testid='entity-picker-grid'
      className={cn(
        'grid grid-cols-[repeat(auto-fill,minmax(min(320px,100%),1fr))] gap-3',
        className
      )}
    >
      {entities.map((person) => {
        const isSelected = selectedIds.has(person.id);
        const toggle = () => onToggle(person.id);
        return (
          <Fragment key={person.id}>
            <div
              data-selected={isSelected ? 'true' : undefined}
              className={cn(
                'relative rounded-xl transition-shadow',
                isSelected && 'ring-2 ring-primary'
              )}
            >
              <PeopleCard
                kind={kind}
                person={person}
                maturityNameById={maturityNameById}
                onClick={toggle}
                onThumbnailClick={toggle}
              />
              {isSelected && (
                <span
                  aria-label={`${person.name} を選択中`}
                  className='pointer-events-none absolute right-2 top-2 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow'
                >
                  <Check size={14} />
                </span>
              )}
            </div>
            {boundaryAfterId != null && person.id === boundaryAfterId && (
              <div className='col-span-full flex items-center gap-2 pt-1 text-xs text-muted-foreground'>
                <span className='shrink-0'>{boundaryLabel ?? DEFAULT_BOUNDARY_LABEL}</span>
                <span className='h-px flex-1 bg-border/60' />
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
