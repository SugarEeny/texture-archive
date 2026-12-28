import { createElement } from 'react';
import {
  getContentTypeIcon,
  getContentTypeLabel,
  getContentTypePlaceholderClasses,
  getContentTypeGradientClass
} from '../../utils/contentTypeVisual';
import { cn } from '../../lib/utils';

interface Props {
  contentTypeId: string | undefined;
  /** アイコンサイズ(px)。既定 48 */
  iconSize?: number;
  className?: string;
  /** 表示先の背景トーン。themed=アプリテーマに追従するページ（既定）、
   * dark=ビューアーの常時ダークな chrome */
  tone?: 'themed' | 'dark';
  /** アイコン下に表示する任意の補助テキスト（例: バリアントラベル）。未指定ならアイコンのみ（従来通り） */
  caption?: string;
}

/**
 * サムネイル無し時に種別(動画/音声/画像/文章 等)に応じたアイコン + 淡いグラデーション背景を表示する。
 * 一覧カード・詳細ページ・検索候補・追加編集プレビュー・ビューアーで共通利用する。
 */
export function ContentTypePlaceholder({
  contentTypeId,
  iconSize = 48,
  className,
  tone,
  caption
}: Props) {
  const label = getContentTypeLabel(contentTypeId);
  const { icon } = getContentTypePlaceholderClasses(contentTypeId, tone);

  return (
    <div
      data-testid='content-type-placeholder'
      role='img'
      aria-label={caption ? `${label}・${caption}` : label}
      className={cn(
        'flex h-full w-full flex-col items-center justify-center gap-1',
        getContentTypeGradientClass(contentTypeId, tone),
        className
      )}
    >
      {createElement(getContentTypeIcon(contentTypeId), {
        size: iconSize,
        strokeWidth: 1.5,
        className: icon,
        'aria-hidden': true
      })}
      {caption && (
        <span className={cn('line-clamp-1 px-2 text-center text-[11px] font-semibold', icon)}>
          {caption}
        </span>
      )}
    </div>
  );
}
