/**
 * 作品の種類の付け替え（POST /contents/:id/kind）の事前検証と、書く値の決定。純関数。
 * 状態（バリアント / ゴミ箱 / 同じ種類）と、移った先でのサイトの適否だけを見る。
 * 持ち主・作者・プランの解決と書き込みは applyKindChange 側（トランザクションの中）。
 */
import type { ContentKind } from '../../../routes/contents/kindChangeTypes';
import { HttpError } from '../../HttpError';
import { isPlatformSelectableFor } from '../../platformSelectable';

export interface KindChangePlanInput {
  content: {
    parentContentId: number | null;
    deletedAt: Date | null;
    /** 今のサイト */
    platformId: number | null;
    /** 詳細行（購入 / サブスク / SNS）のどれを持つか。どれも無ければ null */
    currentKind: ContentKind | null;
  };
  to: ContentKind;
  /** ボディの platformId。undefined = 今のまま / null = 未設定にする */
  platformIdInput: number | null | undefined;
  /** 移った後のサイトの行（platformIdInput が数値ならその id、省略なら今のサイト）。無ければ null */
  platform: { id: number; name: string; type: ContentKind } | null;
}

export interface KindChangePlan {
  /** 移った後のサイト */
  platformId: number | null;
  platformChanged: boolean;
  /** 価格記録の expiresAt / subscriptionPlanId を null にするか（サブスク以外へ移るとき） */
  clearPriceRecordFields: boolean;
}

const KIND_LABEL: Record<ContentKind, string> = {
  purchase: '購入',
  subscription: 'サブスク',
  social_media: 'SNS'
};

export function planKindChange(input: KindChangePlanInput): KindChangePlan {
  const { content, to, platformIdInput, platform } = input;
  if (content.parentContentId !== null) {
    throw new HttpError(400, 'バリアントの種類は本体に従います');
  }
  if (content.deletedAt) throw new HttpError(409, 'ゴミ箱にある作品は種類を変えられません');
  if (content.currentKind === to) throw new HttpError(400, '今と同じ種類です');

  const platformId = platformIdInput === undefined ? content.platformId : platformIdInput;
  if (platformId === null) {
    // 未設定にできるのは、購入へ移るときか、元から未設定のとき
    if (content.platformId !== null && to !== 'purchase') {
      throw new HttpError(400, 'サイトを選んでください');
    }
  } else {
    if (!platform || platform.id !== platformId) throw new HttpError(400, 'サイトが見つかりません');
    if (!isPlatformSelectableFor(to, platform.type)) {
      throw new HttpError(
        400,
        `サイト「${platform.name}」は${KIND_LABEL[to]}のサイトではありません。選び直してください`
      );
    }
  }

  return {
    platformId,
    platformChanged: platformId !== content.platformId,
    clearPriceRecordFields: to !== 'subscription'
  };
}
