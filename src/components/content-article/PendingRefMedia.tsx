import { File as FileIcon, TriangleAlert } from 'lucide-react';
import type { PendingRef } from '../../../server/helpers/contentArticle/pendingRefs';
import { useLocalMediaUrl } from '../../hooks/articleDrafts/useLocalMediaUrl';
import type { PendingRefPreviewValue, PendingRefSource } from './pendingRefPreviewContext';

const PENDING_NOTE = '保存後に確定';

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className='my-2 inline-flex items-center gap-2 rounded-lg border border-warning px-3 py-1.5 text-sm text-muted-foreground'>
      {children}
    </span>
  );
}

function PendingBadge() {
  return (
    <span className='mb-1 inline-flex items-center gap-1 rounded-sm px-1 text-xs text-warning'>
      {PENDING_NOTE}
    </span>
  );
}

function SourceMedia({ source, alt }: { source: PendingRefSource; alt: string }) {
  const { url, failed } = useLocalMediaUrl(source.kind === 'other' ? null : source);
  const name = alt || source.displayName;
  if (source.kind === 'other' || failed) {
    return (
      <Chip>
        <FileIcon className='size-4 shrink-0' />
        {name} · {PENDING_NOTE}
      </Chip>
    );
  }
  if (!url) return <Chip>{name} · 読み込み中</Chip>;
  return (
    <span className='my-4 mx-auto block w-fit max-w-full'>
      <PendingBadge />
      {source.kind === 'image' && (
        <img
          src={url}
          alt={name}
          decoding='async'
          className='h-auto max-w-full rounded-lg border border-warning'
        />
      )}
      {source.kind === 'video' && (
        <video
          src={url}
          controls
          preload='metadata'
          className='w-full rounded-lg border border-warning'
        />
      )}
      {source.kind === 'audio' && (
        <audio src={url} controls preload='metadata' className='w-full' />
      )}
    </span>
  );
}

/**
 * 保存前のファイルを指す参照（`ta:pending/…`）を手元のファイルで描く（記事エディタのプレビュー）。
 * 面は使わず警告色の枠と「保存後に確定」で未確定を伝える。ラッパは `<span>`（`<p>` の中に生えるため）
 */
export function PendingRefMedia({
  pendingRef,
  alt,
  view
}: {
  pendingRef: PendingRef;
  alt: string;
  view: PendingRefPreviewValue;
}) {
  const source = view.lookup(pendingRef);
  if (!source) {
    return (
      <Chip>
        <TriangleAlert className='size-4 shrink-0 text-warning' />
        {alt ? `${alt} · ` : ''}ファイルが見つかりません
      </Chip>
    );
  }
  return <SourceMedia source={source} alt={alt} />;
}
