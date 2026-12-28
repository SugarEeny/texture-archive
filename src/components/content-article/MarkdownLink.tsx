import { useContext, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { parsePendingRef } from '../../../server/helpers/contentArticle/pendingRefs';
import { parseCollectedRef } from '../../../server/helpers/contentArticle/collectedRefs';
import { isRemovedRef } from '../../../server/helpers/contentArticle/removedRefs';
import { parseTaRef } from '../../utils/markdown/taRef';
import { resolveTaRef, type TaResolveContext } from '../../utils/markdown/resolveTaRef';
import { taViewerUrl } from '../../utils/markdown/taViewerUrl';
import { TaViewerLinkContext } from './taViewerLinkContext';

/**
 * 記事本文の `[text](…)` を描く。
 *
 * `ta:` 参照はリンクとしても書けるようにして、画像を貼らずにページへ飛ばせるようにする。
 * 外部リンクは新しいタブで開き、`rel='noreferrer noopener'` を付けてリファラを渡さない。
 * 危険なスキーム（javascript: 等）は urlTransform 側で空文字に潰されるので、
 * ここへ届く時点で href は空になっている。その場合はリンクにせずテキストのまま出す。
 */
export function MarkdownLink({
  href,
  children,
  ctx
}: {
  href: string | undefined;
  children: ReactNode;
  ctx: TaResolveContext;
}) {
  const viewerLink = useContext(TaViewerLinkContext);
  if (!href) return <>{children}</>;

  // 取り込まれなかった採録の参照・保存前のファイルの参照は飛び先が無いので文字だけにする
  if (parseCollectedRef(href) || parsePendingRef(href) || isRemovedRef(href))
    return <>{children}</>;

  const ref = parseTaRef(href);
  if (ref) {
    const media = resolveTaRef(ref, ctx);
    // 解決できない参照はリンクにしない（飛び先が無い）
    if (!media) return <>{children}</>;
    const viewerUrl = viewerLink ? taViewerUrl(ref, ctx) : null;
    if (viewerUrl) {
      return (
        <Link
          to={viewerUrl}
          data-ta-viewer-link
          className='text-primary underline underline-offset-2'
        >
          {children}
        </Link>
      );
    }
    const target = media.kind === 'download' ? media.href : media.src;
    // ダウンロードは保存名にリンクの文字（採録では元の名前）を優先する
    const downloadName =
      media.kind === 'download' ? linkText(children) || media.fileName || undefined : undefined;
    return (
      <a
        href={target}
        {...(media.kind === 'download' ? { download: downloadName ?? '' } : {})}
        className='text-primary underline underline-offset-2'
      >
        {children}
      </a>
    );
  }

  const isExternal = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href);
  return (
    <a
      href={href}
      className='text-primary underline underline-offset-2'
      {...(isExternal ? { target: '_blank', rel: 'noreferrer noopener' } : {})}
    >
      {children}
    </a>
  );
}

/** リンクの文字が単純な文字列のときだけ取り出す */
function linkText(children: ReactNode): string {
  if (typeof children === 'string') return children.trim();
  if (Array.isArray(children) && children.every((c) => typeof c === 'string'))
    return children.join('').trim();
  return '';
}
