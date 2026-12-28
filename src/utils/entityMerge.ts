/**
 * クリエイター・出版社（サークル）・シリーズの統合ダイアログで使う文言と、
 * 統合相手の候補の絞り込み・並べ替え（純粋関数）。
 *
 * 文言は承認済みデザイン（統合モーダル 案B）の表記をそのまま使う。
 * 候補の絞り込みは既存の `entitySuggestions.ts`（作品作成時の候補選択）と役割が違うため
 * 独立に持つ — こちらは「名前・別名（出版社は読みも）に当てる」「自分自身を除く」が要る。
 */
import { toMatchKey, startsWithKey, includesKey } from './kanaMatch';
import type { EntityMergeKind } from '../services/api/entityMergeApi';
import { PLATFORM_TYPE_LABELS } from './platformTypeLabels';
import type { PlatformWithUsage } from '../services/api/platformTypes';
import type { CreatorWithUsage, PublisherWithUsage, SeriesWithUsage } from '../services/api/types';

/** 統合ダイアログで種別ごとに変わる文言（計画 D6） */
export interface MergeKindText {
  /** ダイアログ見出し */
  dialogTitle: string;
  /** 名前ラジオの見出し。シリーズだけ「タイトル」と呼ぶ */
  nameRadioHeading: string;
  /** 名前ラジオで「今の相手（to）ではない方」を選んだときの補足 */
  keepOtherSuffix: string;
  /** 下見の1行目（動く作品件数 + 何が変わるか）。動詞・対象が種別で変わる */
  contentsLine: (n: number) => string;
}

export const MERGE_KIND_TEXT: Record<EntityMergeKind, MergeKindText> = {
  creator: {
    dialogTitle: 'クリエイターを統合',
    nameRadioHeading: 'どちらの名前を正にするか',
    keepOtherSuffix: '（こちらを正式名にする）',
    contentsLine: (n) => `作品 ${n}件の付与を移します`
  },
  publisher: {
    dialogTitle: 'パブリッシャーを統合',
    nameRadioHeading: 'どちらの名前を正にするか',
    keepOtherSuffix: '（こちらを正式名にする）',
    contentsLine: (n) => `作品 ${n}件のパブリッシャーが変わります`
  },
  series: {
    dialogTitle: 'シリーズを統合',
    nameRadioHeading: 'どちらのタイトルを正にするか',
    keepOtherSuffix: '（こちらを正式タイトルにする）',
    contentsLine: (n) => `作品 ${n}件のシリーズが変わります`
  },
  platform: {
    dialogTitle: 'プラットフォームを統合',
    nameRadioHeading: 'どちらの名前を正にするか',
    keepOtherSuffix: '（こちらを正式名にする）',
    contentsLine: (n) => `作品 ${n}件のプラットフォームが変わります`
  }
};

/** 名前ラジオで「今のまま残す」側の補足。種別に依らず共通 */
export const MERGE_KEEP_CURRENT_SUFFIX = '（このまま残す）';

export const mergeFavoritesLine = (n: number): string => `お気に入り ${n}件`;
export const mergeLinksLine = (n: number): string => `リンク ${n}件`;
export const mergePlansLine = (n: number): string => `購読プラン ${n}件`;
export const mergeContractsLine = (n: number): string => `契約 ${n}件`;
export const mergeDomainsLine = (n: number): string => `ドメイン ${n}件`;
export const mergeInboxRowsLine = (n: number): string => `取り込みの受け皿 ${n}件`;
export const mergeInboxDroppedLine = (n: number): string => `重複して捨てる受け皿 ${n}件`;

/**
 * 消える側の名前が別名として残ることを示す1文。
 * 両者の名前が同じ（同名別人の統合）で別名が増えないときは呼ばない（`newAliases` が空になる）
 */
export function mergeAliasBecomesLine(aliasName: string, finalName: string): string {
  return `『${aliasName}』は『${finalName}』の別名になります`;
}

/** ダイアログ冒頭の説明文。種別に依らず共通 */
export function mergeIntroText(fromName: string): string {
  return `${fromName} を、選んだ相手へ統合します。取り消しはできません。`;
}

/**
 * 統合の名前ラジオを出すかどうかの判定に使う名前比較。trim + NFC 正規化して比較する
 * （サーバの `resolveMergeNaming`／`normalizeMergeName` と同じ規則。同名別人の統合では
 * 名前ラジオを出さない・別名も足さない）
 */
export function isSameMergeName(a: string, b: string): boolean {
  return a.trim().normalize('NFC') === b.trim().normalize('NFC');
}

/**
 * 統合の候補リストの2行目。区別用テキストと件数を全角スペース（U+3000）でつなぐ。
 * 区別用テキストは Creator のみ意味を持つ。無い・空文字なら「-」にする
 * （承認済みデザイン: 声優・イラストレーターの区別が無い候補も同じ形に揃える）
 */
// String.fromCharCode で組み立てる（ソースに全角スペースや \u エスケープを直書きすると
// no-irregular-whitespace に引っかかるため）
const FULL_WIDTH_SPACE = String.fromCharCode(0x3000);

export function mergeCandidateSubtitle(
  distinguishingText: string | null | undefined,
  usageCount: number
): string {
  const label = distinguishingText?.trim() ? distinguishingText.trim() : '-';
  return `${label}${FULL_WIDTH_SPACE}${usageCount}件`;
}

