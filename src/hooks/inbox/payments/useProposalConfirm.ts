import { useCallback, useRef, useState } from 'react';
import type { PaymentProposal } from '../../../../server/helpers/inbox/payments/planPaymentProposals';
import { api } from '../../../services/api';
import type { PaymentImportRequest, PaymentDto } from '../../../services/api/inboxPaymentsApi';
import {
  classifyPaymentImportError,
  type PaymentImportError
} from '../../../utils/payments/paymentImportError';
import {
  canConfirmProposal,
  pendingPaymentIds,
  proposalKey,
  type ProposalDraft
} from '../../../utils/payments/proposalView';

/** 案が古いと分かったときに上へ出す帯の文言 */
export const STALE_BANNER = '案が更新されていたので取り直しました。確かめてから確定してください';

interface Params {
  platform: string;
  /** 支払先のサイト上の ID */
  payee: string;
  /** 選んでいるクリエイター（確定すると支払先との対応を覚える）。無ければ null */
  creatorId: number | null;
  proposals: readonly PaymentProposal[];
  payments: readonly PaymentDto[];
  /** カードごとの下書き（`useProposalDrafts().draftFor`） */
  draftFor: (proposal: PaymentProposal) => ProposalDraft;
  reloadProposals: () => void;
  reloadPayees: () => void;
}

type ConfirmableProposal = Exclude<PaymentProposal, { kind: 'review' }>;
const isConfirmable = (p: PaymentProposal): p is ConfirmableProposal => p.kind !== 'review';

/**
 * 案を確定する要求。new だけ対象プラン・人が直した期間と額を持てる（下書きにある項目だけ載せる。
 * `endedAt: null` は継続中への上書き）。extend / end は案どおり（契約と決済だけ）。
 */
function buildImportRequest(
  p: ConfirmableProposal,
  draft: ProposalDraft,
  platform: string,
  payee: string,
  creatorId: number | null
): PaymentImportRequest {
  const req: PaymentImportRequest = {
    platform,
    payee: { externalId: payee },
    kind: p.kind,
    paymentIds: p.paymentIds
  };
  if (p.kind === 'new') {
    // サイトのプランはクリエイターが要る（無ければ送らない。確定可否はカード側が先に止める）
    if (draft.plan?.source === 'master') req.target = { planId: draft.plan.id };
    else if (draft.plan?.source === 'site' && creatorId !== null)
      req.target = { collectedPlanId: draft.plan.id };
    if (draft.startedAt !== undefined) req.startedAt = draft.startedAt;
    if (draft.endedAt !== undefined) req.endedAt = draft.endedAt;
    if (draft.amount !== undefined) req.amount = draft.amount;
  } else {
    req.contractId = p.contractId;
  }
  if (creatorId !== null) req.creatorId = creatorId;
  return req;
}

/**
 * 案の確定・取り込まない・取り込みに戻す・継続のまま、の実行と状態（計画 §4）。
 *
 * - **楽観更新はしない**。案はサーバーが畳み直して作るので、成功したら proposals と payees を取り直す。
 *   成功したカードは取り直しの間 `confirmed`（操作不可）にする。
 * - 失敗の読み分け（`classifyPaymentImportError`）: 重なり（409 + conflictId）・400・その他はそのカードの
 *   エラー（下書きは残す）。案が古い（409）は上の帯 + proposals の取り直し。404 は両方を取り直す。
 * - **すべて確定**は、押した時点の new / extend / end（review は除外）を 1 件ずつ順に。プラン未選択の
 *   new が 1 つでもあれば不可。途中でエラーが出たらそこで止め、最後に 1 回だけ取り直す。
 *   実行中は全カードが操作不可。
 */
