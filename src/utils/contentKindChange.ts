/**
 * 作品の種類の付け替え（購入 / サブスク / SNS）の表示と送信内容を決める純粋関数。
 * サーバー（server/helpers/contents/kindChange/）の規則と同じ向きで、画面が先に案内するための写し。
 * 「外れるもの」の述語（expiresAt か plan がある価格記録）はサーバーの updateMany と合わせる。
 */
import type {
  ContentKind,
  KindChangeBody,
  KindChangeRef
} from '../../server/routes/contents/kindChangeTypes';
import type { ContentDetail } from '../types/ui';
import { isPlatformSelectableFor } from './platformSelectable';
import {
  purchaseOwnerError,
  purchaseOwnerPayload,
  type OwnerEntityValue,
  type PurchaseOwnerInitial,
  type PurchaseOwnerValue
} from './purchaseOwner';

export const KIND_LABEL: Record<ContentKind, string> = {
  purchase: '購入',
  subscription: 'サブスク',
  social_media: 'SNS'
};

export const KIND_ORDER: readonly ContentKind[] = ['purchase', 'subscription', 'social_media'];

/** サイトの候補（マスタのプラットフォーム） */
export interface KindSitePlatform {
  id: number;
  name: string;
  type: ContentKind;
}

/**
 * サイトの状態。優先順は keep > unset > noSites > reselect。
 * keep = そのまま使える / unset = 未設定（任意） / reselect = 選び直し必須 /
 * noSites = 選び直しが要るが移る先の種別のサイトがマスタに無い
 */
export type SiteStatus = 'keep' | 'unset' | 'reselect' | 'noSites';

export interface KindChangeFormValue {
  /** 変える先。開いたときは未選択（null） */
  to: ContentKind | null;
  /** 購入の持ち主 */
  owner: PurchaseOwnerValue;
  /** サブスク / SNS の作者 */
  author: OwnerEntityValue;
  /** undefined = 今のサイトのまま / null = 未設定にする */
  platformId: number | null | undefined;
  planId: number | null;
}

function currentKindOf(detail: ContentDetail): ContentKind | null {
  return detail.platformType === 'other' ? null : detail.platformType;
}

/** 今の持ち主・作者（購入ならサークルか作者、それ以外は作者） */
function currentOwnerParts(detail: ContentDetail): { label: string; name: string } | null {
  const kind = currentKindOf(detail);
  if (kind === 'purchase') {
    if (detail.publisherName) return { label: 'パブリッシャー', name: detail.publisherName };
    if (detail.purchaseAuthorName) return { label: '作者', name: detail.purchaseAuthorName };
    return null;
  }
  const name = kind === 'subscription' ? detail.authorName : detail.socialMediaAuthorName;
  return name ? { label: '作者', name } : null;
}

/** 「今の種類」の行。text は「サイト名 · 作者 名前」（空の部分は省く） */
export function summarizeCurrentKind(detail: ContentDetail): {
  kind: ContentKind | null;
  label: string;
  text: string;
} {
  const kind = currentKindOf(detail);
  const owner = currentOwnerParts(detail);
  const parts = [detail.platformName, owner ? `${owner.label} ${owner.name}` : ''];
  return {
    kind,
    label: kind ? KIND_LABEL[kind] : 'その他',
    text: parts.filter(Boolean).join(' · ')
  };
}

/** 変えると外れるもの。サブスクへ移るときは何も外れない */
export function detachedItems(
  detail: ContentDetail,
  to: ContentKind
): { planName: string | null; priceRecordCount: number } {
  if (to === 'subscription') return { planName: null, priceRecordCount: 0 };
  const isSub = currentKindOf(detail) === 'subscription';
  return {
    planName: isSub && detail.subscriptionPlanName ? detail.subscriptionPlanName : null,
    priceRecordCount: detail.priceRecords.filter(
      (r) => r.expiresAt !== null || r.subscriptionPlanName !== null
    ).length
  };
}

