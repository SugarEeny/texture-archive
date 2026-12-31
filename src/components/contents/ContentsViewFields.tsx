import { useSyncExternalStore } from 'react';
import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { ContentsViewSizeFields } from './ContentsViewSizeFields';
import { ContentsViewTileFields } from './ContentsViewTileFields';
import {
  subscribeContentsView,
  getContentsView,
  updateContentsView
} from '../../utils/contentsViewStore';
import { CONTENTS_VIEW_GAP_PX } from '../../utils/contentsView';
import {
  useContentsViewPreviewWidth,
  CARD_HORIZONTAL_PADDING_PX
} from '../../hooks/useContentsViewPreviewWidth';

/** カード / タイルで異なる列数・幅の範囲。1:1 タイルはカードより密に並べたいのが自然なため広め */
const CARD_LIMITS = { columnMax: 10, widthMin: 120, widthMax: 800, widthStep: 20 };
const TILE_LIMITS = { columnMax: 16, widthMin: 80, widthMax: 400, widthStep: 20 };

const THUMBNAIL_FIT_OPTIONS = [
  {
    value: 'cover',
    label: '切り抜いて表示',
    description: 'サムネイル領域いっぱいに広げます。はみ出した部分は切り取られます'
  },
  {
    value: 'contain',
    label: '全体を表示',
    description: '画像全体が収まるように縮小します。余った部分は余白になります'
  }
];

const THUMBNAIL_POSITION_OPTIONS = [
  { value: 'center', label: '中央', description: '画像の中央を残して切り取ります' },
  { value: 'top', label: '上', description: '縦に長い画像は、上の部分を残して切り取ります' }
];

/**
 * 作品一覧の表示設定フォーム本体。表示設定ドロワー（ContentsViewDrawer）専用
 * （/settings の「作品一覧」カテゴリは 2026-08 の設計変更で廃止し、この端末のドロワーだけが
 * 編集入口になった。変更は contentsViewStore が即座に確定するため、このコンポーネントは
 * 下書き/保存の概念を持たない）。
 * サイズ設定（列数/幅）は viewMode=card / tile のときだけ意味を持つため、それ以外では隠す。
 * card と tile はサイズ設定を独立して持つ（ContentsViewSizeFields を範囲違いで2回使う）。
 */
export function ContentsViewFields() {
  const grid = useSyncExternalStore(subscribeContentsView, getContentsView);
  // 実寸プレビューが引くべき左右パディングは表示形式で異なる（タイルはグリッド自身の外周余白
  // tile.gapPx×2、それ以外は contents-list-wrapper の固定 1.25rem×2）
  const horizontalPaddingPx =
    grid.viewMode === 'tile' ? grid.tile.gapPx * 2 : CARD_HORIZONTAL_PADDING_PX;
  const containerWidth = useContentsViewPreviewWidth(horizontalPaddingPx);

  return (
    <div className='space-y-4 text-sm'>
      <ChoiceCardGroup
        label='サムネイルの表示方法'
        value={grid.thumbnailFit}
        onChange={(v) => updateContentsView({ thumbnailFit: v as 'cover' | 'contain' })}
        options={THUMBNAIL_FIT_OPTIONS}
      />

      {grid.thumbnailFit === 'cover' && (
        <ChoiceCardGroup
          label='切り抜く位置'
          value={grid.thumbnailPosition}
          onChange={(v) => updateContentsView({ thumbnailPosition: v as 'center' | 'top' })}
          options={THUMBNAIL_POSITION_OPTIONS}
        />
      )}

      {grid.viewMode === 'card' && (
        <ContentsViewSizeFields
          size={grid}
          onChange={(patch) => updateContentsView(patch)}
          containerWidth={containerWidth}
          gapPx={CONTENTS_VIEW_GAP_PX}
          limits={CARD_LIMITS}
          unitLabel='カード'
        />
      )}

      {grid.viewMode === 'tile' && (
        <>
          <ContentsViewSizeFields
            size={grid.tile}
            onChange={(patch) => updateContentsView({ tile: { ...grid.tile, ...patch } })}
            containerWidth={containerWidth}
            gapPx={grid.tile.gapPx}
            limits={TILE_LIMITS}
            unitLabel='タイル'
          />
          <ContentsViewTileFields
            tile={grid.tile}
            onChange={(patch) => updateContentsView({ tile: { ...grid.tile, ...patch } })}
          />
        </>
      )}
    </div>
  );
}
