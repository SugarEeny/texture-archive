// 「そのまま入る」カードを 1 枚ずつ組む部品。buildReadyCards が並べる。
// ここは項目ごとの整形と判定だけで、並び順や出す・出さないの全体は本体が決める。

import {
  listCollectedRefs,
  type CollectedRef,
  type CollectedRefKind
} from '../../../server/helpers/contentArticle/collectedRefs';
import type { MetadataSelection } from './applyMetadataImport';
import type { ExtractedMetadata } from './types';
import { mergedPrimaryEntity } from './mergedPrimaryEntity';
import { UNASSIGNED_ROLE } from './resolveCreatorRoles';
import { PURCHASE_OWNER_LABEL, ownerSwitchNote, type PurchaseOwnerKind } from '../purchaseOwner';
import { formatPurchaseDay } from '../releaseDateTime';
import { formatAmountWithCode } from '../formatPrice';
import type { ReadyCard, ReadyCardSelectionKey, ReadyInput, TermRowInput } from './readyCardTypes';

function withReplace(current: string | undefined, next: string): string {
  const trimmed = current?.trim();
  return trimmed && trimmed !== next ? `${trimmed} → ${next}` : next;
}

export function formatAmount({ price, currency }: { price: number; currency: string }): string {
  return formatAmountWithCode(price, currency);
}

/** 購入日の表示（例 '2021/09/26'）。ローカル時刻で出す（欄の購入日と同じ解釈） */
export function formatPurchasedAt(purchasedAt: string): string {
  // 日付だけ（時刻不明）は暦の日付、日時は端末の TZ の日付
  return formatPurchaseDay(purchasedAt);
}

interface ScalarCardArgs {
  key: string;
  label: string;
  text: string | undefined;
  current?: string;
  checked: boolean;
  selectionKey: ReadyCardSelectionKey;
}

export function scalarCard(args: ScalarCardArgs): ReadyCard | null {
  if (!args.text) return null;
  return {
    key: args.key,
    label: args.label,
    value: args.current !== undefined ? withReplace(args.current, args.text) : args.text,
    checked: args.checked,
    selectionKey: args.selectionKey
  };
}

export function primaryEntityCard(input: ReadyInput): ReadyCard | null {
  const { metadata, selection, showPublisher, primaryCreatorLabel, current } = input;
  if (!metadata || !selection) return null;
  const merged = mergedPrimaryEntity(metadata, showPublisher);
  const resolved =
    merged ??
    (!showPublisher && metadata.primaryCreator
      ? { value: metadata.primaryCreator, field: 'primaryCreator' as const }
      : null);
  if (!resolved) return null;
  const checked = selection[resolved.field];
  const base = { key: 'publisher', checked, selectionKey: resolved.field };
  const nowKind = current.primaryOwnerKind;
  if (!showPublisher || nowKind === undefined) {
    return {
      ...base,
      label: primaryCreatorLabel,
      value: withReplace(current.primaryCreatorName, resolved.value)
    };
  }

  // 購入ページの持ち主の行。入る先の種類は applyMetadataImport と同じ規則:
  // publisher はサークル、採録の代表者だけは作者、ファイル由来の代表者はサークル
  const nextKind: PurchaseOwnerKind =
    resolved.field === 'primaryCreator' && metadata.source === 'collected' ? 'author' : 'publisher';
  const label = PURCHASE_OWNER_LABEL[nextKind];
  const now = current.primaryCreatorName?.trim() ?? '';
  if (now === '') return { ...base, label, value: resolved.value };
  if (nowKind !== nextKind) {
    // 側が入れ替わる。外す側（いまの値）は保存されなくなるので、取り消し線と注記で見せる
    return {
      ...base,
      label,
      value: resolved.value,
      previous: `${PURCHASE_OWNER_LABEL[nowKind]} ${now}`,
      note: ownerSwitchNote(nowKind, nextKind),
      noteTone: 'warning'
    };
  }
  if (now === resolved.value) return { ...base, label, value: resolved.value };
  if (!checked) {
    // 初期状態では今の値があると外れている。黙って残るのではなく、入れるとどうなるかを先に言う
    return {
      ...base,
      label,
      value: resolved.value,
      note: `取り込むと${label}を入れ替えます（いまは${label} ${now}）`,
      noteTone: 'warning'
    };
  }
  return { ...base, label, value: `${now} → ${resolved.value}` };
}

