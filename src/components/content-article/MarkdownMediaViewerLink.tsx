import { BookOpen, ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

const OPEN_LABEL = 'ビューアーで開く';

/** 画像をビューアーへのリンクで包む（`<a>` は phrasing なので `<p>` 内に置ける） */
export function ViewerImageLink({ url, children }: { url: string; children: ReactNode }) {
  return (
    <Link
      to={url}
      data-ta-viewer-link
      aria-label={OPEN_LABEL}
      title={OPEN_LABEL}
      className='block cursor-zoom-in'
    >
      {children}
    </Link>
  );
}

/** 動画・音声プレーヤーの下に置く小さな文字リンク */
export function ViewerOpenLink({ url }: { url: string }) {
  return (
    <Link
      to={url}
      data-ta-viewer-link
      className='mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground'
    >
      <ExternalLink className='size-3 shrink-0' />
      {OPEN_LABEL}
    </Link>
  );
}

/** 文章（novel）のダウンロードチップの代わり。見た目はダウンロードと揃え、download 属性は付けない */
export function ViewerNovelChip({ url, name }: { url: string; name: string }) {
  return (
    <Link
      to={url}
      data-ta-viewer-link
      title={OPEN_LABEL}
      className='inline-flex items-center gap-2 my-2 px-3 py-2 rounded-lg bg-muted hover:bg-accent text-sm no-underline'
    >
      <BookOpen className='size-4 shrink-0' />
      <span>{name}</span>
    </Link>
  );
}
