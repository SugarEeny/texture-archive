// Context 定義と hook のみ。Provider は AppLayoutRefsContext.Provider を直接使う
// （react-refresh 対応でコンポーネント alias の export はしない）
import { createContext, useContext, type RefObject } from 'react';

interface AppLayoutRefs {
  sidebarRef: RefObject<HTMLElement | null>;
  headerRef: RefObject<HTMLElement | null>;
}

export const AppLayoutRefsContext = createContext<AppLayoutRefs | null>(null);

export function useAppLayoutRefs() {
  return useContext(AppLayoutRefsContext);
}
