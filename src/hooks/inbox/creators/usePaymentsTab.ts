import { useCallback, useMemo } from 'react';
import type { PaymentProposal } from '../../../../server/helpers/inbox/payments/planPaymentProposals';
import type { PlanCandidateDto } from '../../../services/api/inboxPaymentsApi';
import { buildPlanOptions } from '../../../utils/payments/planOptions';
import { proposalKey } from '../../../utils/payments/proposalView';
import type { PayeeRef } from '../../../utils/creators/creatorInboxAdapters';
import type { ProposalCardActions } from '../../../components/inbox/creators/ProposalCard';
import { usePaymentCreateActions } from '../payments/usePaymentCreateActions';
import { usePaymentProposals } from '../payments/usePaymentProposals';
import { useProposalConfirm } from '../payments/useProposalConfirm';
import { useProposalDrafts } from '../payments/useProposalDrafts';

interface Params {
  /** 決済が届いていない人は null（案を取らない） */
  payee: PayeeRef | null;
  /** 選んでいるマスタのクリエイター（`useCreatorChoice().selectedCreatorId`） */
  creatorId: number | null;
  /** 人が既定と違う人を選んだときだけ入る（`useCreatorChoice().pickedCreatorId`）。案の取り直しはこのときだけ */
  pickedCreatorId: number | undefined;
  /** クリエイターをその場で作ったら選ぶ（`useCreatorChoice().choose`） */
  choose: (id: number | null) => void;
  /** 左の一覧を取り直す（`useCreatorInbox().reload`）。確定・取り込まない・クリエイター作成の後に呼ぶ */
  reloadList: () => void;
  /** 一覧を取り直す場面で一緒に呼ぶ（件数の取り直しなど） */
  onConfirmed?: () => void;
}

const NONE: never[] = [];

/**
 * 決済タブ（その人の案・契約・決済）の状態をまとめたフック。旧決済ページの右ペインで合成していた
 * フック群（案の取得・下書き・確定・その場で作る）を、選択を外から受ける形で 1 つにしたもの。
 *
 * - 案は `pickedCreatorId` 付きで取る（人が選び直したときだけ。候補のプランがそのクリエイターのものに
 *   差し替わる）。表示・確定に使う選択は `creatorId`。
 * - `busy` = すべて確定中 / 案の確定中 / その場で作る操作中。コンテナが選択欄の無効化に使う
 *   （案の読み込み中は含めない。必要なら `isLoading` を足す）。
 */
export function usePaymentsTab({
  payee,
  creatorId,
  pickedCreatorId,
  choose,
  reloadList,
  onConfirmed
}: Params) {
  const fetched = usePaymentProposals(
    payee?.platform ?? null,
    payee?.payee ?? null,
    pickedCreatorId
  );
  const data = fetched.data;
  const reloadProposals = fetched.reload;
  const plans: readonly PlanCandidateDto[] = data?.plans ?? NONE;
  const proposals = data?.proposals ?? NONE;
  const payments = data?.payments ?? NONE;
  const contracts = data?.contracts ?? NONE;
  // 拡張から届いたサイトのプラン。未登録のものも選択肢に並び、確定するとマスタに登録される
  const sitePlans = data?.collectedPlans ?? NONE;
  const hasCreator = creatorId !== null;

  const { draftFor, change } = useProposalDrafts(plans, hasCreator, sitePlans);

  const reloadPayees = useCallback(() => {
    reloadList();
    onConfirmed?.();
  }, [reloadList, onConfirmed]);

  const confirm = useProposalConfirm({
    platform: payee?.platform ?? '',
    payee: payee?.payee ?? '',
    creatorId,
    proposals,
    payments,
    draftFor,
    reloadProposals,
    reloadPayees
  });

  const planOptions = useMemo(
    () =>
      new Map(
        proposals.map((p) => [
          proposalKey(p),
          buildPlanOptions(plans, p.amount, p.currency, sitePlans, hasCreator)
        ])
      ),
    [proposals, plans, sitePlans, hasCreator]
  );
  const planOptionsFor = useCallback(
    (p: PaymentProposal) =>
      planOptions.get(proposalKey(p)) ??
      buildPlanOptions(plans, p.amount, p.currency, sitePlans, hasCreator),
    [planOptions, plans, sitePlans, hasCreator]
  );

  // その場で作る（クリエイター・プラン）。クリエイターは選んで一覧を取り直し、プランは押したカードの
  // 下書きへ入れて案を取り直す
  const create = usePaymentCreateActions({
    authorId: creatorId,
    onCreatorCreated: (id) => {
      choose(id);
      reloadPayees();
    },
    onPlanCreated: (planId, cardKey) => {
      change(cardKey, { plan: { source: 'master', id: planId } });
      reloadProposals();
    }
  });
  const { openPlanDialog } = create;
  const { clearCardError } = confirm;
  const actions = useMemo<ProposalCardActions>(
    () => ({
      onDraftChange: (key, partial) => {
        change(key, partial);
        clearCardError(key);
      },
      onConfirm: confirm.confirm,
      onSkip: confirm.skip,
      onKeepOpen: confirm.keepOpen,
      onCreatePlan: openPlanDialog
    }),
    [change, clearCardError, confirm.confirm, confirm.skip, confirm.keepOpen, openPlanDialog]
  );

  /** すべて確定の対象（確認が要る review と、確定済みを除く） */
  const openCount = proposals.filter(
    (p) => p.kind !== 'review' && !confirm.isConfirmed(proposalKey(p))
  ).length;
  // 確定済みのカードは取り直しまで isLocked だが、選択欄を縛る理由にはならない
  const busy =
    confirm.isRunningAll ||
    create.busy ||
    proposals.some((p) => {
      const key = proposalKey(p);
      return confirm.isLocked(key) && !confirm.isConfirmed(key);
    });

  return {
    fetched,
    data,
    plans,
    proposals,
    payments,
    contracts,
    sitePlans,
    hasCreator,
    draftFor,
    planOptionsFor,
    actions,
    confirm,
    create,
    openCount,
    busy
  };
}
