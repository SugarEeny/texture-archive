import { ApiError } from '../services/apiFetch';

/** 削除がサーバーに断られたときにダイアログへ出す内容 */
export interface DeleteBlocked {
  message: string;
  /** 削除を止めた作品の名前（アップロード中 / ファイル実体を貸している） */
  titles: string[];
}

function titlesOf(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((item: unknown) =>
    item && typeof item === 'object' && typeof (item as { title?: unknown }).title === 'string'
      ? [(item as { title: string }).title]
      : []
  );
}

/**
 * 削除 API の失敗が「削除できない理由」（409）なら取り出す。それ以外は null で、呼び出し側が投げ直す。
 * 作品の一覧はガードごとにキーが違う（uploadingGuard = uploading / lenderGuard = blocked）
 */
export function deleteBlockedFrom(err: unknown): DeleteBlocked | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const detail = (err.detail ?? {}) as { uploading?: unknown; blocked?: unknown };
  return {
    message: err.message,
    titles: [...titlesOf(detail.uploading), ...titlesOf(detail.blocked)]
  };
}

/** 削除を実行し、断られた（409）なら理由を返す。それ以外の失敗は投げ直す */
export async function runDelete(run: () => Promise<void>): Promise<DeleteBlocked | null> {
  try {
    await run();
    return null;
  } catch (e) {
    const blocked = deleteBlockedFrom(e);
    if (!blocked) throw e;
    return blocked;
  }
}
