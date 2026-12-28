import { createContext, useContext } from 'react';

/**
 * 作品形式の欄の下に「ファイルを入れると形式が決まります…」の注記を出すか。
 * 追加ページの Shell が張る（ファイルが無く形式が未選択の間だけ true）。
 * Provider の外（編集ページなど）は false
 */
export const ContentTypeHintContext = createContext(false);

export function useContentTypeHint(): boolean {
  return useContext(ContentTypeHintContext);
}
