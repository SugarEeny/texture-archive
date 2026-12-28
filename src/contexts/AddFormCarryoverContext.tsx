// Context 定義と hook のみ（Provider は AddFormCarryoverProvider.tsx。react-refresh 対応で分離）
import { createContext, useContext } from 'react';
import type { FileSlot } from '../utils/fileUtils';
import type { ArticleDraftsState } from '../utils/articleDrafts/articleDraftsReducer';
import type { RelationDraft } from '../hooks/relations/relationDrafts';

export type CarryoverPayload = {
  title: string;
  score: number | null;
  contentTypeId: string;
  maturityRatingId: string;
  platformId: number | '';
  releaseDate: string;
  description: string;
  creators: Array<{ id: number | null; name: string; roleId: string }>;
  tags: Array<{ id: number | null; name: string; primaryParentTitle?: string | null }>;
  fileSlots: FileSlot[];
  relations?: RelationDraft[];
  /**
   * 手書きの記事の下書きだけ（採録由来・空の新規は載せない）。**consume() の戻りには含まれない**:
   * ページの consume は masterData 読み込み前に走り、呼ぶと消えるので、別の口（peek / clear）で受ける
   */
  articleDrafts?: ArticleDraftsState;
};

export type AddFormCarryoverContextValue = {
  setPending: (p: CarryoverPayload) => void;
  /** 記事を除いた payload。読むと消える */
  consume: () => Omit<CarryoverPayload, 'articleDrafts'> | null;
  /** 持ち越された記事の下書きを**読むだけ**（純粋。初期化で呼んでよい。消すのは clearArticleDrafts） */
  peekArticleDrafts: () => ArticleDraftsState | null;
  /** 受け取った後に呼ぶ（effect から）。StrictMode で二重に走っても害はない */
  clearArticleDrafts: () => void;
};

export const AddFormCarryoverContext = createContext<AddFormCarryoverContextValue | null>(null);

export function useAddFormCarryover() {
  const ctx = useContext(AddFormCarryoverContext);
  if (!ctx) throw new Error('useAddFormCarryover must be used within AddFormCarryoverProvider');
  return ctx;
}
