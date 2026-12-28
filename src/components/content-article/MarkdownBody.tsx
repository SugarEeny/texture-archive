import { memo, useEffect, useMemo, useState } from 'react';
import { parsePendingRef } from '../../../server/helpers/contentArticle/pendingRefs';
import { isRemovedRef } from '../../../server/helpers/contentArticle/removedRefs';
import { parseCollectedRef } from '../../../server/helpers/contentArticle/collectedRefs';
import { preloadMarkdown, type MarkdownModule } from '../../utils/markdown/loadMarkdown';
import { parseTaRef, isSafeHref } from '../../utils/markdown/taRef';
import type { TaResolveContext } from '../../utils/markdown/resolveTaRef';
import { buildMarkdownComponents } from './markdownComponents';

/**
 * `ta:` を素通しさせる urlTransform。
 *
 * react-markdown の既定は http/https/mailto 等以外を空文字に潰すので、そのままだと
 * `ta:page/1` が全部消える。ただし差し替えると**既定のスキーム検査も一緒に消える**ため、
 * 危険なスキームを弾く責任がこちらに移る（それが isSafeHref）。
 */
function articleUrlTransform(url: string): string {
  return parseTaRef(url) ||
    parseCollectedRef(url) ||
    parsePendingRef(url) ||
    isRemovedRef(url) ||
    isSafeHref(url)
    ? url
    : '';
}

/**
 * 記事本文（Markdown）を描く。
 *
 * レンダラは動的 import なので、読み込み中は本文をプレーンテキストとして出す
 * （空白のまま待たせるより、読める形が先に出るほうがよい）。
 */
export const MarkdownBody = memo(function MarkdownBody({
  body,
  ctx
}: {
  body: string;
  ctx: TaResolveContext;
}) {
  const [mod, setMod] = useState<MarkdownModule | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    preloadMarkdown()
      .then((m) => {
        if (!cancelled) setMod(m);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // components の identity が変わると react-markdown がツリーごと作り直すので固定する
  const components = useMemo(() => buildMarkdownComponents(ctx), [ctx]);

  // レンダラが来るまで（あるいは chunk 取得に失敗したら）本文をプレーンテキストで出す。
  // 空白のまま待たせるより、読める形が先に出るほうがよい
  if (!mod) {
    return (
      <div data-testid='markdown-fallback'>
        {failed && (
          <p className='mb-4 text-sm text-muted-foreground'>
            本文の整形に失敗しました。書式なしで表示しています。
          </p>
        )}
        <div className='whitespace-pre-wrap leading-relaxed'>{body}</div>
      </div>
    );
  }

  const { Markdown, remarkPlugins } = mod;
  return (
    <div className='text-[15px]'>
      <Markdown
        remarkPlugins={remarkPlugins}
        urlTransform={articleUrlTransform}
        components={components}
      >
        {body}
      </Markdown>
    </div>
  );
});
