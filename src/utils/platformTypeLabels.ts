import type { PlatformType } from '@/services/api';

/**
 * プラットフォーム種別の表示ラベル・固定表示順。
 *
 * `src/pages/MasterPlatformsPage.tsx` の `TYPE_LABELS`（購入/サブスクリプション/ソーシャルメディア）と
 * 同じ文言をここへ集約した。ページ側は今回のタスク範囲外のため書き換えていないが、
 * 重複を無くすため今後はこちらを import する形に寄せる想定（`docs/lessons.md`
 * 「境界を跨ぐ型は写さず import する」と同じ理由）。
 */
export const PLATFORM_TYPE_LABELS: Record<PlatformType, string> = {
  purchase: '購入',
  subscription: 'サブスクリプション',
  social_media: 'ソーシャルメディア'
};

/** 固定の表示順（購入 → サブスクリプション → ソーシャルメディア） */
export const PLATFORM_TYPE_ORDER: readonly PlatformType[] = [
  'purchase',
  'subscription',
  'social_media'
];

/** 未知の id には null を返す（multi 条件の resolveLabel 等、任意の文字列を受ける箇所向け） */
export function platformTypeLabelOf(id: string): string | null {
  return (PLATFORM_TYPE_LABELS as Record<string, string>)[id] ?? null;
}
