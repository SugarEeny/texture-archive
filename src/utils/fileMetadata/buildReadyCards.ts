// 取り込みダイアログの「そのまま入る」（チェックのカード）を組み立てる。純関数（React 非依存）。
//
// buildReviewRows と対になる関数で、こちらは要確認を通過した（人の判断が要らない）項目だけを
// 描く。更新そのものは呼び出し側（配線フック）が既存の state.update へ落とす。

import { formatReleaseDateTime, splitReleaseFormValue } from '../releaseDateTime';
import { effectiveAuthorId, planNameFor } from './applyMetadataImport';
import type { ReadyCard, ReadyInput } from './readyCardTypes';
import {
  articleBodyCard,
  creatorsCard,
  formatAmount,
  formatPurchasedAt,
  primaryEntityCard,
  scalarCard,
  tagsCard,
  termCard
} from './readyCardParts';

/** フォームの日付欄の値を、カードの「今の値」の表示にする（端末の TZ。空は空のまま） */
function currentReleaseLabel(value: string | undefined): string | undefined {
  if (!value?.trim()) return value;
  const { releaseDate, releasedAt } = splitReleaseFormValue(value);
  return formatReleaseDateTime(releaseDate, releasedAt) ?? value;
}

export type { ReadyCard, ReadyCardSelectionKey, ReadyInput, TermRowInput } from './readyCardTypes';

/**
 * 「そのまま入る」= チェックのカードを、決まった並び（title → publisher → plan → seriesName →
 * volNumber → releaseDate → url → listPrice → paidPrice → thumbnail → workFormat →
 * ageRating → tags → description → articleBody → creators）で組み立てる。variant では作品全体の項目を
 * 出さず、クレジットとタグだけにする。
 */
export function buildReadyCards(input: ReadyInput): ReadyCard[] {
  const tags = tagsCard(input.selection);
  const creators = creatorsCard(input);

  if (input.target !== 'main') {
    return [tags, creators].filter((c): c is ReadyCard => c !== null);
  }

  const { metadata, selection } = input;
  if (!metadata || !selection) return [];

  const titleText = selection.titleSource === 'alt' ? metadata.altTitle : metadata.title;
  const title = scalarCard({
    key: 'title',
    label: 'タイトル',
    text: titleText,
    current: input.current.title,
    checked: selection.title,
    selectionKey: 'title'
  });
  const publisher = primaryEntityCard(input);
  // 確定後の作者が候補の作者のときだけ出す（作者の行を外すと、入らないプランも隠れる）
  const showPlan =
    planNameFor(
      metadata,
      selection,
      effectiveAuthorId(metadata, selection.primaryCreator, input.current.primaryCreatorId)
    ) !== undefined;
  const plan =
    metadata.plan && showPlan
      ? {
          key: 'plan',
          label: 'プラン',
          value: `${metadata.plan.name}（月額 ${formatAmount({ price: metadata.plan.fee, currency: metadata.plan.currency })}・必要額 ${formatAmount({ price: metadata.plan.requiredFee.amount, currency: metadata.plan.requiredFee.currency })} 以上）`,
          checked: selection.plan,
          selectionKey: 'plan' as const
        }
      : null;
  const seriesName = scalarCard({
    key: 'seriesName',
    label: 'シリーズ',
    text: metadata.seriesName,
    current: input.current.seriesName,
    checked: selection.seriesName,
    selectionKey: 'seriesName'
  });
  const volNumber = scalarCard({
    key: 'volNumber',
    label: '巻数',
    text: metadata.volNumber != null ? String(metadata.volNumber) : undefined,
    current: input.current.volNumber,
    checked: selection.volNumber,
    selectionKey: 'volNumber'
  });
  const releaseDate = scalarCard({
    key: 'releaseDate',
    label: input.releaseDateLabel,
    text: formatReleaseDateTime(metadata.releaseDate, metadata.releasedAt) ?? undefined,
    current: currentReleaseLabel(input.current.releaseDate),
    checked: selection.releaseDate,
    selectionKey: 'releaseDate'
  });
  const url = scalarCard({
    key: 'url',
    label: '商品ページ',
    text: metadata.url,
    current: input.current.url,
    checked: selection.url,
    selectionKey: 'url'
  });
  const listPrice = metadata.listPrice
    ? {
        key: 'listPrice',
        label: '定価',
        value: formatAmount(metadata.listPrice),
        checked: selection.listPrice,
        selectionKey: 'listPrice' as const
      }
    : null;
  const paidPrice = metadata.purchase
    ? {
        key: 'paidPrice',
        label: '購入価格',
        value: `${formatAmount(metadata.purchase)} · ${formatPurchasedAt(metadata.purchase.purchasedAt)} の支払額`,
        checked: selection.purchase,
        selectionKey: 'purchase' as const
      }
    : null;
  const thumbnail = metadata.thumbnailUrl
    ? {
        key: 'thumbnail',
        label: 'サムネイル',
        value: '商品ページの画像',
        checked: selection.thumbnail,
        selectionKey: 'thumbnail' as const
      }
    : null;
  const workFormat = termCard(input.workFormatRow, 'workFormat', '作品形式', 'contentType');
  const ageRating = termCard(input.maturityRatingRow, 'ageRating', '年齢区分', 'maturityRating');
  const description = scalarCard({
    key: 'description',
    label: '説明文',
    text: metadata.description,
    checked: selection.description,
    selectionKey: 'description'
  });

  const articleBody = articleBodyCard(
    metadata,
    selection,
    input.articleRefLimits,
    input.articleRefs
  );

  return [
    title,
    publisher,
    plan,
    seriesName,
    volNumber,
    releaseDate,
    url,
    listPrice,
    paidPrice,
    thumbnail,
    workFormat,
    ageRating,
    tags,
    description,
    articleBody,
    creators
  ].filter((c): c is ReadyCard => c !== null);
}
