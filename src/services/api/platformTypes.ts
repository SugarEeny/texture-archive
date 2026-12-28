import type { BillingPeriod } from '../../../server/helpers/subscriptionContracts/billingPeriod';

export type PlatformType = 'purchase' | 'subscription' | 'social_media';

export interface PlatformWithUsage {
  id: number;
  name: string;
  type: PlatformType;
  iconPath: string | null;
  /** このプラットフォームとして自動判定するドメイン（0件でも空配列） */
  domains: string[];
  /** 別名（名前の昇順。0件でも空配列）。統合したプラットフォームの旧名がここに残る */
  aliases: string[];
  /** 定額支援の請求の区切り。subscription 以外では意味を持たない（既定 rolling） */
  billingPeriod: BillingPeriod;
  /** 拡張の投函で自動作成され、人がまだ確認していない */
  provisional: boolean;
  sourceName: string | null;
  usageCount: number;
}
