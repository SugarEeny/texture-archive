import { useState } from 'react';
import { File as FileIcon, TriangleAlert } from 'lucide-react';
import type { CollectedRef } from '../../../server/helpers/contentArticle/collectedRefs';
import {
  resolveCollectedRefPreview,
  type CollectedRefPreview
} from '../../utils/collected/collectedRefPreview';
import type { CollectedRefPreviewValue } from './collectedRefPreviewContext';

const PLACEHOLDER_NOTES: Record<'receiving' | 'imported', string> = {
  receiving: '受信中のファイル',
  imported: '取り込み済みのファイル'
};

/** psd / clip は配信口が返さない。取り込むとサーバーが描画して表示できる */
const RENDERED_NOTE = '取り込むと表示されます';
const FAILED_NOTE = `表示できない画像（${RENDERED_NOTE}）`;

function placeholderText(
  preview: CollectedRefPreview,
  alt: string,
  neutralMissing: boolean | undefined
): string {
  if (preview.reason === 'unsupported') return alt || '採録のファイル';
  if (preview.reason === 'rendered') {
    const note = `${preview.formatLabel ?? '画像'}（${RENDERED_NOTE}）`;
    return alt ? `${alt} · ${note}` : note;
  }
  const note =
    preview.reason === 'missing'
      ? neutralMissing
        ? '採録のファイル'
        : '採録に無いファイル'
      : PLACEHOLDER_NOTES[preview.reason as 'receiving' | 'imported'];
  return alt ? `${alt} · ${note}` : note;
}

function PlaceholderChip({ icon, text }: { icon: boolean; text: string }) {
  return (
    <span className='my-2 inline-flex items-center gap-2 rounded-lg bg-muted px-3 py-1.5 text-sm text-muted-foreground'>
      {icon && <FileIcon className='size-4 shrink-0' />}
      {text}
    </span>
  );
}

/**
 * ファイル名が分からない束（/inbox の要約）では psd / clip を事前に見分けられないので、
 * 読み込みに失敗したらチップに切り替える。失敗は src ごとに覚える（src が変われば戻る）
 */
function RefImage({ src, alt }: { src: string; alt: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) {
    return <PlaceholderChip icon text={alt ? `${alt} · ${FAILED_NOTE}` : FAILED_NOTE} />;
  }
  return (
    <img
      src={src}
      alt={alt}
      loading='lazy'
      decoding='async'
      onError={() => setFailedSrc(src)}
      className='h-auto max-w-full rounded-lg'
    />
  );
}

function DroppedChip({ floating }: { floating: boolean }) {
  const position = floating ? 'absolute left-2 top-2 z-10' : 'mb-1';
  return (
    <span
      className={`${position} inline-flex items-center gap-1 rounded-sm bg-on-art-scrim px-2 py-0.5 text-xs text-on-art-fg`}
    >
      <TriangleAlert className='size-3.5 text-on-art-warning' />
      取り込まれません
    </span>
  );
}

/**
 * 採録の参照（`ta:images/3` など）を採録の実ファイルで描く。ラッパは `<span>`
 * （Markdown の画像は `<p>` の中に生えるため、`<div>` を返すと validateDOMNesting の警告になる）
 */
export function CollectedRefMedia({
  collectedRef,
  alt,
  view
}: {
  collectedRef: CollectedRef;
  alt: string;
  view: CollectedRefPreviewValue;
}) {
  const preview = resolveCollectedRefPreview(collectedRef, view.sets, view.rows);
  if (!preview.src) {
    return (
      <PlaceholderChip
        icon={preview.reason === 'unsupported' || preview.reason === 'rendered'}
        text={placeholderText(preview, alt, view.neutralMissing)}
      />
    );
  }
  const isAudio = collectedRef.kind === 'audio';
  const wrap = isAudio
    ? 'relative my-4 block w-full'
    : 'relative my-4 mx-auto block w-fit max-w-full';
  return (
    <span className={wrap}>
      {preview.dropped && <DroppedChip floating={!isAudio} />}
      {collectedRef.kind === 'images' && <RefImage src={preview.src} alt={alt} />}
      {collectedRef.kind === 'video' && (
        <video src={preview.src} controls preload='metadata' className='w-full rounded-lg' />
      )}
      {isAudio && <audio src={preview.src} controls preload='metadata' className='w-full' />}
      {preview.dropped && (
        <span className='pointer-events-none absolute inset-0 rounded-lg border border-warning' />
      )}
    </span>
  );
}
