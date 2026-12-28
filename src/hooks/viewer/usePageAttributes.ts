/**
 * 責務: 作品のページ属性（DB 行。ComicInfo の <Page> 相当）の取得と保存（楽観的更新）
 * 利用元: useViewerOrchestrator
 * 依存: api.getPageAttributes / api.updatePageAttribute / viewerPrefetch（takePageAttributes）
 * 注意: Map<page, PageAttribute> を作品 id と組で持ち、id が違う間は空を返す。ビューアは
 *       バリアント / 読了後の遷移で画面を作り直さずに作品だけ切り替わるため、前の作品の行を
 *       新しい作品に混ぜないための措置（effect で state を空にするより導出の方が隙間が無い）。
 *       save は楽観的更新でサーバ失敗時はロールバックしない（再読込で戻る）。戻り値は成否
 *       （true/false）で、一括適用が失敗件数を数えるために使う。楽観値は失敗しても残す
 *       （再読込で戻る）。
 *       3 値すべて null の行は「消えた」と解釈して Map から外す（サーバも行を消している）。
 *       loaded は「この作品の取得が終わった」旗（失敗しても空として確定するので true）。
 *       着地の補正（useLandingCorrection）がヒントの出揃いを待つのに使う。
 */
import { useState, useEffect, useMemo, useCallback } from 'react';
import { api } from '../../services/api';
import { takePageAttributes } from '../../utils/viewerPrefetch';
import type { PageAttribute, PageAttributeInput } from '../../types/pageAttribute';

export type PageAttributeMap = ReadonlyMap<number, PageAttribute>;

const EMPTY: PageAttributeMap = new Map();

function isAllDefault(a: PageAttribute): boolean {
  return a.type === null && a.doublePage === null && a.bookmark === null;
}

/** キー省略 = 変更しない / null = 既定へ戻す（サーバの zod と同じ規約） */
function applyInput(existing: PageAttribute, input: PageAttributeInput): PageAttribute {
  return {
    page: existing.page,
    type: input.type !== undefined ? input.type : existing.type,
    doublePage: input.doublePage !== undefined ? input.doublePage : existing.doublePage,
    bookmark: input.bookmark !== undefined ? input.bookmark : existing.bookmark
  };
}

function withRow(prev: PageAttributeMap, row: PageAttribute): PageAttributeMap {
  const next = new Map(prev);
  if (isAllDefault(row)) next.delete(row.page);
  else next.set(row.page, row);
  return next;
}

export function usePageAttributes(contentId: number) {
  const [store, setStore] = useState<{ contentId: number; byPage: PageAttributeMap } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (takePageAttributes(contentId) ?? api.getPageAttributes(contentId))
      .then((res) => {
        if (cancelled) return;
        setStore({ contentId, byPage: new Map(res.attributes.map((a) => [a.page, a])) });
      })
      .catch(() => {
        // 取得失敗は「属性なし」として続行する（表示制御は従来の自動判定に落ちるだけ）
        if (!cancelled) setStore({ contentId, byPage: EMPTY });
      });
    return () => {
      cancelled = true;
    };
  }, [contentId]);

  const loaded = store?.contentId === contentId;
  const byPage = loaded ? store.byPage : EMPTY;
  const list = useMemo(() => [...byPage.values()].sort((a, b) => a.page - b.page), [byPage]);

  const save = useCallback(
    async (page: number, input: PageAttributeInput): Promise<boolean> => {
      const update = (f: (prev: PageAttributeMap) => PageAttributeMap) =>
        setStore((prev) => ({
          contentId,
          byPage: f(prev?.contentId === contentId ? prev.byPage : EMPTY)
        }));

      update((prev) => {
        const existing = prev.get(page) ?? { page, type: null, doublePage: null, bookmark: null };
        return withRow(prev, applyInput(existing, input));
      });

      try {
        const result = await api.updatePageAttribute(contentId, page, input);
        update((prev) => withRow(prev, result));
        return true;
      } catch {
        // 失敗時はロールバックしない（再読込で戻る）
        return false;
      }
    },
    [contentId]
  );

  return { byPage, list, save, loaded };
}
