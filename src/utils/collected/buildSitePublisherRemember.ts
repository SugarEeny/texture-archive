// 取り込みダイアログで人が確定したサークルを、サイト上の ID の対応表
// （CollectedSitePublisher、§21）へ覚える要求にする。純関数。buildPayeeCreatorRemember の出版社版。

import type { SitePublisherRememberRequest } from '../../../server/helpers/inbox/publisherProfiles/publisherProfileDtoTypes';
import type { MetadataPatch } from '../fileMetadata/applyMetadataImport';

export interface SitePublisherRememberInput {
  platformId: number;
  /** payload.publisherExternalId。無ければ覚えない */
  externalId: string | undefined;
  /** 「選んだ対応を覚える」チェック */
  rememberAliases: boolean;
  /** 確定後の持ち主の種類（ownerKindAfter）。作者（クリエイター）になるならサークルの対応は覚えない */
  entityKind: 'creator' | 'publisher';
  patch: Pick<
    MetadataPatch,
    'primaryEntity' | 'primaryCreatorName' | 'publisherName' | 'publisherId'
  >;
  /** フォームの今のサークルの id（確定済みのときだけ） */
  currentPublisherId: number | null;
  /** サーバーが解決したサークル。ID の対応で同じサークルに決まっていたなら覚え直さない */
  resolvedPublisher: { id: number | null; matchedBy?: 'externalId' } | null;
}

/**
 * 適用後のサークルの id。`applyMetadataPatchToForm` が当てる順（publisher の行 → primaryCreator の行 →
 * 必須欄の primaryEntity）の最後が勝つ。名前だけ / 新規作成（id がまだ無い）は null
 */
function finalPublisherId(input: SitePublisherRememberInput): number | null {
  const { patch } = input;
  if (patch.primaryEntity !== undefined) return patch.primaryEntity.id;
  // primaryCreator の行は名前だけを欄へ入れて id を捨てる。どのサークルか分からないので覚えない
  if (patch.primaryCreatorName !== undefined) return null;
  if (patch.publisherName !== undefined) return patch.publisherId ?? null;
  return input.currentPublisherId;
}

export function buildSitePublisherRemember(
  input: SitePublisherRememberInput
): SitePublisherRememberRequest | null {
  if (!input.rememberAliases || input.externalId === undefined) return null;
  if (input.entityKind !== 'publisher') return null;
  const publisherId = finalPublisherId(input);
  if (publisherId === null) return null;
  const { resolvedPublisher } = input;
  if (resolvedPublisher?.matchedBy === 'externalId' && resolvedPublisher.id === publisherId) {
    return null;
  }
  return { platformId: input.platformId, publisherExternalId: input.externalId, publisherId };
}