export function useProposalConfirm({
  platform,
  payee,
  creatorId,
  proposals,
  payments,
  draftFor,
  reloadProposals,
  reloadPayees
}: Params) {
  const [confirmedKeys, setConfirmedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [isRunningAll, setIsRunningAll] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [cardErrors, setCardErrors] = useState<Readonly<Record<string, string>>>({});
  const runningAllRef = useRef(false);

  const setCardError = useCallback((key: string, message: string | null) => {
    setCardErrors((prev) => {
      if (message === null) {
        if (!(key in prev)) return prev;
        const { [key]: _removed, ...rest } = prev;
        return rest;
      }
      return { ...prev, [key]: message };
    });
  }, []);

  /** 失敗を画面の状態へ（帯 or カード内）。取り直しは呼び出し側が決める */
  const showError = useCallback(
    (key: string, error: PaymentImportError) => {
      if (error.kind === 'stale') setBanner(STALE_BANNER);
      else setCardError(key, error.message);
    },
    [setCardError]
  );

  /** 失敗の後の取り直し（案が古い = proposals、404 = 両方）。それ以外は取り直さない */
  const reloadAfterError = useCallback(
    (error: PaymentImportError) => {
      // 案が古い（別のタブで決済が増えた等）ときは左の一覧（タグ・件数）も古いので、両方を取り直す
      if (error.kind === 'stale' || error.kind === 'notFound') {
        reloadProposals();
        reloadPayees();
      }
    },
    [reloadProposals, reloadPayees]
  );

  const reloadAll = useCallback(() => {
    reloadProposals();
    reloadPayees();
  }, [reloadProposals, reloadPayees]);

  /** import を 1 件。成功は null、失敗は分類した結果（画面の状態には反映済み） */
  const importOne = useCallback(
    async (p: ConfirmableProposal): Promise<PaymentImportError | null> => {
      const key = proposalKey(p);
      try {
        await api.importPaymentProposal(
          buildImportRequest(p, draftFor(p), platform, payee, creatorId)
        );
        setConfirmedKeys((prev) => new Set(prev).add(key));
        setCardError(key, null);
        return null;
      } catch (err) {
        const error = classifyPaymentImportError(err);
        showError(key, error);
        return error;
      }
    },
    [draftFor, platform, payee, creatorId, setCardError, showError]
  );

  const isConfirmed = useCallback((key: string) => confirmedKeys.has(key), [confirmedKeys]);
  const isLocked = useCallback(
    (key: string) => isRunningAll || confirmedKeys.has(key) || pendingKey === key,
    [isRunningAll, confirmedKeys, pendingKey]
  );

  const confirm = useCallback(
    async (p: PaymentProposal) => {
      if (!isConfirmable(p) || isLocked(proposalKey(p))) return;
      if (!canConfirmProposal(p, draftFor(p), creatorId !== null)) return;
      setPendingKey(proposalKey(p));
      try {
        const error = await importOne(p);
        if (error === null) reloadAll();
        else reloadAfterError(error);
      } finally {
        setPendingKey(null);
      }
    },
    [isLocked, draftFor, creatorId, importOne, reloadAll, reloadAfterError]
  );

  const confirmable = proposals.filter(
    (p): p is ConfirmableProposal => isConfirmable(p) && !confirmedKeys.has(proposalKey(p))
  );
  const canConfirmAll =
    !isRunningAll &&
    confirmable.length > 0 &&
    confirmable.every((p) => canConfirmProposal(p, draftFor(p), creatorId !== null));

  const confirmAll = useCallback(async () => {
    if (runningAllRef.current || !canConfirmAll) return;
    const snapshot = confirmable;
    runningAllRef.current = true;
    setIsRunningAll(true);
    setProgress({ done: 0, total: snapshot.length });
    try {
      let done = 0;
      for (const p of snapshot) {
        const error = await importOne(p);
        if (error !== null) break;
        done += 1;
        setProgress({ done, total: snapshot.length });
      }
    } finally {
      // 成功でも途中停止でも、取り直しは最後に 1 回だけ
      reloadAll();
      runningAllRef.current = false;
      setIsRunningAll(false);
      setProgress(null);
    }
  }, [canConfirmAll, confirmable, importOne, reloadAll]);

  const skipIds = useCallback(
    async (ids: number[], skipped: boolean, key: string | null) => {
      if (ids.length === 0) return;
      if (key !== null) setPendingKey(key);
      try {
        await api.skipPayments({ paymentIds: ids, skipped });
        reloadAll();
      } catch (err) {
        const error = classifyPaymentImportError(err);
        if (key !== null) showError(key, error);
        else setBanner(error.message);
        reloadAfterError(error);
      } finally {
        if (key !== null) setPendingKey(null);
      }
    },
    [reloadAll, showError, reloadAfterError]
  );

  /** 取り込まない。案に含まれる未取り込み（契約に結ばれていない）の決済だけを送る */
  const skip = useCallback(
    (p: PaymentProposal) => skipIds(pendingPaymentIds(p, payments), true, proposalKey(p)),
    [skipIds, payments]
  );

  /** 取り込みに戻す（取り込まない印を外す）。決済の id を直接渡す（案には出ない決済のため） */
  const restore = useCallback(
    (paymentIds: readonly number[]) =>
      skipIds(
        [...paymentIds].sort((a, b) => a - b),
        false,
        null
      ),
    [skipIds]
  );

  /** 終了の案を「継続のまま」にして見送る（end のみ） */
  const keepOpen = useCallback(
    async (p: PaymentProposal) => {
      if (p.kind !== 'end') return;
      const key = proposalKey(p);
      setPendingKey(key);
      try {
        await api.keepPaymentContractOpen({
          platform,
          payee: { externalId: payee },
          contractId: p.contractId,
          endedAt: p.endedAt
        });
        reloadAll();
      } catch (err) {
        const error = classifyPaymentImportError(err);
        showError(key, error);
        reloadAfterError(error);
      } finally {
        setPendingKey(null);
      }
    },
    [platform, payee, reloadAll, showError, reloadAfterError]
  );

  const dismissBanner = useCallback(() => setBanner(null), []);
  /** そのカードのエラーを消す（下書きを変えたら、前の失敗は当てはまらない） */
  const clearCardError = useCallback((key: string) => setCardError(key, null), [setCardError]);

  return {
    banner,
    dismissBanner,
    clearCardError,
    cardErrors,
    progress,
    isRunningAll,
    isConfirmed,
    isLocked,
    canConfirmAll,
    confirm,
    confirmAll,
    skip,
    restore,
    keepOpen
  };
}
