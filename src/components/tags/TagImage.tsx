import { useState } from 'react';
import { Tag } from 'lucide-react';
import { cn } from '../../lib/utils';
import { entityIconUrl } from '../../utils/entityIconUrl';

interface Props {
  tagId: number;
  iconPath: string | null | undefined;
  /** 指定すると iconPath の代わりにこの URL をそのまま出す（編集中のプレビュー用。null は未設定扱い） */
  src?: string | null;
  /** 枠の大きさ・角丸（例 `size-7`）。正方形の枠に object-contain で収める */
  className?: string;
}

/**
 * タグ画像。正方形の枠 + object-contain（絵は切らない）。
 * 未設定・読み込み失敗は `bg-muted` の面 + Tag アイコン。
 */
export function TagImage({ tagId, iconPath, src: srcOverride, className }: Props) {
  // 失敗した URL を覚える。URL が変われば自然に再試行になる（effect で戻さない）
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = srcOverride !== undefined ? srcOverride : entityIconUrl('tags', tagId, iconPath);
  const src = url !== null && url !== failedUrl ? url : null;

  return (
    <div
      data-testid='tag-image'
      className={cn(
        'relative flex aspect-square shrink-0 items-center justify-center overflow-hidden rounded-sm bg-muted',
        className
      )}
    >
      {src ? (
        <img
          src={src}
          alt=''
          loading='lazy'
          onError={() => setFailedUrl(src)}
          className='h-full w-full object-contain'
        />
      ) : (
        <Tag data-testid='tag-image-placeholder' className='size-1/2 text-muted-foreground' />
      )}
    </div>
  );
}
