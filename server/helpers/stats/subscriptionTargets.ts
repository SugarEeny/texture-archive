/**
 * サブスクの「契約対象」（プラン / プラットフォーム）と、その対象由来の作品の紐付け。
 *
 * `aggregateSubscription.ts` から切り出してある。指標の組み立て（固定費・コスパ・放置検知）と
 * 「どの作品がどの対象のものか」は別の関心事で、後者は 4 指標のうち 2 つが共有する土台に
 * なっているため。
 *
 * ## プラットフォーム定額の分母は絞る
 * platform 契約に紐づく作品は **その platform かつ `ContentSubscription` を持つ作品だけ**に限る。
 * 同じ platform で*買った*作品まで入れると、定額サービスの元が取れているように見えてしまう。
 */
import type { StatDayOptions } from './dayBoundary';
import { toCalendarDay } from './subscriptionBilling';

/** 契約の対象。プラン（作家のプラン）とプラットフォーム定額の排他 */
export type ContractTargetKind = 'plan' | 'platform';

export interface SubscriptionMaster {
  id: number;
  name: string;
}

/** 対象への紐付けに必要な作品の最小フィールド */
export interface SubscriptionContentRow {
  id: number;
  /** バリアントなら親の id。閲覧時間は root 単位なので畳んでから引く */
  parentContentId: number | null;
  /** `Content.platformId` */
  platformId: number | null;
  /** `ContentSubscription.planId`。プラン紐付けが無ければ null */
  subscriptionPlanId: number | null;
  /**
   * `ContentSubscription` を持つか。**プラットフォーム定額の分母判定に使う**
   * （同じ platform で購入した作品を混ぜると定額の元が取れているように見える）
   */
  hasSubscription: boolean;
}

/** 名前まで解決した契約対象 */
export interface ResolvedTarget {
  kind: ContractTargetKind;
  id: number;
  name: string;
}

/** 対象の一意キー。プランとプラットフォームで id が衝突するので kind を含める */
export function targetKey(kind: ContractTargetKind, id: number): string {
  return `${kind}:${id}`;
}

/** 契約から対象を引くのに必要な部分だけ（排他の 2 列） */
export interface ContractTargetFields {
  planId: number | null;
  platformId: number | null;
}

/**
 * 契約 → 対象（プラン / プラットフォーム）の解決器。
 *
 * マスタに無い対象は **null** を返す。名前を出せない対象を一覧へ並べても操作できないため
 * （合計・固定費には算入したまま、名前を伴う出力からだけ落とす。`aggregateMoney` の
 * 「合計は全体値・一覧だけ絞る」と同じ方針）。
 */
export function buildTargetResolver(
  plans: SubscriptionMaster[],
  platforms: SubscriptionMaster[]
): (contract: ContractTargetFields) => ResolvedTarget | null {
  const planNames = new Map(plans.map((p) => [p.id, p.name]));
  const platformNames = new Map(platforms.map((p) => [p.id, p.name]));

  return (contract) => {
    if (contract.planId !== null) {
      const name = planNames.get(contract.planId);
      return name === undefined ? null : { kind: 'plan', id: contract.planId, name };
    }
    if (contract.platformId !== null) {
      const name = platformNames.get(contract.platformId);
      return name === undefined ? null : { kind: 'platform', id: contract.platformId, name };
    }
    // 排他は zod と DB 側で担保しているが、どちらも無い行が来たら集計から外す
    return null;
  };
}

/** 対象に属する作品。閲覧は root 単位・取得は content 単位で引くので両方持つ */
export interface TargetContents {
  rootIds: Set<number>;
  contentIds: Set<number>;
}

/**
 * 対象 → その対象由来の作品。コスパの分母と放置判定の両方がこれを使う。
 *
 * 閲覧時間は root 単位で持っているのでバリアントは本体へ畳む。畳まないと、サブスク情報が
 * バリアント側にだけ付いている作品で分母が 0 になり対象ごと消える。Set で重複排除するので、
 * 本体とバリアントが両方同じ対象に属していても二重には数えない。
 */
export function buildTargetContents(
  contents: SubscriptionContentRow[]
): Map<string, TargetContents> {
  const byId = new Map(contents.map((c) => [c.id, c]));
  const out = new Map<string, TargetContents>();

  const attach = (key: string, rootId: number, contentId: number): void => {
    const cur = out.get(key) ?? { rootIds: new Set<number>(), contentIds: new Set<number>() };
    cur.rootIds.add(rootId);
    cur.contentIds.add(contentId);
    out.set(key, cur);
  };

  for (const content of contents) {
    const rootId =
      content.parentContentId !== null && byId.has(content.parentContentId)
        ? content.parentContentId
        : content.id;
    if (content.subscriptionPlanId !== null) {
      attach(targetKey('plan', content.subscriptionPlanId), rootId, content.id);
    }
    if (content.platformId !== null && content.hasSubscription) {
      attach(targetKey('platform', content.platformId), rootId, content.id);
    }
  }
  return out;
}

/** 対象に属する作品の総閲覧時間（コスパの分母）。作品が無ければ 0 */
export function viewedMsOf(
  contents: TargetContents | undefined,
  viewedMsByRootId: Map<number, number>
): number {
  if (contents === undefined) return 0;
  let viewedMs = 0;
  for (const rootId of contents.rootIds) viewedMs += viewedMsByRootId.get(rootId) ?? 0;
  return viewedMs;
}

/** 対象に属する作品の最終活動日（`YYYY-MM-DD`）。1件も無ければ null */
export function lastDayOf(
  ids: Set<number> | undefined,
  source: Map<number, Date>,
  dayOptions: StatDayOptions
): string | null {
  if (ids === undefined) return null;
  let latest: string | null = null;
  for (const id of ids) {
    const at = source.get(id);
    if (at === undefined) continue;
    const day = toCalendarDay(at, dayOptions);
    if (latest === null || day > latest) latest = day;
  }
  return latest;
}
