import { titleInfo, volumesConflict } from '../inbox/ownedElsewhere/titleCompare';
import type { ImportUnit } from './groupImportUnits';
import type { ResolveKnownId } from './parseImportName';
import { createTitleSearchIndex, type TitleSearchHit } from './titleSearchIndex';

/** 似ている候補を出す数 */
export const MAX_IMPORT_CANDIDATES = 3;

/** 照合の相手。採録と作品が同じ外部 ID なら、呼び出し側が 1 つにまとめて渡す */
export interface ImportTarget {
  contentId: number | null;
  collectedId: number | null;
  /** 走査の設定のプラットフォームでの外部 ID。ほかのプラットフォームのものは null にして渡す */
  externalId: string | null;
  title: string;
  /** open = ファイルを付けられる / hasFiles = 既にファイルのある作品 / trashed = ゴミ箱の作品 */
  state: 'open' | 'hasFiles' | 'trashed';
}

/**
 * 照合の区分。**最初から取り込みの対象なのは、`reviewReason` の無い `id` だけ**。
 * - id: 外部 ID が一致 / title: 題名と巻数が一致し相手が 1 件 / similar: 人が候補から選ぶ
 * - waiting: ID は読めたが採録も作品も無い / none: 手がかりなし
 * - registered: 既にファイルのある作品 / blocked: 取り込めない
 */
export type ImportMatchKind =
  'id' | 'title' | 'similar' | 'waiting' | 'none' | 'registered' | 'blocked';

export interface ImportMatch {
  kind: ImportMatchKind;
  target: ImportTarget | null;
  candidates: ImportTarget[];
  /** 人の確認が要る理由、または取り込めない理由 */
  reviewReason: string | null;
}

/** 照合に使うのはこの 3 つだけ（保存した件の照合だけをやり直せるように、ファイルの一覧は要らない） */
export type MatchableUnit = Pick<ImportUnit, 'parsed' | 'blocked' | 'hasNestedFiles'>;

export interface ImportMatcher {
  resolveKnownId: ResolveKnownId;
  match(unit: MatchableUnit): ImportMatch;
}

const TRASHED_REASON = 'ゴミ箱に同じ ID の作品があります。元に戻すか、完全に削除してください';
const AMBIGUOUS_ID_REASON = 'ID らしい番号が 2 つ以上あり、どれか決められません';
const UNTITLED_REASON = '採録に題名がありません（採録し直すと直ることがあります）';
const NESTED_REASON = '下のフォルダにもファイルがあります';
const REGISTERED_TITLE_REASON = '同じ題名の、ファイルのある作品があります';

/** 照合を始める前から分かっている、確認が要る理由 */
function unitReviewReason(unit: MatchableUnit): string | null {
  if (unit.parsed.ambiguousId) return AMBIGUOUS_ID_REASON;
  return unit.hasNestedFiles ? NESTED_REASON : null;
}

/** 題名での照合。ID では決まらなかった（読めなかった）ものだけに使う */
function createTitleMatcher(targets: readonly ImportTarget[]) {
  const rows = targets
    .filter((target) => target.state !== 'trashed')
    .map((target) => ({ target, info: titleInfo(target.title) }));
  const index = createTitleSearchIndex(rows.map((row) => row.info.stem));

  return (unit: MatchableUnit): ImportMatch => {
    const reviewReason = unitReviewReason(unit);
    const exact = new Set<ImportTarget>();
    // 名前の候補（番号を外したもの・元のもの）のうち、いちばん近い値を採る
    const best = new Map<number, TitleSearchHit>();
    for (const name of unit.parsed.titleCandidates) {
      const query = titleInfo(name);
      for (const hit of index.search(query.stem)) {
        const { target, info } = rows[hit.row];
        if (volumesConflict(query.volume, info.volume)) continue;
        if (query.stem === info.stem && query.volume === info.volume) exact.add(target);
        const previous = best.get(hit.row);
        if (!previous || previous.score < hit.score) best.set(hit.row, hit);
      }
    }

    const openExact = [...exact].filter((target) => target.state === 'open');
    const registered = [...exact].find((target) => target.state === 'hasFiles');
    if (openExact.length === 0 && registered) {
      return { kind: 'registered', target: registered, candidates: [], reviewReason };
    }
    if (openExact.length === 1 && !registered) {
      return { kind: 'title', target: openExact[0], candidates: [], reviewReason };
    }

    const candidates = [...best.values()]
      .sort((a, b) => b.score - a.score || a.row - b.row)
      .map((hit) => rows[hit.row].target)
      .filter((target) => target.state === 'open')
      .slice(0, MAX_IMPORT_CANDIDATES);
    return {
      kind: candidates.length > 0 ? 'similar' : 'none',
      target: null,
      candidates,
      reviewReason: reviewReason ?? (registered ? REGISTERED_TITLE_REASON : null)
    };
  };
}

/** ID が読めたときの照合。**ID が違えば別の作品**なので、題名では探さない */
function matchById(unit: MatchableUnit, target: ImportTarget | undefined): ImportMatch {
  const reviewReason = unitReviewReason(unit);
  if (!target) return { kind: 'waiting', target: null, candidates: [], reviewReason };
  if (target.state === 'trashed') {
    return { kind: 'blocked', target, candidates: [], reviewReason: TRASHED_REASON };
  }
  const kind = target.state === 'hasFiles' ? 'registered' : 'id';
  return {
    kind,
    target,
    candidates: [],
    reviewReason: reviewReason ?? (target.title === '' ? UNTITLED_REASON : null)
  };
}

/** 採録か作品にある ID を引く。同じ文字で大文字小文字だけが違う ID は、同じ作品とみなす */
function indexByExternalId(targets: readonly ImportTarget[]): Map<string, ImportTarget> {
  const byId = new Map<string, ImportTarget>();
  for (const target of targets) {
    if (target.externalId !== null) byId.set(target.externalId.toLowerCase(), target);
  }
  return byId;
}

function resolverOf(byId: ReadonlyMap<string, ImportTarget>): ResolveKnownId {
  return (token) => byId.get(token.toLowerCase())?.externalId ?? null;
}

/** ID を引くだけのもの。題名の索引を作らないので軽い */
export function createKnownIdResolver(targets: readonly ImportTarget[]): ResolveKnownId {
  return resolverOf(indexByExternalId(targets));
}

/**
 * 走査した 1 件ずつを、採録・作品と突き合わせる。何も書かない。
 *
 * @param options.canMatchById プラットフォームを選んでいなければ false。番号が読めても題名で照合し、
 *   見つからなければ採録待ちにする（ID が読めたことは伝える）
 */
export function createImportMatcher(
  targets: readonly ImportTarget[],
  { canMatchById = true }: { canMatchById?: boolean } = {}
): ImportMatcher {
  const byId = indexByExternalId(targets);
  const matchByTitle = createTitleMatcher(targets);

  return {
    resolveKnownId: resolverOf(byId),
    match(unit) {
      if (unit.blocked !== null) {
        return { kind: 'blocked', target: null, candidates: [], reviewReason: unit.blocked };
      }
      const { externalId } = unit.parsed;
      if (externalId === null) return matchByTitle(unit);
      if (!canMatchById) {
        const byTitle = matchByTitle(unit);
        if (byTitle.kind !== 'none') return byTitle;
      }
      return matchById(unit, byId.get(externalId.toLowerCase()));
    }
  };
}
