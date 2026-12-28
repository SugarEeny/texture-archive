import { CalendarSync, MessageSquareText, ShoppingCart, type LucideIcon } from 'lucide-react';
import type { PlatformType } from '../../services/api';

export interface ContentAddKind {
  type: PlatformType;
  label: string;
  description: string;
  path: string;
  icon: LucideIcon;
}

/** 作品を追加する 3 画面。呼び名・アイコン・行き先はサイドバーの「作品追加」（sectionPageDefs）と同じ */
export const CONTENT_ADD_KINDS: readonly ContentAddKind[] = [
  {
    type: 'purchase',
    label: '買い切り',
    description: 'ストアで買った作品',
    path: '/contents/add/purchase',
    icon: ShoppingCart
  },
  {
    type: 'subscription',
    label: 'サブスクリプション',
    description: '定額支援で手に入れた作品',
    path: '/contents/add/subscription',
    icon: CalendarSync
  },
  {
    type: 'social_media',
    label: 'ソーシャルメディア',
    description: 'SNS に投稿された作品',
    path: '/contents/add/social-media',
    icon: MessageSquareText
  }
];

export function contentAddKindLabel(type: PlatformType): string {
  return CONTENT_ADD_KINDS.find((k) => k.type === type)?.label ?? type;
}
