import { includesKey, startsWithKey, toMatchKey } from './kanaMatch';
import type { EntitySuggestionItem } from '../services/api/types';

export type SuggestionMatchKind = 'prefix' | 'partial';

export interface RankedSuggestion {
  person: EntitySuggestionItem;
  /** バッジに出す件数。contentTypeId 指定時はその形式の件数、未指定なら総件数 */
  count: number;
  matchKind: SuggestionMatchKind;
  /**
   * 名前より精度の高い別名一致で候補に入った場合の、その別名（UI が「（旧: ○○）」と
   * 補足するため。`TagSuggestion.matchedAlias` と同じ役割）。名前が同等以上の精度で
   * 一致しているときは付けない（下記 `resolveMatch` 参照）。
   */
  matchedAlias?: string;
}

/**
 * バッジに出す件数を決める。
 * `contentTypeId` が '' （作品形式が未選択）なら総件数、指定時はその形式の件数。
 * `countsByContentType` は0件の形式をキーごと持たないので、欠けていれば0。
 */
export function suggestionCount(person: EntitySuggestionItem, contentTypeId: string): number {
  if (contentTypeId === '') return person.totalCount;
  return person.countsByContentType[contentTypeId] ?? 0;
}

export interface RankSuggestionsOptions {
  query: string;
  /** 選択中の作品形式。'' なら総件数で並べる */
  contentTypeId: string;
  excludeIds?: ReadonlySet<number>;
  limit?: number;
}

/**
 * 候補を並べ替える。マッチ対象は `name` / `nameReading` と `aliases`（`distinguishingText` は表示専用）。
 * 実績0の人も絞り落とさず、count が0なので各群の末尾へ自然に落ちる。
 */
export function rankEntitySuggestions(
  people: readonly EntitySuggestionItem[],
  options: RankSuggestionsOptions
): RankedSuggestion[] {
  const queryKey = toMatchKey(options.query);
  const ranked: RankedSuggestion[] = [];

  for (const person of people) {
    if (options.excludeIds?.has(person.id)) continue;

    // 候補ごとに1回だけ正規化する（比較のたびに toMatchKey を呼ばない）
    const nameKey = toMatchKey(person.name);
    // 読み（パブリッシャーのみ）は名前と同格。名前・読みの良い方を「名前の一致」とする
    const nameKind = bestKind(
      resolveMatchKind(nameKey, queryKey),
      person.nameReading ? resolveMatchKind(toMatchKey(person.nameReading), queryKey) : null
    );
    const aliasMatch = resolveBestAliasMatch(person.aliases, queryKey);
    const match = pickBestMatch(nameKind, aliasMatch);
    if (match === null) continue;

    ranked.push({
      person,
      count: suggestionCount(person, options.contentTypeId),
      matchKind: match.kind,
      matchedAlias: match.matchedAlias
    });
  }

  ranked.sort(compareSuggestion);
  // 切るのは並べ替えた後。先に切ると上位が落ちる
  return options.limit === undefined ? ranked : ranked.slice(0, options.limit);
}

/** 2つの一致種別の良い方（前方一致 > 部分一致）。両方 null なら null */
function bestKind(
  a: SuggestionMatchKind | null,
  b: SuggestionMatchKind | null
): SuggestionMatchKind | null {
  if (a === null) return b;
  if (b === null) return a;
  return MATCH_KIND_ORDER[a] <= MATCH_KIND_ORDER[b] ? a : b;
}

/** マッチしなければ null。クエリが空なら全員が前方一致（'' は任意の文字列の接頭辞）扱いになる */
function resolveMatchKind(nameKey: string, queryKey: string): SuggestionMatchKind | null {
  if (startsWithKey(nameKey, queryKey)) return 'prefix';
  if (includesKey(nameKey, queryKey)) return 'partial';
  return null;
}

/**
 * 別名の中から**最も精度の高い一致**（前方一致 > 部分一致）を1件選ぶ。
 * 同じ精度の別名が複数あれば先に見つかった方（`aliases` の並び順。サーバーは name 昇順で返す）。
 */
function resolveBestAliasMatch(
  aliases: readonly string[],
  queryKey: string
): { kind: SuggestionMatchKind; alias: string } | null {
  let best: { kind: SuggestionMatchKind; alias: string } | null = null;
  for (const alias of aliases) {
    const kind = resolveMatchKind(toMatchKey(alias), queryKey);
    if (kind === null) continue;
    if (kind === 'prefix') return { kind, alias }; // 前方一致より良い結果は無いので打ち切る
    if (best === null) best = { kind, alias };
  }
  return best;
}

/**
 * 名前一致と別名一致のどちらを候補の代表として採用するかを決める。
 *
 * **本名 → 別名**（entityResolver / buildSearchFilter と同じ優先順）に合わせ、精度
 * （前方一致 > 部分一致）が同点なら常に名前を優先する。別名を採用するのは、別名の方が
 * **厳密に**精度で勝るとき（例: 名前は部分一致だが別名は前方一致）だけ。この場合に限り
 * `matchedAlias` を立てる — 名前自体が同等以上に当たっているときまで「（旧: ○○）」と
 * 出すと、現在の名前で見つかったのに旧称を名乗る誤解を招くため。
 */
function pickBestMatch(
  nameKind: SuggestionMatchKind | null,
  aliasMatch: { kind: SuggestionMatchKind; alias: string } | null
): { kind: SuggestionMatchKind; matchedAlias?: string } | null {
  if (nameKind === null && aliasMatch === null) return null;
  if (aliasMatch === null) return { kind: nameKind as SuggestionMatchKind };
  if (nameKind === null) return { kind: aliasMatch.kind, matchedAlias: aliasMatch.alias };
  if (MATCH_KIND_ORDER[aliasMatch.kind] < MATCH_KIND_ORDER[nameKind]) {
    return { kind: aliasMatch.kind, matchedAlias: aliasMatch.alias };
  }
  return { kind: nameKind };
}

const MATCH_KIND_ORDER: Record<SuggestionMatchKind, number> = { prefix: 0, partial: 1 };

/** マッチ種別（前方一致が上）→ 件数降順 → 名前順（ja） */
function compareSuggestion(a: RankedSuggestion, b: RankedSuggestion): number {
  const kindDiff = MATCH_KIND_ORDER[a.matchKind] - MATCH_KIND_ORDER[b.matchKind];
  if (kindDiff !== 0) return kindDiff;
  if (a.count !== b.count) return b.count - a.count;
  return a.person.name.localeCompare(b.person.name, 'ja');
}

/**
 * 直前の項目との間に「実績あり／なし」の区切り線を引くか。
 * 並び順が件数降順なので境目は1箇所しか現れず、位置を別途保持せずに描画できる。
 */
export function isUsageBoundary(
  prev: RankedSuggestion | undefined,
  curr: RankedSuggestion
): boolean {
  return prev !== undefined && prev.count > 0 && curr.count === 0;
}

/**
 * 実績あり／なしの区切り見出しの文言。作品形式が選ばれていれば「〇〇での実績なし」、
 * 未選択（'' や未知の id）なら「実績なし」。件数バッジと同じ母数を見出しでも名乗るための組み立て。
 */
export function usageBoundaryLabel(
  contentTypeId: string,
  contentTypes: readonly { id: string; name: string }[]
): string {
  const name = contentTypes.find((ct) => ct.id === contentTypeId)?.name;
  return name === undefined ? '実績なし' : `${name}での実績なし`;
}
