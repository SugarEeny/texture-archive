import { HttpError } from '../HttpError';
import { findPlatformByName } from '../platformLookup';
import type { PrismaClient } from '../prismaClient';

/**
 * Platform を名前で引く（name → sourceName → 別名の順、`findPlatformByName`）。**見つからなくても作らない**。
 *
 * 人の操作・参照用（attach / paymentProposals / paymentsKeepOpen / importProposal）。
 * ブラウザ拡張の投函は `ensureInboxPlatform`（未登録は仮登録で受ける）。以下は作らない理由。
 *
 * `entityResolver.ts` の resolvePublisher / resolveSeries 等は find-or-create だが、あちらの入力は
 * 画面のフォーム（＝人が見て打った名前）で、ここの入力は API キーを持つ外部プロセス（ブラウザ拡張）が
 * 自動で送ってくる名前という違いがある。拡張のサイトモジュールが名前を1文字間違える / サイト名の
 * 表記揺れをそのまま送る、といった事故がそのまま Platform マスタの新規行になると、
 * 誰も気付かないうちにマスタが増殖し、作品も別プラットフォームへ散る。
 * マスタを増やすのは人の判断に残し、ここは 400 で突き返して拡張側の設定を直させる。
 */
export async function resolvePlatformId(db: PrismaClient, name: string): Promise<number> {
  // trim + NFC は findPlatformByName 側でそろえる。エラー文には同じ形の名前を出す
  const nfcName = name.trim().normalize('NFC');
  const platform = await findPlatformByName(db, nfcName);
  if (!platform) {
    throw new HttpError(
      400,
      `未登録のプラットフォームです: ${nfcName}（先に設定画面で追加してください）`,
      { platform: nfcName }
    );
  }
  return platform.id;
}
