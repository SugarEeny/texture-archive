import { useCallback, useReducer } from 'react';
import type { PaymentProposal } from '../../../../server/helpers/inbox/payments/planPaymentProposals';
import type {
  CollectedPlanDto,
  PlanCandidateDto
} from '../../../../server/helpers/inbox/payments/paymentDtoTypes';
import { buildPlanOptions, type PlanOptions } from '../../../utils/payments/planOptions';
import {
  planChoiceKey,
  proposalKey,
  type PlanChoice,
  type ProposalDraft
} from '../../../utils/payments/proposalView';

type Drafts = ReadonlyMap<string, Partial<ProposalDraft>>;
interface Patch {
  key: string;
  partial: Partial<ProposalDraft>;
}

const EMPTY: Drafts = new Map();
const NO_SITE_PLANS: readonly CollectedPlanDto[] = [];

/** 変えた項目だけを重ねる。キーごとに独立（他のカードの入力には触れない） */
function reducer(drafts: Drafts, { key, partial }: Patch): Drafts {
  const next = new Map(drafts);
  next.set(key, { ...drafts.get(key), ...partial });
  return next;
}

/**
 * 下書きのプランを決める。人が選んだ選択（null の選び直しを含む）は、今の選択肢にあれば残す。
 * 選択肢から消えたサイトのプランは、対応するマスタのプラン（結ばれた・同名）へ引き継ぐ。
 * どちらも無ければ既定へ戻る。
 */
function resolvePlan(overrides: Partial<ProposalDraft>, built: PlanOptions): PlanChoice | null {
  if (!('plan' in overrides)) return built.defaultChoice;
  const chosen = overrides.plan ?? null;
  if (chosen === null) return null;
  const has = (c: PlanChoice) => built.options.some((o) => o.key === planChoiceKey(c));
  if (has(chosen)) return chosen;
  const aliased = chosen.source === 'site' ? built.aliases.get(chosen.id) : undefined;
  const moved: PlanChoice | null = aliased === undefined ? null : { source: 'master', id: aliased };
  return moved && has(moved) ? moved : built.defaultChoice;
}

/**
 * 案のカードごとの「人が直した値」（下書き）。キーは `proposalKey`（`kind:契約:昇順の決済 id`）。
 *
 * - 下書きの無い項目は既定から導く。プランは `planOptions` の既定（現行プランのうち額が一致するものが
 *   ちょうど 1 つ）、期間・額は案の値（= 未指定のまま。`ProposalDraft` の「無い項目は案の値」）。
 * - **クリエイターが決まっていない間（`hasCreator` が false）は、マスタのプランを入れない**。プランの
 *   候補は全プランで、額が一致する別人のプランが裏で選ばれてしまうため（サイトのプランの既定は入る）。
 *   人が選んでいたプランも、今の候補に無ければ（クリエイターを選び直した）使わず、別名があれば
 *   マスタのプランへ移し、無ければ既定へ戻す。
 * - **取り直した後も同じキーのカードは入力が残る**（案が作り直されても、決済の集合が同じなら同じキー）。
 *   下書きの無いカードの既定は、プラン候補が差し替わるたびに導き直す。
 * - プランを null に戻す（選び直し）は上書きとして効き、既定には戻らない。`endedAt: null`（継続中への
 *   上書き）は「未指定」と区別される（キーの有無で見る）。
 */
export function useProposalDrafts(
  plans: readonly PlanCandidateDto[],
  hasCreator: boolean,
  sitePlans: readonly CollectedPlanDto[] = NO_SITE_PLANS
) {
  const [drafts, dispatch] = useReducer(reducer, EMPTY);

  const draftFor = useCallback(
    (proposal: PaymentProposal): ProposalDraft => {
      const overrides = drafts.get(proposalKey(proposal)) ?? {};
      if (proposal.kind !== 'new') return { ...overrides, plan: null };
      const built = buildPlanOptions(
        plans,
        proposal.amount,
        proposal.currency,
        sitePlans,
        hasCreator
      );
      return { ...overrides, plan: resolvePlan(overrides, built) };
    },
    [drafts, plans, sitePlans, hasCreator]
  );

  const change = useCallback(
    (key: string, partial: Partial<ProposalDraft>) => dispatch({ key, partial }),
    []
  );

  return { draftFor, change };
}
