import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { countPendingRefs } from '../../utils/articleDrafts/articleDraftSummary';
import type { TaResolveContext } from '../../utils/markdown/resolveTaRef';
import { MarkdownBody } from './MarkdownBody';
import {
  CollectedRefPreviewContext,
  type CollectedRefPreviewValue
} from './collectedRefPreviewContext';
import { PendingRefPreviewContext, type PendingRefPreviewValue } from './pendingRefPreviewContext';

/** これを超える本文は、入力が止まってからプレビューする */
export const PREVIEW_IDLE_LENGTH = 20_000;
export const PREVIEW_IDLE_MS = 400;

/**
 * プレビューに渡す本文。短い本文は useDeferredValue で遅らせるだけ。
 * Markdown の解析は 1 コンポーネントの中で同期的に走り割り込めないので、長い本文は deferred では
 * 打鍵が止まる（20 万文字の開発ビルドで 1 打鍵ごとに約 800ms）。入力が止まるまで解析を始めない
 */
function usePreviewBody(body: string): string {
  const deferred = useDeferredValue(body);
  const [idle, setIdle] = useState(body);
  const long = body.length > PREVIEW_IDLE_LENGTH;
  useEffect(() => {
    if (!long) return;
    const timer = setTimeout(() => setIdle(body), PREVIEW_IDLE_MS);
    return () => clearTimeout(timer);
  }, [body, long]);
  return long ? idle : deferred;
}

/**
 * 下書きのプレビュー。入力を止めないよう、本文は遅らせて描く（usePreviewBody）。
 * lookup を渡すと、保存前のファイルの参照（ta:pending/…）を手元のファイルで描く
 * （渡さなければ記事の画面と同じ「アップロードされていないファイル」の注記になる）。
 * 未確定の参照の件数をヘッダーに出す。警告の色は枠と文字だけで、面は敷かない
 */
export function ArticleDraftPreview({
  body,
  ctx,
  lookup,
  collectedView
}: {
  body: string;
  ctx: TaResolveContext;
  lookup?: PendingRefPreviewValue['lookup'];
  /** 採録の参照（ta:images/n など）を描くための束・行。親が安定した参照で渡す。無ければ従来どおり */
  collectedView?: CollectedRefPreviewValue | null;
}) {
  const preview = usePreviewBody(body);
  const pendingCount = useMemo(() => countPendingRefs(preview), [preview]);
  const view = useMemo(() => (lookup ? { lookup } : null), [lookup]);
  return (
    <div className='flex h-full min-h-0 flex-col'>
      <div className='flex min-h-9 items-center gap-2 pb-2'>
        <span className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
          プレビュー
        </span>
        {pendingCount > 0 && (
          <span className='ml-auto text-xs font-semibold text-warning'>
            未確定の参照 {pendingCount} 件
          </span>
        )}
      </div>
      <div className='min-h-40 flex-1 overflow-y-auto rounded-lg border border-border bg-card px-3.5 py-3'>
        {preview.trim() ? (
          <CollectedRefPreviewContext.Provider value={collectedView ?? null}>
            <PendingRefPreviewContext.Provider value={view}>
              <MarkdownBody body={preview} ctx={ctx} />
            </PendingRefPreviewContext.Provider>
          </CollectedRefPreviewContext.Provider>
        ) : (
          <p className='py-8 text-center text-sm text-muted-foreground'>
            本文を入力するとここにプレビューが出ます
          </p>
        )}
      </div>
    </div>
  );
}
