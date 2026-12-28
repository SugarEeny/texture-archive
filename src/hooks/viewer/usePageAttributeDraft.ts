/**
 * 責務: ページ属性（DB 行。ComicInfo の <Page> 相当）の下書き状態（種別・単独表示・章題）の
 *       保持と、open 時の初期化・変更判定（isModified）・リセットを提供する。
 * 利用元: ViewerPageAttributeModal
 * 依存: types/pageAttribute の PageAttribute（DB 行）/ ComicPageType
 * 注意: 初期値は `open` になった瞬間の `value`（DB 行）を initialRef に固定する（閉じている間に
 *       props が差し替わっても同期しない。次のページを開く準備として裏で value が更新される
 *       ケースがあるため）。cbz 由来の値はここに混ぜない（混ぜると「開いて保存」しただけで
 *       cbz の値が DB に焼き付き、cbz 差し替えに追従しなくなる。cbz 由来のヒント表示は
 *       呼び出し側で別途 comicInfo を見て行う）。`usePageInfoDraft.ts` の attr 部分と同じ意味を
 *       単独フックとして持つ（単独なので `attr` 接頭辞は付けない名前にしている）。
 */
import { useState, useEffect, useRef } from 'react';
import type { ComicPageType, PageAttribute } from '../../types/pageAttribute';

interface Params {
  open: boolean;
  value?: PageAttribute;
}

export interface PageAttributeDraftValue {
  type: ComicPageType | null;
  doublePage: boolean | null;
  bookmark: string;
}

function computeInit(value: PageAttribute | undefined): PageAttributeDraftValue {
  return {
    type: value?.type ?? null,
    doublePage: value?.doublePage ?? null,
    bookmark: value?.bookmark ?? ''
  };
}

export function usePageAttributeDraft({ open, value }: Params) {
  const [attr, setAttrState] = useState<PageAttributeDraftValue>(() => computeInit(value));
  const initialRef = useRef<PageAttributeDraftValue>(computeInit(value));

  useEffect(() => {
    if (!open) return;
    const init = computeInit(value);
    initialRef.current = init;
    // open した瞬間の DB 行へ下書きを揃える（usePageInfoDraft と同じ初期化の形）
    setAttrState(init);
    // open のみをトリガーにする（閉じている間の value 更新には反応しない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function setAttr(patch: Partial<PageAttributeDraftValue>) {
    setAttrState((prev) => ({ ...prev, ...patch }));
  }

  const init = initialRef.current;
  const isModified =
    attr.type !== init.type ||
    attr.doublePage !== init.doublePage ||
    attr.bookmark.trim() !== init.bookmark.trim();

  return {
    attr,
    setAttr,
    isModified,
    reset: () => setAttrState(init)
  };
}
