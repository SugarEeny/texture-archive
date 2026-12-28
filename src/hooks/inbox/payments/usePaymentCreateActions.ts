/**
 * 責務: 決済の取り込みページで、支払先のクリエイターと案のプランを**その場で作る**操作と、そのダイアログの開閉状態。
 * 利用元: ページ（`PaymentCreateDialogs` と案のカードの「プランを作る」、クリエイター欄の「作る」）
 * 依存: `api`（createCreator / createSubscriptionPlan と画像の登録）・MasterData の refresh
 * 注意:
 * - 「『X』でクリエイターを作る」（候補 0 件 = 名前でも別名でも一致が無い）は、ダイアログを開かず名前だけで作る
 *   （重複を作らない前提）。同名別人がいるときは `openCreatorDialog` で空のダイアログを開く
 * - 作った後は MasterData を取り直す（クリエイターの選択肢・プランの作者欄が引けるように）。
 *   ページは `onCreatorCreated(id)` で選択を作った人へ、`onPlanCreated(planId, cardKey)` で proposals を取り直し、
 *   押したカードの下書きへプランを入れる
 */
import { useCallback, useState, type ComponentProps } from 'react';
import { api } from '../../../services/api';
import { useMasterData } from '../../../contexts/useMasterData';
import type { CreatorFormDialog } from '../../../components/master/CreatorFormDialog';
import type { SubscriptionPlanFormDialog } from '../../../components/master/SubscriptionPlanFormDialog';
import { logger } from '../../../utils/logger';

/**
 * `CreatorFormDialog` の保存データ（そのコンポーネントの onSubmit の引数から導く）+ カバー。
 * 手書きで写すと、ダイアログ側にキーを足しても関数の引数の互換で型検査を通り、値が黙って捨てられる。
 */
export type CreatorSubmit = Parameters<ComponentProps<typeof CreatorFormDialog>['onSubmit']>[0];

/**
 * `SubscriptionPlanFormDialog` の保存データ（そのコンポーネントの onSubmit の引数から導く）。
 * 手書きで写すと、ダイアログ側にキーを足しても型検査を通り、値が黙って捨てられる。
 */
export type PlanSubmit = Parameters<
  ComponentProps<typeof SubscriptionPlanFormDialog>['onSubmit']
>[0];

interface Params {
  /** プランの作者（選択中のクリエイター）。無ければ null */
  authorId: number | null;
  onCreatorCreated: (id: number) => void;
  onPlanCreated: (planId: number, cardKey: string) => void;
}

export function usePaymentCreateActions({ authorId, onCreatorCreated, onPlanCreated }: Params) {
  const { refresh } = useMasterData();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creatorDialogOpen, setCreatorDialogOpen] = useState(false);
  const [planDialog, setPlanDialog] = useState<{ cardKey: string } | null>(null);

  const createCreatorByName = useCallback(
    async (name: string) => {
      if (busy) return;
      setBusy(true);
      setError(null);
      try {
        const created = await api.createCreator({ name: name.trim() });
        await refresh();
        onCreatorCreated(created.id);
      } catch (e) {
        logger.warn('inbox/payments', 'クリエイターを作れませんでした', { e });
        setError(e instanceof Error ? e.message : 'クリエイターを作れませんでした');
      } finally {
        setBusy(false);
      }
    },
    [busy, refresh, onCreatorCreated]
  );

  const submitCreator = useCallback(
    async ({ name, distinguishingText, iconFile, links, aliases, adult, cover }: CreatorSubmit) => {
      const created = await api.createCreator({
        name,
        distinguishingText,
        ...(links && { links }),
        ...(aliases && { aliases }),
        ...(adult !== undefined && { adult })
      });
      try {
        if (iconFile) await api.uploadCreatorIcon(created.id, iconFile);
        if (cover?.kind === 'set') await api.uploadCreatorCover(created.id, cover.file);
      } finally {
        // 画像が失敗しても、作成済みのクリエイターは選択肢に出す
        await refresh();
      }
      setCreatorDialogOpen(false);
      onCreatorCreated(created.id);
    },
    [refresh, onCreatorCreated]
  );

  const submitPlan = useCallback(
    async ({ name, tier, authorId: author, description, banner }: PlanSubmit) => {
      const created = await api.createSubscriptionPlan({
        name,
        tier,
        authorId: author,
        description
      });
      const cardKey = planDialog?.cardKey ?? '';
      try {
        if (banner?.kind === 'set') await api.uploadSubscriptionPlanBanner(created.id, banner.file);
      } catch (e) {
        // プランは作られているので、ページには知らせる（ダイアログは開いたまま、画像の失敗を見せる）
        onPlanCreated(created.id, cardKey);
        throw e;
      }
      setPlanDialog(null);
      onPlanCreated(created.id, cardKey);
    },
    [planDialog, onPlanCreated]
  );

  return {
    authorId,
    busy,
    error,
    createCreatorByName,
    creatorDialogOpen,
    openCreatorDialog: useCallback(() => setCreatorDialogOpen(true), []),
    closeCreatorDialog: useCallback(() => setCreatorDialogOpen(false), []),
    submitCreator,
    planDialog,
    openPlanDialog: useCallback((cardKey: string) => setPlanDialog({ cardKey }), []),
    closePlanDialog: useCallback(() => setPlanDialog(null), []),
    submitPlan
  };
}
