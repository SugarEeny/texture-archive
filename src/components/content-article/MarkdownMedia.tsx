import { parseCollectedRef } from '../../../server/helpers/contentArticle/collectedRefs';
import { parseTaRef } from '../../utils/markdown/taRef';
import { resolveTaRef, type TaResolveContext } from '../../utils/markdown/resolveTaRef';
import { taViewerUrl } from '../../utils/markdown/taViewerUrl';
import { parsePendingRef } from '../../../server/helpers/contentArticle/pendingRefs';
import { isRemovedRef } from '../../../server/helpers/contentArticle/removedRefs';
import { Download } from 'lucide-react';
import { useContext } from 'react';
import { CollectedRefMedia } from './CollectedRefMedia';
import { CollectedRefPreviewContext } from './collectedRefPreviewContext';
import { PendingRefMedia } from './PendingRefMedia';
import { PendingRefPreviewContext } from './pendingRefPreviewContext';
import { TaViewerLinkContext } from './taViewerLinkContext';
import { ViewerImageLink, ViewerNovelChip, ViewerOpenLink } from './MarkdownMediaViewerLink';

/**
 * 記事本文の `![alt](…)` を描く。
 *
 * 記事が参照できるのは **同じ家族（本体 + バリアント）の作品のファイルだけ**
 * （`ta:page/N` / `ta:file/N` は本体、`ta:content/<ID>/…` は家族の別作品）で、
 * 外部ホストの URL は取りに行かない。取りに行くと、閲覧しただけで外部サイトへ
 * このサーバの存在と閲覧タイミングが漏れるため。
 *
 * ラッパを `<span className='block'>` にしているのは、Markdown の画像が `<p>` の中に
 * 生えるから。`<div>` / `<figure>` を返すと `p > div` になり React が
 * validateDOMNesting の警告を出す（`<img>` / `<video>` / `<audio>` は phrasing content）。
 */
export function MarkdownMedia({
  src,
  alt,
  ctx
}: {
  src: string | undefined;
  alt: string | undefined;
  ctx: TaResolveContext;
}) {
  // alt が無いときに src をそのまま見出しにすると `ta:page/999` という暗号が出るだけなので、
  // 未解決時は下の note（何が起きたかの説明）に倒す
  const label = alt?.trim() ?? '';
  const preview = useContext(CollectedRefPreviewContext);
  const pendingView = useContext(PendingRefPreviewContext);
  const viewerLink = useContext(TaViewerLinkContext);
  const pending = src ? parsePendingRef(src) : null;
  // 保存前のファイルを指す参照。エディタでは手元のファイルで、記事の画面では注記だけにする
  if (pending && pendingView) {
    return <PendingRefMedia pendingRef={pending} alt={label} view={pendingView} />;
  }
  if (pending) return <UnresolvedMedia label={label} note='アップロードされていないファイル' />;
  const collected = src ? parseCollectedRef(src) : null;
  // 採録の記事プレビューでは採録の実ファイルで描く
  if (collected && preview) {
    return <CollectedRefMedia collectedRef={collected} alt={label} view={preview} />;
  }
  // 取り込まれなかった採録の参照（`ta:images/3` など）は作品側に実体が無い
  if (collected) {
    return <UnresolvedMedia label={label} note='取り込まれていないファイル' />;
  }
  // 作り直しでページが消えた参照。別の画像を指さないよう、記事の側で解決しない形に書き換えてある
  if (src && isRemovedRef(src)) {
    const note = src.includes('/file/') ? '削除されたファイル' : '削除されたページ';
    return <UnresolvedMedia label={label} note={note} />;
  }
  const ref = src ? parseTaRef(src) : null;

  if (!ref) {
    // 外部 URL や解釈できない参照。画像は出さず、何が書かれていたかだけ残す
    return <UnresolvedMedia label={label} note='外部の画像は表示しません' />;
  }

  const media = resolveTaRef(ref, ctx);
  if (!media) {
    return <UnresolvedMedia label={label} note={`未解決の参照: ${src}`} />;
  }

  // 記事ビューアーでだけ、実在が確かめられた参照を作品のビューアーへのリンクにする
  const viewerUrl = viewerLink ? taViewerUrl(ref, ctx) : null;

  if (media.kind === 'image') {
    const img = (
      <img
        src={media.src}
        alt={alt ?? ''}
        loading='lazy'
        decoding='async'
        className='max-w-full h-auto rounded-lg mx-auto'
      />
    );
    return (
      <span className='block my-4'>
        {viewerUrl ? <ViewerImageLink url={viewerUrl}>{img}</ViewerImageLink> : img}
      </span>
    );
  }

  if (media.kind === 'video') {
    return (
      <span className='block my-4'>
        {/* 字幕トラックは作品側に存在しないので <track> は付けない */}
        <video src={media.src} controls preload='metadata' className='w-full rounded-lg' />
        {viewerUrl && <ViewerOpenLink url={viewerUrl} />}
      </span>
    );
  }

  if (media.kind === 'audio') {
    return (
      <span className='block my-4'>
        <audio src={media.src} controls preload='metadata' className='w-full' />
        {viewerUrl && <ViewerOpenLink url={viewerUrl} />}
      </span>
    );
  }

  // alt > 表示名（元の名前 ?? 保存名。resolveTaRef が media.fileName へ入れる）
  const downloadName = label || media.fileName || src;
  if (viewerUrl) return <ViewerNovelChip url={viewerUrl} name={downloadName ?? ''} />;
  return (
    <a
      href={media.href}
      download={downloadName}
      className='inline-flex items-center gap-2 my-2 px-3 py-2 rounded-lg bg-muted hover:bg-accent text-sm no-underline'
    >
      <Download className='size-4 shrink-0' />
      <span>{downloadName}</span>
    </a>
  );
}

/**
 * 描画できない参照。壊れた画像アイコンを出すより、何が書かれていたかを見せる。
 * alt があれば「alt · 注記」で両方を見える形で出す（注記だけが title に隠れないように）。
 * 外部 URL・採録の参照・未解決の `ta:` 参照のどれもここを通る
 */
function UnresolvedMedia({ label, note }: { label: string; note: string }) {
  return (
    <span
      className='inline-flex items-center gap-2 my-2 px-3 py-1.5 rounded-lg bg-muted text-muted-foreground text-sm'
      title={note}
    >
      {label ? `${label} · ${note}` : note}
    </span>
  );
}
