/**
 * 責務: 選択済みページへページ属性（種別 / 単独表示）を一括適用し、進捗と失敗件数を持つ
 * 利用元: ViewerAttributeListBody（予定）
 * 依存: runWithConcurrency（並列数を絞ったワーカープール実行）/ save（呼び出し元の
 *       usePageAttributes.save。楽観的更新込みで true/false を返す契約）
 * 注意: ロールバックしない（save の規約どおり。失敗ページも楽観値が残るので UI は失敗件数と
 *       再試行を必ず出す）。章題（bookmark）は一括適用の対象外なので、種別と単独表示を消す
 *       `CLEAR_TYPE_AND_SPREAD_INPUT` は type / doublePage の 2 キーだけを持つ。
 *       実行中（status='running'）の再入は ref で弾く（state だと同一 tick の二重呼び出しを
 *       弾けないため）。apply / retry は結果（`BulkApplyOutcome`）を返す。`skipped` は
 *       「実行されなかった」の合図で、失敗 0 件の `done` と区別する — 呼び出し側は skipped の
 *       ときに選択解除などの後処理をしてはいけない。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { runWithConcurrency } from '../../utils/runWithConcurrency';
import type { ComicPageType, PageAttributeInput } from '../../types/pageAttribute';

export type BulkTypeChoice = 'keep' | 'none' | ComicPageType;
export type BulkSpreadChoice = 'keep' | 'auto' | 'single' | 'pair';

/** 「変更しない」の項目はキーを積まない。両方 keep なら null（適用するものが無い） */
export function buildBulkInput(
  type: BulkTypeChoice,
  spread: BulkSpreadChoice
): PageAttributeInput | null {
  const input: PageAttributeInput = {};
  if (type !== 'keep') input.type = type === 'none' ? null : type;
  if (spread !== 'keep') {
    input.doublePage = spread === 'auto' ? null : spread === 'single';
  }
  return Object.keys(input).length > 0 ? input : null;
}

/** 「選択ページの種別と単独表示を消す」= この 2 キーだけ送る。章題（bookmark）は送らない */
export const CLEAR_TYPE_AND_SPREAD_INPUT: PageAttributeInput = { type: null, doublePage: null };

export const BULK_APPLY_CONCURRENCY = 6;

export type BulkApplyProgress = {
  status: 'idle' | 'running' | 'done';
  done: number;
  total: number;
  failedPages: readonly number[];
};

/** apply / retry の結果。skipped = 実行中の再入や失敗なしの再試行で実行されなかった */
export type BulkApplyOutcome =
  | { status: 'skipped' }
  | { status: 'done'; failedPages: readonly number[] };

const SKIPPED: BulkApplyOutcome = { status: 'skipped' };

const IDLE_PROGRESS: BulkApplyProgress = { status: 'idle', done: 0, total: 0, failedPages: [] };

export function usePageAttributeBulkApply(
  save: (page: number, input: PageAttributeInput) => Promise<boolean>
): {
  progress: BulkApplyProgress;
  apply: (pages: readonly number[], input: PageAttributeInput) => Promise<BulkApplyOutcome>;
  retry: () => Promise<BulkApplyOutcome>;
  reset: () => void;
} {
  const [progress, setProgress] = useState<BulkApplyProgress>(IDLE_PROGRESS);
  const runningRef = useRef(false);
  const mountedRef = useRef(true);
  const lastInputRef = useRef<PageAttributeInput | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const run = useCallback(
    async (pages: readonly number[], input: PageAttributeInput): Promise<BulkApplyOutcome> => {
      if (runningRef.current) return SKIPPED;
      runningRef.current = true;
      lastInputRef.current = input;
      const total = pages.length;
      if (mountedRef.current) setProgress({ status: 'running', done: 0, total, failedPages: [] });

      try {
        const results = await runWithConcurrency(
          pages,
          BULK_APPLY_CONCURRENCY,
          async (page) => {
            const ok = await save(page, input);
            if (!ok) throw new Error(`save failed for page ${page}`);
            return page;
          },
          (done) => {
            if (mountedRef.current) setProgress((prev) => ({ ...prev, done }));
          }
        );

        const failedPages = results
          .filter((r) => !r.ok)
          .map((r) => r.item)
          .sort((a, b) => a - b);

        if (mountedRef.current) setProgress({ status: 'done', done: total, total, failedPages });
        return { status: 'done', failedPages };
      } finally {
        runningRef.current = false;
      }
    },
    [save]
  );

  const apply = useCallback(
    (pages: readonly number[], input: PageAttributeInput) => run(pages, input),
    [run]
  );

  const retry = useCallback(async (): Promise<BulkApplyOutcome> => {
    if (runningRef.current) return SKIPPED;
    const input = lastInputRef.current;
    const failedPages = progress.failedPages;
    if (!input || failedPages.length === 0) return SKIPPED;
    return run(failedPages, input);
  }, [progress.failedPages, run]);

  const reset = useCallback(() => {
    if (runningRef.current) return;
    setProgress(IDLE_PROGRESS);
  }, []);

  return { progress, apply, retry, reset };
}
