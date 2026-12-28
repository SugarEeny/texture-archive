import { useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PeopleCardPerson } from './PeopleCard';
import { PeopleGalleryCard } from './PeopleGalleryCard';
import { CatalogCollection } from '../common/CatalogCollection';
import { useMasterData } from '../../contexts/useMasterData';

interface Props {
  kind: 'creator' | 'publisher' | 'series';
  people: PeopleCardPerson[];
  isLoading: boolean;
  search: string;
  onPersonClick: (id: number) => void;
  /** 未指定なら星を出さない。isFavorite は people の各要素に載せて渡す */
  onToggleFavorite?: (id: number, next: boolean) => void;
  /**
   * スクロール位置を sessionStorage に覚えるためのキー（例 'people:creator'）。
   * 絞り込み中 / ソート中は undefined を渡して保存も復元も止める（→ usePeopleListScrollState）
   */
  storageKey?: string;
}

// ギャラリーカード用: 本文のサムネ帯は正方形3枚の横並び（隙間2px）で、トラック幅の3分の1が
// 1枚の辺になる。最小辺144pxから逆算した432px をトラック最小幅にする（PC 2列）。
// min(432px,100%) によりコンテナがこれより狭い（スマホ等）場合は1トラックがそのまま縮み、
// 1列で幅いっぱいに表示される
const CARD_GRID_CLASS = 'grid grid-cols-[repeat(auto-fill,minmax(min(432px,100%),1fr))] gap-4';

/**
 * クリエイター / パブリッシャー / シリーズ一覧の表示器。仮想スクロール・ready 判定・位置復元・
 * 先頭へ戻るは `CatalogCollection`（殻）が持ち、ここはギャラリーカード（常にカード表示）の描画と
 * 遷移先だけを決める。
 *
 * maturity の id→name Map はカードごとの find を避けるため useMemo で1回だけ構築する（js-index-maps）。
 *
 * サムネクリックの遷移先はここで決めて PeopleGalleryCard へ渡す（カードは router 非依存で、
 * 人物選択モーダル等の一覧以外の文脈でも再利用できるようにしてある）。
 */
export function PeopleCollection({
  kind,
  people,
  isLoading,
  search,
  onPersonClick,
  onToggleFavorite,
  storageKey
}: Props) {
  const navigate = useNavigate();
  const { maturityRatings } = useMasterData();
  const maturityNameById = useMemo(
    () => new Map(maturityRatings.map((m) => [m.id, m.name])),
    [maturityRatings]
  );

  const renderItem = useCallback(
    (index: number) => {
      const p = people[index];
      return (
        <PeopleGalleryCard
          kind={kind}
          person={p}
          maturityNameById={maturityNameById}
          onClick={() => onPersonClick(p.id)}
          onThumbnailClick={(contentId) => navigate(`/contents/${contentId}`)}
          onToggleFavorite={
            onToggleFavorite ? (next: boolean) => onToggleFavorite(p.id, next) : undefined
          }
        />
      );
    },
    [people, kind, maturityNameById, navigate, onPersonClick, onToggleFavorite]
  );

  return (
    <CatalogCollection
      itemCount={people.length}
      viewMode='card'
      isLoading={isLoading}
      search={search}
      renderItem={renderItem}
      cardGridClassName={CARD_GRID_CLASS}
      bottomSpacerTestId='people-list-bottom-spacer'
      storageKey={storageKey}
    />
  );
}
