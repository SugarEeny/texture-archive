import { api } from '../../../services/api';
import { useKeyedFetch } from './useKeyedFetch';

/**
 * 決済の画面の右ペイン（その支払先の案・契約・プランの候補）。
 * `platform` と `payee` がそろうまで取らない。`creatorId` を渡すと候補のプランをそのクリエイターの
 * ものに差し替える（人が選んだクリエイター。変わったときだけ取り直す）。
 * 鍵は 3 つの値で作り、支払先を切り替えた直後は前の支払先の応答を返さない。
 */
export function usePaymentProposals(
  platform: string | null,
  payee: string | null,
  creatorId?: number
) {
  const key =
    platform === null || payee === null
      ? null
      : `${platform}\u0000${payee}\u0000${creatorId ?? ''}`;
  return useKeyedFetch(
    key,
    () => api.getPaymentProposals(platform ?? '', payee ?? '', creatorId),
    '決済の案の取得に失敗しました'
  );
}
