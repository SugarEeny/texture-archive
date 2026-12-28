// 採録 → 追加 / 編集ページへの導線と、一覧の表示に要る純関数。
//
// 採録 id の受け渡しは URL クエリ `?collected=<id>`（リロードで消えず、編集側に Provider が要らない）。
// 読み取ったページは setSearchParams(replace) でクエリを剥がし、保存後の再オープンを防ぐ。

import { API_BASE } from '../../services/api/http';
import type { PlatformType } from '../../services/api/types';
import type { CollectedItem } from '../../services/api/inboxApi';
import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';

export const COLLECTED_PARAM = 'collected';

/** 追加ページのパスだけ social-media（ハイフン）。router.tsx の宣言どおり */
const ADD_PATH: Record<PlatformType, string> = {
  purchase: '/contents/add/purchase',
  subscription: '/contents/add/subscription',
  social_media: '/contents/add/social-media'
};

export function addPagePathFor(platformType: PlatformType, collectedId: number): string {
  return `${ADD_PATH[platformType]}?${COLLECTED_PARAM}=${collectedId}`;
}

/** 編集ルートは social_media（アンダースコア）のまま。router.tsx の宣言どおり */
export function editPagePathFor(
  contentId: number,
  platformType: PlatformType,
  collectedId: number
): string {
  return `/contents/${contentId}/edit/${platformType}?${COLLECTED_PARAM}=${collectedId}`;
}

/** `?collected=` を正の整数として読む。無い / 形が違えば null */
export function readCollectedParam(searchParams: URLSearchParams): number | null {
  const raw = searchParams.get(COLLECTED_PARAM);
  return raw !== null && /^[1-9]\d*$/.test(raw) ? Number(raw) : null;
}

export type CollectedStatus = 'broken' | 'linked' | 'unlinked';

/** 壊れている（必須項目が取れなかった）が最優先。サイト改装に気付く口なので紐付けの有無で隠さない */
export function collectedStatusOf(
  item: Pick<CollectedItem, 'missing' | 'linkedContent'>
): CollectedStatus {
  if (item.missing.length > 0) return 'broken';
  return item.linkedContent ? 'linked' : 'unlinked';
}

/** 一覧・ピッカーに出す題名。title → altTitle → externalId */
export function collectedTitleOf(item: Pick<CollectedItem, 'payload' | 'externalId'>): string {
  return item.payload.title ?? item.payload.altTitle ?? item.externalId;
}

/**
 * 完了済み作品ファイル（束）の index 番目の配信 URL。プレビュー表示・`<img src>` の両方で使う
 * （`buildCollectedThumbnailUrl` と同じく Cookie セッション専用。fetch 用に別途 body は返さない）。
 * `kind` を付けるとその種類の束を指す。付けなければサーバーが代表の束（images 優先）を選ぶ
 */
export function collectedFileUrl(
  collectedId: number,
  index: number,
  kind?: CollectedFileKind
): string {
  const query = kind ? `?kind=${kind}` : '';
  return `${API_BASE}/inbox/collected/${collectedId}/files/${index}${query}`;
}

/**
 * 採録から作品を作るときの追加ページの種類（行き先）。購入の情報がある採録は、サイトの
 * 種別によらず購入のページへ送る（サブスク種別のサイトで買った単品は作者から買う購入になる）。
 * 購入の情報が無ければサイトの種別。種別が分からなければ null
 */
export function collectedDestinationKind(
  item: Pick<CollectedItem, 'purchased' | 'platformId'>,
  platforms: readonly { id: string; type: PlatformType }[]
): PlatformType | null {
  return item.purchased ? 'purchase' : platformTypeOf(platforms, item.platformId);
}

/** ピッカー（未紐付けの採録）に出すか。行き先がそのページの種類と同じものだけ */
export function isCollectedPickableFor(
  pageKind: PlatformType,
  item: Pick<CollectedItem, 'purchased' | 'platformId'>,
  platforms: readonly { id: string; type: PlatformType }[]
): boolean {
  return collectedDestinationKind(item, platforms) === pageKind;
}

/**
 * 採録の platformId から種別を引く（追加 / 編集ページの分岐用）。
 * `/master-data` の platform id は文字列なので文字列で突き合わせる（各ページの platformName 解決と同じ）
 */
export function platformTypeOf(
  platforms: readonly { id: string; type: PlatformType }[],
  platformId: number
): PlatformType | null {
  const key = String(platformId);
  return platforms.find((p) => p.id === key)?.type ?? null;
}
