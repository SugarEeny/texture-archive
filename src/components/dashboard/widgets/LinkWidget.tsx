import { Link } from 'react-router-dom';
import { getViewIcon } from '../../../utils/viewIcons';
import type { LinkWidget as LinkWidgetConfig } from '../../../types/dashboard';

/**
 * ダッシュボードの「クイックリンク」ウィジェット。よく開く画面へのショートカット集。
 *
 * **遷移先はアプリ内のパスだけ**（zod の internalHrefSchema が保証する）。したがって
 * `<a href>` ではなく react-router の `Link` を使い、全体リロードを起こさずに移動する。
 * 外部 URL を描く経路が無いので `target='_blank'` / `rel` の出し分けも要らない。
 *
 * アイコンは カスタムビューと同じプリセット（viewIcons）に乗る。未知のキーは
 * `getViewIcon` が既定アイコンへ倒すため、プリセットから1つ外しても保存済みの盤は壊れない。
 */

/**
 * 列数は箱の幅で決める（画面幅ブレークポイントでは合わない）。ContentListWidget と同じく
 * 親に `@container` を置き、コンテナ幅で段階的に増やす。
 * 1項目はアイコン + ラベル1行なので、カードより狭い幅から折り返して構わない。
 */
const GRID_CLASS =
  'grid grid-cols-1 gap-1 @[220px]:grid-cols-2 @[420px]:grid-cols-3 @[640px]:grid-cols-4';

interface LinkWidgetProps {
  widget: LinkWidgetConfig;
  /** 編集モード中か。0件のときの案内を出すかどうかだけに効く */
  isEditing?: boolean;
}

export function LinkWidget({ widget, isEditing = false }: LinkWidgetProps) {
  if (widget.items.length === 0) {
    // 閲覧中は何も描かない（TextWidget と同じ扱い。空の箱を置く使い方を潰さない）
    if (!isEditing) return null;
    return (
      <p className='flex h-full w-full items-center justify-center p-2 text-center text-xs text-muted-foreground/70'>
        リンクを追加してください
      </p>
    );
  }

  return (
    <div data-testid='link-widget' className='@container h-full w-full overflow-y-auto p-1'>
      <div className={GRID_CLASS}>
        {widget.items.map((item) => {
          const Icon = getViewIcon(item.icon);
          return (
            <Link
              key={item.id}
              to={item.href}
              // 行のホバーは bg-accent（面の塗りではなくリストアイテムの強調）
              className='flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground'
            >
              <Icon className='h-4 w-4 shrink-0 text-muted-foreground' />
              <span className='truncate'>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
