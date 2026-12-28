import { useEffect, useState } from 'react';
import { validateBannerFile, type BannerChange } from '@/utils/bannerImage';

export interface BannerImagePickApi {
  /** プレビューに出す URL。選択中なら object URL、クリア済みなら null、未変更なら初期 URL */
  displayUrl: string | null;
  /** 新しく選んだ直後だけ実ファイル名。登録済みの画像は実名を保存していないので null */
  fileName: string | null;
  /** 初期状態から変わっているか（ダイアログの extraDirty へ合流） */
  isDirty: boolean;
  /** 直近の選択を断った理由（表示用の日本語）。次の選択・クリア・リセットで消える */
  error: string | null;
  /**
   * 保存時に `createPlan` / `updatePlan` の banner 引数へ渡す変更。**未変更なら undefined**
   * （サーバは未指定なら既存のバナーに触らない）。新規選択なら set、登録済みをクリアしたなら clear。
   */
  submitBanner: BannerChange | undefined;
  /** 検査に通れば選択を差し替える。NG なら error だけ立て、直前の状態は変えない */
  select: (file: File) => void;
  /** 画像なしにする。登録済みがあれば clear、新規選択だけだったら変更なしへ戻る */
  clear: () => void;
  /** 初期状態へ戻す（欄のリセット操作と、送信成功後の後始末を兼ねる） */
  reset: () => void;
}

interface Picked {
  file: File;
  /** プレビュー用の object URL。revoke は effect の cleanup が担当する */
  url: string;
}

/**
 * プラン編集ダイアログのバナー画像欄用の状態（`useAliasChips` と同じ形でフォームへ差し込む）。
 * 初期 URL はマウント時に確定する（編集ダイアログは対象ごとに key で作り直される前提）。
 * 検査は `validateBannerFile`（形式・サイズ）。中身の検証はサーバが行う。
 */
export function useBannerImagePick(initialUrl: string | null): BannerImagePickApi {
  const [initial] = useState(() => initialUrl);
  const [picked, setPicked] = useState<Picked | null>(null);
  // 登録済みの画像を外す指定。picked と排他（どちらかが立つと、もう一方は落ちる）
  const [cleared, setCleared] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // object URL は選び直し・クリア・リセット・アンマウントのいずれでも必ず解放する。
  // 作るのはイベントハンドラ側、解放だけ effect の cleanup で行う（effect 内で setState しない）
  const previewUrl = picked?.url ?? null;
  useEffect(() => {
    if (previewUrl === null) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const isDirty = picked !== null || cleared;

  let displayUrl = initial;
  if (picked) displayUrl = picked.url;
  else if (cleared) displayUrl = null;

  let submitBanner: BannerChange | undefined;
  if (picked) submitBanner = { kind: 'set', file: picked.file };
  else if (cleared) submitBanner = { kind: 'clear' };

  return {
    displayUrl,
    fileName: picked?.file.name ?? null,
    isDirty,
    error,
    submitBanner,
    select: (file) => {
      const message = validateBannerFile(file);
      setError(message);
      if (message !== null) return;
      setPicked({ file, url: URL.createObjectURL(file) });
      setCleared(false);
    },
    clear: () => {
      setError(null);
      setPicked(null);
      // 初期が空なら、外すものが無いので変更なしへ戻る
      setCleared(initial !== null);
    },
    reset: () => {
      setError(null);
      setPicked(null);
      setCleared(false);
    }
  };
}
