import { useCallback, useState } from 'react';
import { safeGetItem, safeSetItem } from '../../utils/safeLocalStorage';
import { SIDEBAR_SECTIONS, type SidebarSectionId } from './sidebarSections';

const STORAGE_KEY = 'ta.sidebar.openSections';

type OpenMap = Partial<Record<SidebarSectionId, boolean>>;

/**
 * 保存値を読む。配列ではなく「触ったセクションだけの Record」にしているので、
 * 後からセクションを足しても未登録キーは defaultOpen へフォールバックする。
 */
function loadOpenMap(): OpenMap {
  const raw = safeGetItem(STORAGE_KEY);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    // 未知のキーや boolean 以外の値は捨てる（手で書き換えられた値で壊れないように）
    return Object.fromEntries(
      Object.entries(parsed).filter(([k, v]) => k in SIDEBAR_SECTIONS && typeof v === 'boolean')
    ) as OpenMap;
  } catch {
    return {};
  }
}

/**
 * サイドバーのアコーディオン開閉状態。端末ごとの見た目なので localStorage に持つ。
 *
 * 優先順位は **保存値 > 現在地 > デフォルト**。
 * 保存値が無いセクションは、現在地を含むなら開いた状態から始める（畳まれたセクションの
 * ページへ直接来ても現在地を見失わないため）。ただしこれは初期値にすぎず、
 * 現在地にいる間も畳める。ナビゲーションが保存値を書き換えることはない。
 */
export function useSidebarSections(
  pathname: string,
  search: string
): {
  isOpen: (id: SidebarSectionId) => boolean;
  toggle: (id: SidebarSectionId) => void;
  containsActive: (id: SidebarSectionId) => boolean;
} {
  const [openMap, setOpenMap] = useState<OpenMap>(loadOpenMap);

  const containsActive = useCallback(
    (id: SidebarSectionId): boolean => SIDEBAR_SECTIONS[id].matches(pathname, search),
    [pathname, search]
  );

  const openOf = useCallback(
    (id: SidebarSectionId, map: OpenMap): boolean =>
      map[id] ?? (containsActive(id) || SIDEBAR_SECTIONS[id].defaultOpen),
    [containsActive]
  );

  const isOpen = useCallback(
    (id: SidebarSectionId): boolean => openOf(id, openMap),
    [openOf, openMap]
  );

  // 反転元は「いま画面に見えている状態」。defaultOpen から反転させると、
  // 自動展開で開いているセクションを押したときに閉じずに開き直してしまう
  const toggle = useCallback(
    (id: SidebarSectionId) => {
      setOpenMap((prev) => {
        const next = { ...prev, [id]: !openOf(id, prev) };
        safeSetItem(STORAGE_KEY, JSON.stringify(next));
        return next;
      });
    },
    [openOf]
  );

  return { isOpen, toggle, containsActive };
}
