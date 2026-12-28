import { useCallback, useMemo, useState } from 'react';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import type { InsertSection } from '../../utils/articleDrafts/insertSources';
import { buildPendingLookup } from '../../utils/articleDrafts/pendingRefLookup';

/**
 * 追加 / 編集ページの「記事」タブの開閉と、挿入元（区画・lookup）。
 * 「記事」は selectedSlotId に入れず、別の open で持つ（スロットの選択状態を失わない）。
 * sections（挿入元の区画）は呼び出し側が組む。入力が変わらない限り同じ参照を渡すこと
 * （lookup はそれに従う。打鍵では再計算しない）
 */
export function useArticleTab(sections: readonly InsertSection[]) {
  const { items, activeKey, actions } = useArticleDraftsList();
  const [open, setOpen] = useState(false);
  const lookup = useMemo(() => buildPendingLookup(sections), [sections]);

  // 本体の下書き（target: main）はタブにならないので、開く対象にも件数にも数えない
  const children = useMemo(() => items.filter((i) => i.target !== 'main'), [items]);
  /** 開く。選択中の子の記事が無く 1 件以上あれば先頭を選ぶ。key があればそれを選ぶ */
  const openTab = useCallback(
    (key?: string) => {
      setOpen(true);
      if (key) actions.select(key);
      else if (children.length > 0 && !children.some((c) => c.key === activeKey)) {
        // 選択が無い / 本体の下書きを選んでいるなら、先頭の子の記事を選ぶ
        actions.select(children[0].key);
      }
    },
    [actions, activeKey, children]
  );
  const closeTab = useCallback(() => setOpen(false), []);
  /** 作品側の欄へスクロールする。記事タブ中は欄が hidden の中なので、閉じて描画されてから（rAF 2 回） */
  const scrollWhenClosed = useCallback(
    (scroll: () => void) => {
      if (!open) return scroll();
      setOpen(false);
      requestAnimationFrame(() => requestAnimationFrame(scroll));
    },
    [open]
  );
  const count = children.length;
  // 開閉・件数・挿入元が変わらない限り同じ参照（Shell 側の articleTab の useMemo が効くように）
  return useMemo(
    () => ({ open, openTab, closeTab, scrollWhenClosed, sections, lookup, count }),
    [open, openTab, closeTab, scrollWhenClosed, sections, lookup, count]
  );
}
