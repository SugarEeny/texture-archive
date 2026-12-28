import { useCallback, useMemo, useState } from 'react';
import type { CarryoverCandidate, MasterData, PlatformType } from '../../services/api';
import {
  buildCarryoverRows,
  summarizeCarryoverRows
} from '../../utils/carryover/buildCarryoverRows';
import { applyCarryoverSelection } from '../../utils/carryover/applyCarryoverSelection';
import type {
  CarryoverContext,
  CarryoverCurrent,
  CarryoverFieldId,
  CarryoverRow
} from '../../utils/carryover/carryoverTypes';
import type { PurchaseOwnerKind } from '../../utils/purchaseOwner';
import type { CarryoverCardItem } from '../../components/add-content/carryover/CarryoverCandidateCard';
import { useCarryoverCandidates } from './useCarryoverCandidates';

/**
 * フォーム側から必要な読み書き口だけを受け取る（追加3ページ共通の最小契約）。
 *
 * 出版社 / 作者は **`select`（名前と id を対でセット）だけ**を受け取る。
 * `setPublisherName` のような名前だけの setter は id を捨てるため、同名別人へ
 * 化ける（`src/hooks/useSelectableEntityField.ts` のコメント参照）。候補は必ず DB の
 * 既存行なので id は非 null で、`select` だけで足りる。
 */
export interface CarryoverFormBridge {
  title: string;
  contentTypeId: string;
  setContentTypeId: (v: string) => void;
  maturityRatingId: string;
  setMaturityRatingId: (v: string) => void;
  platformId: number | '';
  setPlatformId: (v: number | '') => void;
  creators: { id: number | null; name: string; roleId: string }[];
  setCreators: (v: { id: number | null; name: string; roleId: string }[]) => void;
  tags: { id: number | null; name: string; primaryParentTitle?: string | null }[];
  setTags: (v: { id: number | null; name: string; primaryParentTitle?: string | null }[]) => void;
  seriesName?: string;
  setSeriesName?: (v: string) => void;
  /** 買い切りのみ */
  publisherName?: string;
  selectPublisher?: (p: { id: number; name: string }) => void;
  /** 買い切りの持ち主の種類と購入の作者（authorName とは別。書くと種類も作者へ切り替わる） */
  purchaseOwnerKind?: PurchaseOwnerKind;
  purchaseAuthorName?: string;
  selectPurchaseAuthor?: (p: { id: number; name: string }) => void;
  /** 定期購読 / SNS のみ */
  authorName?: string;
  selectAuthor?: (p: { id: number; name: string }) => void;
}

interface Params {
  form: CarryoverFormBridge;
  /** 追加先ページのプラットフォーム種別。form の形からは推せないので明示的に渡す */
  platformKind: PlatformType;
  masterData: MasterData | null;
  /** ページが今許している作品形式。ここに無い id を入れると effect が空へ戻す */
  compatibleContentTypes: { id: string; name: string }[];
}

const NO_ROWS: CarryoverRow[] = [];

/**
 * タイトル類似による引き継ぎ候補の取得・選択・フォームへの反映をまとめる。
 * AddContentShell から1行で呼べるように、カードとモーダルの props をひとまとめで返す。
 */
export function useTitleCarryoverWiring({
  form,
  platformKind,
  masterData,
  compatibleContentTypes
}: Params) {
  const { candidates, dismiss } = useCarryoverCandidates(form.title);
  const [picked, setPicked] = useState<CarryoverCandidate | null>(null);

  const ctx: CarryoverContext = useMemo(
    () => ({
      target: platformKind,
      allowedContentTypes: compatibleContentTypes,
      maturityRatings: masterData?.maturityRatings ?? [],
      platforms: masterData?.platforms ?? [],
      creatorTypes: masterData?.creatorTypes ?? []
    }),
    [platformKind, compatibleContentTypes, masterData]
  );

  const current: CarryoverCurrent = useMemo(
    () => ({
      creators: form.creators,
      tags: form.tags,
      seriesName: form.seriesName,
      publisherName: form.publisherName,
      authorName: form.authorName,
      ownerKind: form.purchaseOwnerKind,
      purchaseAuthorName: form.purchaseAuthorName,
      contentTypeId: form.contentTypeId,
      maturityRatingId: form.maturityRatingId,
      platformId: form.platformId
    }),
    [
      form.creators,
      form.tags,
      form.seriesName,
      form.publisherName,
      form.authorName,
      form.purchaseOwnerKind,
      form.purchaseAuthorName,
      form.contentTypeId,
      form.maturityRatingId,
      form.platformId
    ]
  );

  const items: CarryoverCardItem[] = useMemo(
    () =>
      candidates.map((candidate) => ({
        candidate,
        summary: summarizeCarryoverRows(buildCarryoverRows(candidate, ctx, current))
      })),
    [candidates, ctx, current]
  );

  // 行の組み立てはモーダルを開いた後だけ。閉じている間は AddContentShell の
  // 再レンダー（＝1文字打つたび）に巻き込まれないようにする
  const rows = useMemo(
    () => (picked ? buildCarryoverRows(picked, ctx, current) : NO_ROWS),
    [picked, ctx, current]
  );

  const handleConfirm = useCallback(
    (checked: ReadonlySet<CarryoverFieldId>) => {
      if (!picked) return;
      const patch = applyCarryoverSelection(picked, rows, checked);
      if (patch.creators) form.setCreators(patch.creators);
      if (patch.tags) form.setTags(patch.tags);
      if (patch.seriesName !== undefined) form.setSeriesName?.(patch.seriesName);
      if (patch.publisher) form.selectPublisher?.(patch.publisher);
      if (patch.author) {
        // 買い切りの作者は購入の作者（作者の欄とは別）。書くと種類も作者へ切り替わる
        const select = platformKind === 'purchase' ? form.selectPurchaseAuthor : form.selectAuthor;
        select?.(patch.author);
      }
      if (patch.contentTypeId !== undefined) form.setContentTypeId(patch.contentTypeId);
      if (patch.maturityRatingId !== undefined) form.setMaturityRatingId(patch.maturityRatingId);
      if (patch.platformId !== undefined) form.setPlatformId(patch.platformId);
      // カードは残す。別の候補から続けて引き継げるようにするため
      setPicked(null);
    },
    [picked, rows, form, platformKind]
  );

  return useMemo(
    () => ({
      listProps: { items, onPick: setPicked, onDismiss: dismiss },
      dialogProps: {
        candidate: picked,
        rows,
        onCancel: () => setPicked(null),
        onConfirm: handleConfirm
      }
    }),
    [items, dismiss, picked, rows, handleConfirm]
  );
}
