import { useMemo } from 'react';
import { api } from '../../../services/api';
import { useKeyedFetch } from '../payments/useKeyedFetch';

export interface SelectedCreatorImages {
  /** 選択中のマスタのクリエイターの画像の保存先。未選択・読み込み中・失敗は null */
  master: { id: number; iconPath: string | null; coverPath: string | null } | null;
  /** 取り直す（プロフィールの確定でアイコン・カバーが埋まった後に呼ぶ） */
  reload: () => void;
}

/**
 * 詳細の見出しに出すマスタ側の画像（承認済み案 B）。マスタのデータ（`useMasterData`）は画像を持たないので、
 * 選択中のクリエイターの `GET /creators/:id/profile` から取る。鍵はクリエイター ID で、
 * 選び直したら前の人の応答を出さない（`useKeyedFetch`）。
 */
export function useSelectedCreatorImages(creatorId: number | null): SelectedCreatorImages {
  const { data, reload } = useKeyedFetch(
    creatorId === null ? null : `creator-images:${creatorId}`,
    () => api.getCreatorProfile(creatorId ?? 0),
    'クリエイターの画像の取得に失敗しました'
  );
  const master = useMemo(
    () => (data ? { id: data.id, iconPath: data.iconPath, coverPath: data.coverPath } : null),
    [data]
  );
  return { master, reload };
}