/** 統合相手の候補として絞り込む対象の最小形。呼び出し側（フック）が各種別のマスタ行から作る */
export interface MergeCandidateEntity {
  id: number;
  name: string;
  /** 並び替えに使う実績件数 */
  usageCount: number;
  aliases: string[];
  /** Creator のみ意味を持つ区別用テキスト。他の種別・未設定なら null/undefined */
  distinguishingText?: string | null;
  /** Creator/Publisher のアイコン。Series は概念を持たないため未指定のままでよい */
  iconPath?: string | null;
  /** Publisher のみ持つ読み。名前・別名と同じく当たり判定に使う */
  nameReading?: string | null;
  /** Platform のみ持つ仮登録の印。true のとき候補に「仮登録」を出す */
  provisional?: boolean;
}

export type MergeCandidateMatchKind = 'prefix' | 'partial';

export interface RankedMergeCandidate<T extends MergeCandidateEntity = MergeCandidateEntity> {
  entity: T;
  matchKind: MergeCandidateMatchKind;
}

/** name・別名すべてを見て最良のマッチ種別を返す。前方一致が1件でもあれば即決（部分一致より必ず上位のため） */
function bestMatchKind(keys: readonly string[], queryKey: string): MergeCandidateMatchKind | null {
  let found: MergeCandidateMatchKind | null = null;
  for (const key of keys) {
    if (startsWithKey(key, queryKey)) return 'prefix';
    if (found === null && includesKey(key, queryKey)) found = 'partial';
  }
  return found;
}

const MATCH_KIND_ORDER: Record<MergeCandidateMatchKind, number> = { prefix: 0, partial: 1 };

/** マッチ種別（前方一致が上）→ 実績件数の降順 → 名前順（ja） */
function compareMergeCandidate<T extends MergeCandidateEntity>(
  a: RankedMergeCandidate<T>,
  b: RankedMergeCandidate<T>
): number {
  const kindDiff = MATCH_KIND_ORDER[a.matchKind] - MATCH_KIND_ORDER[b.matchKind];
  if (kindDiff !== 0) return kindDiff;
  if (a.entity.usageCount !== b.entity.usageCount) {
    return b.entity.usageCount - a.entity.usageCount;
  }
  return a.entity.name.localeCompare(b.entity.name, 'ja');
}

/**
 * 統合相手の候補を絞り込んで並べる。
 * 名前・別名・読み（出版社のみ）に当て（ひらがな/カタカナは `kanaMatch` で畳んで比較）、自分自身（`selfId`）は除く。
 * 並びは前方一致 → 部分一致、同じ群の中は実績件数の多い順、同数なら名前順（ja）。
 */
export function rankMergeCandidates<T extends MergeCandidateEntity>(
  entities: readonly T[],
  query: string,
  selfId: number
): RankedMergeCandidate<T>[] {
  const queryKey = toMatchKey(query);
  const ranked: RankedMergeCandidate<T>[] = [];

  for (const entity of entities) {
    if (entity.id === selfId) continue;
    const keys = [toMatchKey(entity.name), ...entity.aliases.map(toMatchKey)];
    if (entity.nameReading) keys.push(toMatchKey(entity.nameReading));
    const matchKind = bestMatchKind(keys, queryKey);
    if (matchKind === null) continue;
    ranked.push({ entity, matchKind });
  }

  ranked.sort(compareMergeCandidate);
  return ranked;
}

/**
 * 一覧の With Usage 型を統合ダイアログの候補形（`MergeCandidateEntity`）へ正規化する。
 * 呼び出し側（3ページ）が「統合ボタンを押した行（from）」「候補全件（candidates）」の
 * どちらにも同じ関数を通す。Publisher/Series は `distinguishingText` の概念が無いため
 * 省略する（`MergeCandidateEntity` の該当フィールドは optional）
 */
export function toCreatorMergeCandidate(c: CreatorWithUsage): MergeCandidateEntity {
  return {
    id: c.id,
    name: c.name,
    usageCount: c.usageCount,
    aliases: c.aliases,
    distinguishingText: c.distinguishingText,
    iconPath: c.iconPath
  };
}

/** Publisher 版。`distinguishingText` を持たず、読み（`nameReading`）を持つ */
export function toPublisherMergeCandidate(p: PublisherWithUsage): MergeCandidateEntity {
  return {
    id: p.id,
    name: p.name,
    nameReading: p.nameReading,
    usageCount: p.usageCount,
    aliases: p.aliases,
    iconPath: p.iconPath
  };
}

/**
 * Series 版。**`title` を `name` に読み替える**（画面上は「タイトル」と呼ぶが、
 * 統合ダイアログの内部表現は3種共通で `name` に統一する。サーバ側の呼称と同じ規則）。
 * アイコンの概念が無いため `iconPath` は省略する
 */
export function toSeriesMergeCandidate(s: SeriesWithUsage): MergeCandidateEntity {
  return {
    id: s.id,
    name: s.title,
    usageCount: s.usageCount,
    aliases: s.aliases
  };
}

/** Platform 版。候補の2行目（区別用テキストの位置）に種別名を出す */
export function toPlatformMergeCandidate(p: PlatformWithUsage): MergeCandidateEntity {
  return {
    id: p.id,
    name: p.name,
    usageCount: p.usageCount,
    aliases: p.aliases,
    distinguishingText: PLATFORM_TYPE_LABELS[p.type],
    iconPath: p.iconPath,
    provisional: p.provisional
  };
}
