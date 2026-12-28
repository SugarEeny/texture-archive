import { createContext } from 'react';

/**
 * UnifiedModal の closeOnBrowserBack の既定値。既定は true（ブラウザの戻るでモーダルを閉じる）。
 * ビューアーのように外側のフック（useBrowserBackDismiss）が履歴を積む画面は、Provider で false にして
 * 二重に積まないようにする。UnifiedModal の closeOnBrowserBack prop を明示すればそちらが優先される
 */
export const ModalBrowserBackDefaultContext = createContext<boolean>(true);