export function termCard(
  row: TermRowInput | null,
  key: 'workFormat' | 'ageRating',
  label: string,
  selectionKey: 'contentType' | 'maturityRating'
): ReadyCard | null {
  if (!row || row.value === '') return null;
  const resolvedName = row.choices.find((c) => c.id === row.value)?.name ?? row.value;
  return {
    key,
    label,
    value: `${row.sourceTerm} → ${resolvedName}`,
    checked: row.checked,
    selectionKey
  };
}

export function tagsCard(selection: MetadataSelection | null): ReadyCard | null {
  if (!selection || selection.tags.length === 0) return null;
  const names = selection.tags.map((t) => t.name).join(' · ');
  return {
    key: 'tags',
    label: 'タグ',
    value: `${names}（${selection.tags.length}件）`,
    checked: true,
    selectionKey: 'tags'
  };
}

export function creatorsCard(input: ReadyInput): ReadyCard | null {
  const { metadata, selection, creatorRoles, creatorTypes } = input;
  if (!metadata || !selection) return null;
  const roleName = (id: string) => creatorTypes.find((ct) => ct.id === id)?.name ?? id;
  const resolved = metadata.creators
    .map((creator, index) => ({
      creator,
      role: creatorRoles[index],
      checked: selection.creators[index] ?? false
    }))
    .filter(
      (r): r is { creator: (typeof metadata.creators)[number]; role: string; checked: boolean } =>
        r.role !== undefined && r.role !== UNASSIGNED_ROLE
    );
  if (resolved.length === 0) return null;
  return {
    key: 'creators',
    label: 'クレジット',
    value: resolved.map((r) => `${r.creator.name}〈${roleName(r.role)}〉`).join(' · '),
    checked: resolved.every((r) => r.checked),
    selectionKey: 'creators'
  };
}

/** 記事本文のカードで参照の件数を数える種類と、その呼び名（並びもこの順） */
const ARTICLE_REF_KIND_LABELS: [CollectedRefKind, string][] = [
  ['images', '画像'],
  ['video', '動画'],
  ['audio', '音声'],
  ['other', 'その他']
];

/** 「画像 8 件・音声 2 件」。参照が無ければ null */
function articleRefSummary(
  allRefs: readonly CollectedRef[],
  limits?: Partial<Record<CollectedRefKind, number>>
): string | null {
  // limits があれば、束の範囲内（1 ≦ 位置 ≦ 枚数）の参照だけを数える。束の無い種類は 0 件
  const refs = allRefs.filter(
    (ref) => limits === undefined || ref.position <= (limits[ref.kind] ?? 0)
  );
  const parts = ARTICLE_REF_KIND_LABELS.flatMap(([kind, label]) => {
    const count = refs.filter((ref) => ref.kind === kind).length;
    return count > 0 ? [`${label} ${count.toLocaleString('ja-JP')} 件`] : [];
  });
  return parts.length > 0 ? parts.join('・') : null;
}

/** 記事本文のカード。「12,345 文字」、本文が採録の作品ファイルを指すなら「 · 画像 8 件・音声 2 件を参照」を足す */
export function articleBodyCard(
  metadata: ExtractedMetadata,
  selection: MetadataSelection,
  articleRefLimits?: Partial<Record<CollectedRefKind, number>>,
  articleRefs?: readonly CollectedRef[]
): ReadyCard | null {
  const body = metadata.articleBody;
  if (!body) return null;
  const chars = `${body.length.toLocaleString('ja-JP')} 文字`;
  const refs = articleRefSummary(articleRefs ?? listCollectedRefs(body), articleRefLimits);
  return {
    key: 'articleBody',
    label: '記事本文',
    value: refs ? `${chars} · ${refs}を参照` : chars,
    checked: selection.articleBody,
    selectionKey: 'articleBody'
  };
}
