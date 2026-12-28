import { useContentsListScope } from '../../hooks/useContentsListScope';
import { cn } from '../../lib/utils';
import { isNewContent, type NewBadgeTarget } from '../../utils/newBadge';
import { useNewBadgeSettingReadOnly } from '../../utils/newBadgeSettingStore';

/** チップの形は ThumbnailBadges の CHIP_BASE と同じ（uppercase だけ日本語なので外す） */
const CHIP_BASE = 'rounded-sm px-1.5 py-0.5 text-[11px] font-bold leading-none';

/** on-art = 作品画像の上（テーマに追従しない固定色）/ surface = テーマの面の上 */
const TONE_CLASS = {
  'on-art':
    'bg-on-art-inverse-bg text-on-art-inverse-fg ring-1 ring-on-art-inverse-ring pointer-events-none',
  surface: 'bg-foreground text-background'
} as const;

/** Content は releaseDate が省略可なので、判定の入力より緩く受ける */
type BadgeItem = Omit<NewBadgeTarget, 'releaseDate'> & { releaseDate?: string | null };

interface Props {
  item: BadgeItem;
  tone: keyof typeof TONE_CLASS;
  /** 配置は呼び出し側の責務 */
  className?: string;
}

/**
 * 「新着」チップ。設定は読み取り専用フックで読む（取得は AppLayout が始める）。
 * 未取得・失敗（null）とゴミ箱では何も出さない。
 */
export function NewContentBadge({ item, tone, className }: Props) {
  const setting = useNewBadgeSettingReadOnly();
  const scope = useContentsListScope();
  if (!setting || scope === 'trash') return null;
  if (!isNewContent({ ...item, releaseDate: item.releaseDate ?? null }, setting, new Date()))
    return null;
  return <span className={cn(CHIP_BASE, TONE_CLASS[tone], className)}>新着</span>;
}
