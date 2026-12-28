import { useEffect, useState } from 'react';
import { validateIconFile } from '@/utils/entityIconFile';

/**
 * フォームが持つタグ画像の変更内容。未変更は値ごと持たない（`undefined`）。
 * - `file`: 選んだファイルをアップロードする
 * - `content`: 作品のサムネをコピーして使う（previewUrl はプレビュー表示用）
 * - `clear`: 登録済みの画像を外す
 */
export type TagImageChange =
  | { kind: 'file'; file: File }
  | { kind: 'content'; contentId: number; previewUrl: string }
  | { kind: 'clear' };

export interface TagImagePickApi {
  /** プレビューに出す URL。変更なしなら初期 URL、clear 済みなら null */
  displayUrl: string | null;
  /** 初期状態から変わっているか（ダイアログの extraDirty へ合流） */
  isDirty: boolean;
  /** 直近のファイル選択を断った理由（日本語）。次の選択・clear・reset で消える */
  error: string | null;
  /** 保存時に渡す変更。**未変更なら undefined** */
  change: TagImageChange | undefined;
  /** 検査に通れば選択を差し替える。NG なら error だけ立て、直前の状態は変えない */
  selectFile: (file: File) => void;
  selectContent: (contentId: number, previewUrl: string) => void;
  /** 画像なしにする。初期が空なら未変更へ戻る */
  clear: () => void;
  reset: () => void;
}

/**
 * タグ編集ダイアログの画像欄の状態（`useBannerImagePick` と同じ形）。
 * 初期 URL はマウント時に確定する（ダイアログは対象ごとに作り直される前提）。
 * 形式・サイズの検査は `validateIconFile`（アイコンの作法。SVG も可・上限 50MB）。
 */
export function useTagImagePick(initialUrl: string | null): TagImagePickApi {
  const [initial] = useState(() => initialUrl);
  const [change, setChange] = useState<TagImageChange | undefined>(undefined);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // object URL は作る側（ハンドラ）が state に載せ、解放だけ cleanup で行う
  useEffect(() => {
    if (objectUrl === null) return;
    return () => URL.revokeObjectURL(objectUrl);
  }, [objectUrl]);

  let displayUrl = initial;
  if (change?.kind === 'file') displayUrl = objectUrl;
  else if (change?.kind === 'content') displayUrl = change.previewUrl;
  else if (change?.kind === 'clear') displayUrl = null;

  return {
    displayUrl,
    isDirty: change !== undefined,
    error,
    change,
    selectFile: (file) => {
      const message = validateIconFile(file);
      setError(message);
      if (message !== null) return;
      setObjectUrl(URL.createObjectURL(file));
      setChange({ kind: 'file', file });
    },
    selectContent: (contentId, previewUrl) => {
      setError(null);
      setObjectUrl(null);
      setChange({ kind: 'content', contentId, previewUrl });
    },
    clear: () => {
      setError(null);
      setObjectUrl(null);
      setChange(initial !== null ? { kind: 'clear' } : undefined);
    },
    reset: () => {
      setError(null);
      setObjectUrl(null);
      setChange(undefined);
    }
  };
}
