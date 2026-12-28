import { useDeferredValue, useMemo } from 'react';
import type { TaResolveContext } from '../../utils/markdown/resolveTaRef';
import { MarkdownBody } from './MarkdownBody';
import {
  CollectedRefPreviewContext,
  type CollectedRefPreviewValue
} from './collectedRefPreviewContext';

/** 採録の記事は作品側の `ta:page` 等を持たないので、解決先の無い定数を渡す（identity を固定して再パースを避ける） */
const EMPTY_TA_CONTEXT: TaResolveContext = {
  mainContentId: 0,
  members: [],
  pageUrl: () => ''
};

/**
 * 採録の記事本文のプレビュー。束の切替（rows の変化）は Context 経由で画像の描画だけを更新し、
 * Markdown（memo 済み）は再パースしない。長い本文は useDeferredValue で後回しにする
 */
export function CollectedArticlePreview({
  body,
  sets,
  rows,
  neutralMissing
}: { body: string } & CollectedRefPreviewValue) {
  const deferred = useDeferredValue(body, '');
  const value = useMemo(() => ({ sets, rows, neutralMissing }), [sets, rows, neutralMissing]);
  return (
    <CollectedRefPreviewContext.Provider value={value}>
      {deferred === '' && body !== '' ? (
        <p className='text-sm text-muted-foreground'>本文を整形しています…</p>
      ) : (
        <MarkdownBody body={deferred} ctx={EMPTY_TA_CONTEXT} />
      )}
    </CollectedRefPreviewContext.Provider>
  );
}