export function siteState(
  detail: ContentDetail,
  to: ContentKind,
  platforms: readonly KindSitePlatform[]
): { status: SiteStatus; currentName: string } {
  const currentName = detail.platformName;
  if (!currentName) return { status: 'unset', currentName };
  const current = platforms.find((p) => p.name === currentName);
  if (current && isPlatformSelectableFor(to, current.type)) return { status: 'keep', currentName };
  const hasCandidates = platforms.some((p) => isPlatformSelectableFor(to, p.type));
  return { status: hasCandidates ? 'reselect' : 'noSites', currentName };
}

/** 移る先の種別のサイトがマスタに 1 つも無いときの注記（購入は全種別が選べるので出さない） */
export function siteNoSitesNote(
  to: ContentKind,
  platforms: readonly KindSitePlatform[]
): string | null {
  if (to === 'purchase') return null;
  return platforms.some((p) => isPlatformSelectableFor(to, p.type))
    ? null
    : `${KIND_LABEL[to]}のサイトがありません`;
}

/** 持ち主の初期値。作者がいれば引き継ぎ（購入のサークルは引き継がない） */
export function kindOwnerInitial(detail: ContentDetail, to: ContentKind): PurchaseOwnerInitial {
  const kind = currentKindOf(detail);
  let name = '';
  let id: number | null = null;
  if (kind === 'purchase') {
    name = detail.purchaseAuthorName ?? '';
    id = detail.purchaseAuthorId ?? null;
  } else if (kind === 'subscription') {
    name = detail.authorName;
    id = detail.authorId;
  } else if (kind === 'social_media') {
    name = detail.socialMediaAuthorName ?? '';
    id = detail.socialMediaAuthorId;
  }
  if (!name) id = null;
  if (name) return { kind: 'author', name, id };
  return { kind: to === 'purchase' ? 'publisher' : 'author', name: '', id: null };
}

/** 作者を引き継いだときの注記。引き継ぐ作者がいなければ null */
export function ownerCarryNote(detail: ContentDetail, to: ContentKind): string | null {
  const kind = currentKindOf(detail);
  if (!kind || kind === to) return null;
  const initial = kindOwnerInitial(detail, to);
  return initial.name ? `${KIND_LABEL[kind]}の作者を引き継ぎました。変えることもできます。` : null;
}

/** 購入から出るとき、サークルが持ち主から外れる注記 */
export function publisherDetachNote(detail: ContentDetail, to: ContentKind): string | null {
  if (currentKindOf(detail) !== 'purchase' || to === 'purchase') return null;
  return detail.publisherName
    ? `パブリッシャー「${detail.publisherName}」は持ち主から外れます。`
    : null;
}

export const KIND_AUTHOR_REQUIRED_MESSAGE = '作者を入れてください';
export const KIND_SITE_REQUIRED_MESSAGE = 'サイトを選んでください';

function siteError(status: SiteStatus, to: ContentKind, platformId: number | null | undefined) {
  if (typeof platformId === 'number') return null;
  if (platformId === undefined)
    return status === 'reselect' || status === 'noSites' ? KIND_SITE_REQUIRED_MESSAGE : null;
  // null = 未設定にする。購入へ移るか、元から未設定のときだけ
  return to === 'purchase' || status === 'unset' ? null : KIND_SITE_REQUIRED_MESSAGE;
}

/** 送る前の検証。問題がなければ null（サーバーの文言と合わせる） */
export function kindChangeError(form: KindChangeFormValue, status: SiteStatus): string | null {
  const { to } = form;
  if (!to) return '変える先を選んでください';
  if (to === 'purchase') {
    const ownerErr = purchaseOwnerError(form.owner);
    if (ownerErr) return ownerErr;
  } else if (!form.author.name.trim()) {
    return KIND_AUTHOR_REQUIRED_MESSAGE;
  }
  return siteError(status, to, form.platformId);
}

/** POST /contents/:id/kind のボディ。変える先が未選択なら null */
export function buildKindChangeBody(form: KindChangeFormValue): KindChangeBody | null {
  const { to } = form;
  if (!to) return null;
  const site = form.platformId === undefined ? {} : { platformId: form.platformId };
  if (to === 'purchase') return { to, ...site, owner: purchaseOwnerPayload(form.owner) };
  const author: KindChangeRef = { id: form.author.id, name: form.author.name.trim() };
  if (to === 'subscription') return { to, ...site, author, planId: form.planId };
  return { to, ...site, author };
}
