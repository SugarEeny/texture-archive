import { forwardRef } from 'react';

// ギャラリー表示（詳細ページの作品一覧）の VirtuosoGrid List。タグ一覧のカードグリッドと同じ列幅・余白で、
// サムネは cover（--ta-thumb-fit）。コンポーネント外で定義して参照を安定させる
// （useMemo で作り直すと List が再マウントされ測定がリセットされる。ContentList の GridList と同じ理由）
export const GALLERY_GRID_CLASS_NAME =
  'grid grid-cols-[repeat(auto-fill,minmax(min(160px,100%),1fr))] gap-4 [--ta-thumb-fit:cover]';

const GalleryGridList = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  (props, ref) => <div ref={ref} {...props} className={GALLERY_GRID_CLASS_NAME} />
);
GalleryGridList.displayName = 'GalleryGridList';

export default GalleryGridList;
