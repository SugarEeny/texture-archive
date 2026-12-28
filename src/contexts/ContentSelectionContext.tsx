// Context 定義と hook のみ（Provider は ContentSelectionProvider.tsx。react-refresh 対応で分離）
import { createContext, useContext } from 'react';
import { UseContentSelectionReturn } from '../hooks/useContentSelection';

/**
 * 選択中の作品に対する一括操作の種別。
 *
 * 実体（API 呼び出しと確認ダイアログ）は一覧ページ側が持ち、ヘッダーの選択モードバーは
 * 種別を投げるだけにする。バーは AppLayout のヘッダー配下にいてページと兄弟なので、
 * props では渡せないため Context を経由する。
 */
export type BatchAction = 'delete' | 'restore' | 'permanentDelete';

export type BatchHandlers = Partial<Record<BatchAction, () => void>>;

export interface ContentSelectionContextValue extends UseContentSelectionReturn {
  /** 一覧ページが自分の担当する一括操作を登録する。渡した種別だけが差し替わる */
  registerBatchHandlers: (handlers: BatchHandlers) => void;
  /** 未登録の種別を投げても何も起きない（ページ遷移直後の空撃ち対策） */
  triggerBatch: (action: BatchAction) => void;
}

const defaultValue: ContentSelectionContextValue = {
  selectedIds: new Set(),
  selectionMode: false,
  selectedCount: 0,
  selectionModeRef: { current: false },
  isSelected: () => false,
  handleCardClick: () => false,
  addToSelection: () => {},
  removeFromSelection: () => {},
  clearSelection: () => {},
  registerBatchHandlers: () => {},
  triggerBatch: () => {}
};

export const ContentSelectionContext = createContext<ContentSelectionContextValue>(defaultValue);

export function useContentSelectionCtx() {
  return useContext(ContentSelectionContext);
}
