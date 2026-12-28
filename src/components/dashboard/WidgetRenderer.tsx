import { memo } from 'react';
import type { DashboardWidget } from '../../types/dashboard';
import { ContentListWidget } from './widgets/ContentListWidget';
import { ContentSingleWidget } from './widgets/ContentSingleWidget';
import { TextWidget } from './widgets/TextWidget';
import { LinkWidget } from './widgets/LinkWidget';

/**
 * ウィジェット種別ごとの描画の分岐点。
 *
 * `type` による判別ユニオンなので switch は網羅チェックが効く。新しいウィジェットを足すときは
 * ここに case を1つ増やすだけで済むようにし、キャンバス側は種別を一切知らないままにする。
 *
 * `isEditing` を通すのは**「まだ設定していない」の案内を編集中だけ出す**ため。公開した盤を
 * 開いた人にとっては触れない設定パネルの話なので、案内を出しても何もできない。
 * 閲覧中は空の箱のまま置けるようにする（飾りとしての空箱もこれで成立する）。
 *
 * **「作品がありません」は別扱い**で常に出す。あれは未設定ではなく
 * *見ている人の文脈での0件*という結果なので、閲覧者にも意味がある。
 * そのため content-list には isEditing を渡していない（出し分ける空状態を持たない）。
 */
function WidgetRendererInner({
  widget,
  isEditing = false
}: {
  widget: DashboardWidget;
  isEditing?: boolean;
}) {
  switch (widget.type) {
    case 'content-list':
      return <ContentListWidget widget={widget} />;
    case 'text':
      return <TextWidget widget={widget} isEditing={isEditing} />;
    case 'link':
      return <LinkWidget widget={widget} isEditing={isEditing} />;
    case 'content-single':
      return <ContentSingleWidget widget={widget} isEditing={isEditing} />;
  }
}

export const WidgetRenderer = memo(WidgetRendererInner);
