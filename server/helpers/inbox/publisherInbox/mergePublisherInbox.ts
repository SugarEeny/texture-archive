import { planPublisherFill, type PublisherFillTarget } from './planPublisherFill';
import type {
  PublisherCandidateDto,
  PublisherFillBasis,
  PublisherInboxItem
} from './publisherInboxDtoTypes';

/**
 * 届いたパブリッシャーのプロフィールを表の行にする（`GET /inbox/publishers`）。DB に触れない純関数。
 * 読み出し（受け皿・対応表・候補）は呼び出し側（`loadPublisherInbox`）。
 */

/** 組み立てに使う受け皿の行。DB の行から必要な列だけ */
export interface MergePublisherProfileRow {
  id: number;
  platformId: number;
  platform: string;
  publisherExternalId: string;
  name: string;
  nameReading: string | null;
  iconPath: string | null;
  reflectedPublisherId: number | null;
  reflectedIconHash: string | null;
  reflectedNameReading: string | null;
  lastSeenAt: Date;
}

/** 対応先になる Publisher の値（入る項目の判定に使う列つき） */
export interface PublisherTargetRow extends PublisherFillTarget {
  name: string;
}

export interface PublisherCandidateMatch {
  target: PublisherTargetRow;
  via: PublisherCandidateDto['via'];
}

export interface MergePublisherInboxInput {
  profiles: readonly MergePublisherProfileRow[];
  /** 覚えた対応: `sitePublisherKey` → 対応先 */
  remembered: ReadonlyMap<string, PublisherTargetRow>;
  /** 届いた名前 → 名前で引けた候補 */
  candidates: ReadonlyMap<string, PublisherCandidateMatch>;
}

/** サイト上のパブリッシャーの鍵（platformId と サイト上の ID の組） */
export function sitePublisherKey(platformId: number, publisherExternalId: string): string {
  return `${platformId}\u0000${publisherExternalId}`;
}

/** 受け皿の画像の配信 URL。ファイル名（内容ハッシュ入り）を版にしてキャッシュを切り替える */
function iconUrlOf(id: number, iconPath: string | null): string | null {
  if (iconPath === null) return null;
  const basename = iconPath.slice(iconPath.lastIndexOf('/') + 1);
  return `/api/inbox/publisher-profiles/${id}/icon?v=${encodeURIComponent(basename)}`;
}

/** 受け皿の画像のファイル名（`<slot>-<sha256 先頭 12 桁>.<ext>`、`profileImageStore`）から中身のハッシュを読む */
const STORED_HASH_RE = /-([0-9a-f]{12})\.[^./]+$/;

/**
 * 前に埋めた画像の印が、今届いている画像のものか。画像を読まずにファイル名のハッシュで比べる。
 * ハッシュを読めないファイル名なら印があるものとして扱う（表示が控えめに倒れる向き）
 */
function isIconRemembered(iconPath: string | null, reflectedIconHash: string | null): boolean {
  if (reflectedIconHash === null) return false;
  const stored = iconPath === null ? null : STORED_HASH_RE.exec(iconPath)?.[1];
  return stored == null || reflectedIconHash.startsWith(stored);
}

function toItem(
  p: MergePublisherProfileRow,
  remembered: PublisherTargetRow | undefined,
  candidates: MergePublisherInboxInput['candidates']
): PublisherInboxItem {
  // 確定済みの行に候補を出すと、覚えた対応と別の Publisher が既定に見えるので引かない
  const match = remembered === undefined ? candidates.get(p.name) : undefined;
  const target = remembered ?? match?.target;
  const fillBasis: PublisherFillBasis = {
    hasIcon: p.iconPath !== null,
    nameReading: p.nameReading,
    reflectedPublisherId: p.reflectedPublisherId,
    iconRemembered: isIconRemembered(p.iconPath, p.reflectedIconHash),
    reflectedNameReading: p.reflectedNameReading
  };
  return {
    profileId: p.id,
    platformId: p.platformId,
    platform: p.platform,
    externalId: p.publisherExternalId,
    name: p.name,
    nameReading: p.nameReading,
    iconUrl: iconUrlOf(p.id, p.iconPath),
    lastSeenAt: p.lastSeenAt.toISOString(),
    remembered: remembered ? { id: remembered.id, name: remembered.name } : null,
    candidate: match ? { id: match.target.id, name: match.target.name, via: match.via } : null,
    fill: target ? planPublisherFill(fillBasis, target) : null,
    fillBasis
  };
}

/** 並び: 最後に届いた時刻の新しい順 → id の大きい順 */
export function mergePublisherInbox(input: MergePublisherInboxInput): PublisherInboxItem[] {
  const rows = [...input.profiles].sort(
    (a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime() || b.id - a.id
  );
  return rows.map((p) =>
    toItem(
      p,
      input.remembered.get(sitePublisherKey(p.platformId, p.publisherExternalId)),
      input.candidates
    )
  );
}

export interface CountPendingPublishersInput {
  profiles: readonly { platformId: number; publisherExternalId: string }[];
  /** 覚えた対応の鍵（`sitePublisherKey`） */
  rememberedKeys: ReadonlySet<string>;
}

/** 対応を覚えていないプロフィールの数（件数 API 用）。一覧と同じ鍵で数える */
export function countPendingPublishers(input: CountPendingPublishersInput): number {
  let n = 0;
  for (const p of input.profiles) {
    if (!input.rememberedKeys.has(sitePublisherKey(p.platformId, p.publisherExternalId))) n++;
  }
  return n;
}
