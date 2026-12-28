// 取り込みダイアログで人が確定した作者を、サイト上の ID の対応表（CollectedPayeeCreator）へ覚える要求にする。
// 純関数。「覚える」を呼ぶかどうかの条件をここに集める（配線フックは結果が null かだけを見る）。

import type { PayeeCreatorRememberRequest } from '../../../server/helpers/inbox/payments/paymentDtoTypes';
import type { MetadataPatch } from '../fileMetadata/applyMetadataImport';

export interface PayeeCreatorRememberInput {
  platformId: number;
  /** payload.primaryCreatorExternalId。無ければ覚えない */
  externalId: string | undefined;
  /** 「選んだ対応を覚える」チェック */
  rememberAliases: boolean;
  /** 確定後の持ち主の種類（ownerKindAfter）。購入のサークル（publisher）はクリエイターではないので覚えない */
  entityKind: 'creator' | 'publisher';
  patch: Pick<MetadataPatch, 'primaryEntity' | 'primaryCreatorName' | 'purchaseAuthor'>;
  /** フォームの今の作者の id（確定済みのときだけ。購入ページでは購入の作者の id） */
  currentAuthorId: number | null;
  /** サーバーが解決した作者。ID の対応で同じクリエイターに決まっていたなら覚え直さない */
  resolvedPrimary: { creatorId: number | null; matchedBy?: 'externalId' } | null;
}

/** 適用後の作者の id。名前だけ / 新規作成（id がまだ無い）は null */
function finalAuthorId(input: PayeeCreatorRememberInput): number | null {
  const { patch } = input;
  if (patch.primaryEntity !== undefined) return patch.primaryEntity.id;
  // 取り込む購入の作者は、引けていれば id が確定している（引けていなければ覚えない）
  if (patch.purchaseAuthor !== undefined) return patch.purchaseAuthor.id;
  // 作者欄を触らなければフォームの今の作者のまま。名前だけ入れたなら id は分からない
  return patch.primaryCreatorName === undefined ? input.currentAuthorId : null;
}

export function buildPayeeCreatorRemember(
  input: PayeeCreatorRememberInput
): PayeeCreatorRememberRequest | null {
  if (!input.rememberAliases || input.externalId === undefined) return null;
  if (input.entityKind !== 'creator') return null;
  const creatorId = finalAuthorId(input);
  if (creatorId === null) return null;
  const { resolvedPrimary } = input;
  if (resolvedPrimary?.matchedBy === 'externalId' && resolvedPrimary.creatorId === creatorId) {
    return null;
  }
  return { platformId: input.platformId, payeeExternalId: input.externalId, creatorId };
}
