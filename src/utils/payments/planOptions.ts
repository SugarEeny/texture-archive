// 案のカードのプランのセレクトの選択肢と既定を作る純関数（§16、画面の判断は計画 D5'）。
// プランは料金を持たない（額は契約にしか無い）ので、「同じ額の契約あり」はプランの契約額
// （`PlanCandidateDto.contractAmounts`）がカードの額・通貨と一致するかで、カードごとに判定する。

import type {
  CollectedPlanDto,
  PlanCandidateDto
} from '../../../server/helpers/inbox/payments/paymentDtoTypes';
import { planChoiceKey, type PlanChoice } from './proposalView';

export const SAME_AMOUNT_TAG = '同じ額の契約あり';
export const SAME_FEE_TAG = '月額が同じ';

export interface PlanOption {
  choice: PlanChoice;
  /** React の key 用（`master:12`） */
  key: string;
  /** 区画。master = マスタのプラン / site = サイトのプラン（未登録） */
  section: 'master' | 'site';
  name: string;
  /** 月額。未設定は null（行に出さない） */
  fee: { amount: number; currency: string } | null;
  /** 月額で一致なら「月額が同じ」（契約でも一致していても同じ）、契約だけなら「同じ額の契約あり」 */
  tag: string | null;
  /** 廃止済み。末尾へ置き、文字を淡くする */
  muted: boolean;
}

export interface PlanOptions {
  /** マスタの区画 → サイトの区画の順 */
  options: PlanOption[];
  /** 既定のプラン。一致する候補がちょうど 1 つならそれ。複数なら支援中がちょうど 1 つのときだけそれ。他は null */
  defaultChoice: PlanChoice | null;
  /** 選択肢から消えたサイトの行 id → 対応するマスタの planId（結ばれた行・名前で重なった行）。下書きの選択の引き継ぎに使う */
  aliases: ReadonlyMap<number, number>;
  /** 候補が 1 つも無い（「このクリエイターにはプランがありません」を出す） */
  isEmpty: boolean;
}

const nfc = (name: string) => name.normalize('NFC');

/**
 * 一致 = 「同じ額・通貨の契約がある」または「月額・通貨が支払いと同じ」。
 * マスタの並びは 一致する現行 → 一致しない現行 → 廃止済み。一致の中は支援中を先に、他は渡された順を保つ。
 * サイトの並びは 月額が一致（支援中が先）→ その他、それぞれ応答の順。
 *
 * - **クリエイター未確定（`hasCreator` が false）ではマスタの区画を出さない**（候補は全プランで、額が
 *   一致する別人のプランが既定に入ってしまうため）。サイトの区画だけを出す。
 * - サイトの行は、消えていない・マスタに結ばれていない（planId が今の候補に無い）・クリエイター確定時は
 *   マスタに NFC で同じ名前が無い、ものだけ。名前で重なった行は、マスタの選択肢の月額・支援中を
 *   サイトの値で置き換える（確定すると反映がサイトの値で上書きするため）。
 * - 既定は区画をまたいで数える。廃止プランは数えない（廃止済みを黙って選ばせないため）。
 */
export function buildPlanOptions(
  plans: readonly PlanCandidateDto[],
  amount: number,
  currency: string,
  sitePlans: readonly CollectedPlanDto[] = [],
  hasCreator = true
): PlanOptions {
  const candidateIds = new Set(plans.map((p) => p.id));
  const aliases = new Map<number, number>();
  const overrides = new Map<number, CollectedPlanDto>(); // マスタの id → 名前で重なったサイトの行
  const masterByName = new Map<string, number>();
  if (hasCreator) {
    for (const p of plans) if (!masterByName.has(nfc(p.name))) masterByName.set(nfc(p.name), p.id);
  }

  const visibleSite: CollectedPlanDto[] = [];
  for (const row of sitePlans) {
    if (row.planId !== null && candidateIds.has(row.planId)) {
      aliases.set(row.id, row.planId);
      continue;
    }
    const sameName = masterByName.get(nfc(row.name));
    if (sameName !== undefined) {
      aliases.set(row.id, sameName);
      if (!row.gone && !overrides.has(sameName)) overrides.set(sameName, row);
      continue;
    }
    if (!row.gone) visibleSite.push(row);
  }

  const masters = (hasCreator ? plans : []).map((p) => {
    const o = overrides.get(p.id);
    const fee = o ? o.fee : p.fee;
    const cur = o ? o.currency : p.currency;
    const feeSame = fee === amount && cur === currency;
    const contractSame = p.contractAmounts.some(
      (c) => c.amount === amount && c.currency === currency
    );
    return {
      plan: p,
      fee: fee !== null && cur !== null ? { amount: fee, currency: cur } : null,
      supporting: o ? o.supporting : p.supporting,
      same: feeSame || contractSame,
      feeSame
    };
  });
  type MasterItem = (typeof masters)[number];
  const rank = (x: MasterItem) => (x.plan.archived ? 3 : x.same ? (x.supporting ? 0 : 1) : 2);
  // Array.prototype.sort は安定ソートなので、同じ群の中は元の並びのまま
  const orderedMasters = [...masters].sort((a, b) => rank(a) - rank(b));

  const sites = visibleSite.map((row) => ({
    row,
    same: row.fee === amount && row.currency === currency
  }));
  const siteRank = (x: (typeof sites)[number]) => (x.same ? (x.row.supporting ? 0 : 1) : 2);
  const orderedSites = [...sites].sort((a, b) => siteRank(a) - siteRank(b));

  const options: PlanOption[] = [
    ...orderedMasters.map((m): PlanOption => {
      const choice: PlanChoice = { source: 'master', id: m.plan.id };
      return {
        choice,
        key: planChoiceKey(choice),
        section: 'master',
        name: m.plan.name,
        fee: m.fee,
        tag: m.feeSame ? SAME_FEE_TAG : m.same ? SAME_AMOUNT_TAG : null,
        muted: m.plan.archived
      };
    }),
    ...orderedSites.map(({ row, same }): PlanOption => {
      const choice: PlanChoice = { source: 'site', id: row.id };
      return {
        choice,
        key: planChoiceKey(choice),
        section: 'site',
        name: row.name,
        fee: { amount: row.fee, currency: row.currency },
        tag: same ? SAME_FEE_TAG : null,
        muted: false
      };
    })
  ];

  const matches: { choice: PlanChoice; supporting: boolean }[] = [
    ...masters
      .filter((m) => m.same && !m.plan.archived)
      .map((m) => ({
        choice: { source: 'master', id: m.plan.id } as PlanChoice,
        supporting: m.supporting
      })),
    ...sites
      .filter((x) => x.same)
      .map((x) => ({
        choice: { source: 'site', id: x.row.id } as PlanChoice,
        supporting: x.row.supporting
      }))
  ];
  const supportingMatches = matches.filter((m) => m.supporting);
  const defaultItem =
    matches.length === 1
      ? matches[0]
      : supportingMatches.length === 1
        ? supportingMatches[0]
        : null;

  return {
    options,
    defaultChoice: defaultItem?.choice ?? null,
    aliases,
    isEmpty: options.length === 0
  };
}
