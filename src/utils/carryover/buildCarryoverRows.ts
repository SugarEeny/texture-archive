// 引き継ぎ候補と受け取り側フォームの現在値から、モーダルに並べる行を組み立てる。純関数。
//
// 方針: 「今のフォームが受け取れない項目は、そもそも見せない」。
// マスタに無い id や、ページの種別に無い欄は行ごと落とす。

import { isPlatformSelectableFor } from '../platformSelectable';
import { PURCHASE_OWNER_LABEL, type PurchaseOwnerKind } from '../purchaseOwner';
import type { CarryoverCandidate } from '../../services/api/carryoverApi';
import type {
  CarryoverContext,
  CarryoverCurrent,
  CarryoverFieldId,
  CarryoverRow
} from './carryoverTypes';

/** 現在値が空（未入力）なら初期チェック ON にする */
function makeRow(
  field: CarryoverFieldId,
  label: string,
  nextLabel: string,
  currentLabel: string,
  currentIsEmpty: boolean
): CarryoverRow {
  return { field, label, nextLabel, currentLabel, defaultChecked: currentIsEmpty };
}

function textRow(
  field: CarryoverFieldId,
  label: string,
  nextLabel: string,
  currentValue: string | undefined
): CarryoverRow {
  const filled = Boolean(currentValue?.trim());
  return makeRow(field, label, nextLabel, filled ? (currentValue ?? '') : '', !filled);
}

/** 役割名はマスタから引く。マスタに無い id は素のまま出す（勝手に別の役割へ丸めない） */
function creatorsLabel(
  creators: readonly { name: string; roleId: string }[],
  creatorTypes: CarryoverContext['creatorTypes']
): string {
  const nameById = new Map(creatorTypes.map((t) => [t.id, t.name]));
  return creators.map((c) => `${c.name}（${nameById.get(c.roleId) ?? c.roleId}）`).join(', ');
}

function namesLabel(items: readonly { name: string }[]): string {
  return items.map((i) => i.name).join(', ');
}

function nameOf(list: readonly { id: string; name: string }[], id: string): string | undefined {
  return list.find((m) => m.id === id)?.name;
}

/**
 * マスタ参照系（作品形式 / レーティング）の行。マスタに無い id は行ごと落とす。
 * 現在値がマスタに無い場合は表示だけ空にし、初期チェックは「空でない」として OFF のままにする。
 */
function masterRow(
  field: CarryoverFieldId,
  label: string,
  list: readonly { id: string; name: string }[],
  nextId: string,
  currentId: string
): CarryoverRow | null {
  const nextName = nameOf(list, nextId);
  if (nextName === undefined) return null;
  const currentIsEmpty = currentId.trim() === '';
  return makeRow(
    field,
    label,
    nextName,
    currentIsEmpty ? '' : (nameOf(list, currentId) ?? ''),
    currentIsEmpty
  );
}

/** 名前で持つ項目（クレジット / タグ / シリーズ / サークル / 作者） */
function entityRows(
  values: CarryoverCandidate['values'],
  ctx: CarryoverContext,
  current: CarryoverCurrent
): CarryoverRow[] {
  const rows: CarryoverRow[] = [];

  if (values.creators.length > 0) {
    const next = creatorsLabel(values.creators, ctx.creatorTypes);
    const isEmpty = current.creators.length === 0;
    rows.push(makeRow('creators', 'クレジット', next, namesLabel(current.creators), isEmpty));
  }

  if (values.tags.length > 0) {
    const isEmpty = current.tags.length === 0;
    rows.push(makeRow('tags', 'タグ', namesLabel(values.tags), namesLabel(current.tags), isEmpty));
  }

  if (values.seriesName?.trim()) {
    rows.push(textRow('seriesName', 'シリーズ', values.seriesName, current.seriesName));
  }

  // 買い切りは持ち主がサークルか作者（種類つきの行）。定期購読 / SNS は作者の欄だけ。
  // 無い欄の行は出さない
  if (ctx.target === 'purchase') {
    if (values.publisher) {
      rows.push(ownerRow('publisher', values.publisher.name, current));
    }
    if (values.author) rows.push(ownerRow('author', values.author.name, current));
  } else if (values.author) {
    rows.push(textRow('author', '作者', values.author.name, current.authorName));
  }

  return rows;
}

