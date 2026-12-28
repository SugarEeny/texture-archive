import { memo, useMemo } from 'react';
import type { ReactNode } from 'react';
import ContentCard from '../../contents/ContentCard';
import ContentRow from '../../contents/ContentRow';
import ContentTile from '../../contents/ContentTile';
import { ContentListWidgetSkeleton } from './items/ContentListWidgetSkeleton';
import { useWidgetContents } from '../../../hooks/useWidgetContents';
import { useMasterData } from '../../../contexts/useMasterData';
import type { Content } from '../../../types/ui';
import type { ContentListWidget as ContentListWidgetConfig } from '../../../types/dashboard';

/**
 * ダッシュボードの「作品リスト」ウィジェット。
 *
 * 見た目を作品一覧（/contents）と一致させるのが要件なので、カード / 行 / タイルは
 * 自前で組まず一覧の実体（ContentCard / ContentRow / ContentTile）をそのまま並べる。
 * これらは ContentRowShell 経由で選択・右クリックメニュー・長押しを内蔵するが、
 * ContentSelectionContext は Provider 不在でも無害な既定値を返すため、
 * ダッシュボード配下でもそのまま動く。
 *
 * **ContentList（一覧のリスト本体）は使わない**: 列数・余白・角丸・サムネの収め方を
 * useContentsViewVars が CSS 変数で流し込むため、使うとウィジェットが作品一覧側の
 * 表示設定に引きずられる。さらに VirtuosoGrid が #main-scroll-container を掴むので
 * ウィジェット内スクロールとも噛み合わない。並べ方だけはここが @container で持つ。
 *
 * **selection は渡さない**: ダッシュボードには一括操作の受け皿（registerBatchHandlers）が
 * 無く、選択モードに入れてもヘッダーの選択モードバーから何も実行できないため。
 * クリックは常に作品ページへの遷移になる。
 *
 * **showTitle / showBadge はタイル表示にだけ効く**。作品一覧でも同じスコープ
 * （contentsView.tile.showTitle / .showBadge）で、カードと行はタイトルもバッジも
 * 情報の一部として常に出す。
 */

type Display = ContentListWidgetConfig['display'];

/**
 * 列数はウィジェットの幅で決まるため画面幅ブレークポイントでは合わない。
 * 親に `@container` を置き、コンテナ幅で段階的に増やす。
 * カードはタイルより情報量が多いぶん、折り返す幅を広めに取る。
 * 行は作品一覧と同じく隙間なしで積む（ContentRow が border-b で区切る）。
 */
const GRID_CLASS: Record<Display, string> = {
  tile: 'grid grid-cols-2 gap-1.5 @[240px]:grid-cols-3 @[360px]:grid-cols-4 @[520px]:grid-cols-5 @[680px]:grid-cols-6',
  card: 'grid grid-cols-1 gap-3 @[380px]:grid-cols-2 @[620px]:grid-cols-3 @[860px]:grid-cols-4',
  row: 'flex flex-col'
};

interface ItemProps {
  content: Content;
  display: Display;
  /** マスタ未読込時は ID をそのまま出す（ContentList と同じ縮退） */
  maturityName: string;
  showTitle: boolean;
  showBadge: boolean;
}

/**
 * 表示形式 → 作品一覧の実体への振り分け。ここ以外に見た目を持たせない。
 * props は content（フックが参照を保つ）とプリミティブだけなので既定の浅い比較で足りる。
 */
const WidgetItem = memo(function WidgetItem({
  content,
  display,
  maturityName,
  showTitle,
  showBadge
}: ItemProps) {
  if (display === 'row') return <ContentRow product={content} maturityName={maturityName} />;
  if (display === 'tile') {
    return (
      <ContentTile
        product={content}
        maturityName={maturityName}
        showTitle={showTitle}
        showBadge={showBadge}
      />
    );
  }
  return <ContentCard product={content} maturityName={maturityName} />;
});

interface ContentListWidgetProps {
  widget: ContentListWidgetConfig;
}

export function ContentListWidget({ widget }: ContentListWidgetProps) {
  const { contents, isLoading, error } = useWidgetContents({
    query: widget.query,
    limit: widget.limit
  });
  const { maturityRatings } = useMasterData();
  // 項目ごとの find() を避けるため maturity ID → 名前の Map を事前構築する
  const maturityNameById = useMemo(
    () => new Map(maturityRatings.map((m) => [m.id, m.name])),
    [maturityRatings]
  );

  let body: ReactNode;
  if (error) {
    body = <p className='text-sm text-destructive'>{error}</p>;
  } else if (isLoading) {
    body = (
      <div className={GRID_CLASS[widget.display]}>
        <ContentListWidgetSkeleton
          display={widget.display}
          count={widget.limit}
          showTitle={widget.showTitle}
        />
      </div>
    );
  } else if (contents.length === 0) {
    body = <p className='py-6 text-center text-sm text-muted-foreground/70'>作品がありません</p>;
  } else {
    body = (
      <div className={GRID_CLASS[widget.display]}>
        {contents.map((content) => (
          <WidgetItem
            key={content.id}
            content={content}
            display={widget.display}
            maturityName={maturityNameById.get(content.maturity) ?? content.maturity}
            showTitle={widget.showTitle}
            showBadge={widget.showBadge}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      data-testid='content-list-widget'
      data-display={widget.display}
      className='@container h-full w-full overflow-y-auto'
    >
      {body}
    </div>
  );
}
