import { createContext, useContext } from 'react';

/** 追加ページを丸ごと作り直す関数。AddPageResetBoundary の外では undefined */
export const AddPageResetContext = createContext<(() => void) | undefined>(undefined);

/** 追加ページの「すべてクリア」。Provider 外（編集画面・テスト）では undefined を返す */
export function useAddPageReset(): (() => void) | undefined {
  return useContext(AddPageResetContext);
}