const OWNER_FIELD_KIND: Record<'publisher' | 'author', PurchaseOwnerKind> = {
  publisher: 'publisher',
  author: 'author'
};

/**
 * 買い切りページの持ち主の行。同じ種類の置き換えは他の行と同じ（現在値 → 新値）。
 * 今と逆の種類で今の値があるときは、選ぶと外れる側を note で名指し、既定 OFF にする。
 * 外れる側は取り消し線にしない（まだ何も外れていない。選んだときに初めて外れる）
 */
function ownerRow(
  field: 'publisher' | 'author',
  nextName: string,
  current: CarryoverCurrent
): CarryoverRow {
  const kind = OWNER_FIELD_KIND[field];
  const nowKind = current.ownerKind ?? 'publisher';
  const label = PURCHASE_OWNER_LABEL[kind];
  const nowValue = nowKind === 'publisher' ? current.publisherName : current.purchaseAuthorName;
  if (nowKind === kind) return textRow(field, label, nextName, nowValue);
  const now = nowValue?.trim() ?? '';
  if (now === '') return makeRow(field, label, nextName, '', true);
  return {
    ...makeRow(field, label, nextName, '', false),
    note: `選ぶと${PURCHASE_OWNER_LABEL[nowKind]} ${now} を外して${label}にします`
  };
}

/**
 * マスタ id で持つ項目（作品形式 / レーティング / プラットフォーム）。
 *
 * 作品形式は `ctx.allowedContentTypes`（＝そのページが今許している型）に限る。
 * `useContentTypeAutoSelect` の effect は compatibleContentTypes に含まれない contentTypeId を
 * 黙って空文字へ戻すため（`contentTypeId && !compatibleContentTypes.some(...)` →
 * `setContentTypeId('')`）、ここで濾さないと「反映したのに作品形式だけ消える」になる。
 */
function masterRows(
  values: CarryoverCandidate['values'],
  ctx: CarryoverContext,
  current: CarryoverCurrent
): CarryoverRow[] {
  const candidates = [
    masterRow(
      'contentTypeId',
      '作品形式',
      ctx.allowedContentTypes,
      values.contentTypeId,
      current.contentTypeId
    ),
    values.maturityRatingId
      ? masterRow(
          'maturityRatingId',
          'レーティング',
          ctx.maturityRatings,
          values.maturityRatingId,
          current.maturityRatingId
        )
      : null,
    // マスタは string id / 候補は number id なので String 化して突き合わせる。
    // 別種別のプラットフォームはページの選択肢に出ないので行ごと落とす
    values.platform && isPlatformSelectableFor(ctx.target, values.platform.type)
      ? masterRow(
          'platformId',
          'プラットフォーム',
          ctx.platforms,
          String(values.platform.id),
          String(current.platformId)
        )
      : null
  ];

  return candidates.filter((row): row is CarryoverRow => row !== null);
}

export function buildCarryoverRows(
  candidate: CarryoverCandidate,
  ctx: CarryoverContext,
  current: CarryoverCurrent
): CarryoverRow[] {
  return [
    ...entityRows(candidate.values, ctx, current),
    ...masterRows(candidate.values, ctx, current)
  ];
}

/** 候補カードに出す要約。例: 「クレジット・タグ・シリーズ ほか2件」 */
export function summarizeCarryoverRows(rows: readonly CarryoverRow[]): string {
  if (rows.length === 0) return '';
  const head = rows
    .slice(0, 3)
    .map((r) => r.label)
    .join('・');
  const rest = rows.length - 3;
  return rest > 0 ? `${head} ほか${rest}件` : head;
}
