/**
 * 責務: クリエイター / パブリッシャー詳細ヘッダーの補足行（名前の下の 1 行）を組み立てる純粋関数
 * 利用元: PeopleDetailIdentity
 */

export interface PeopleSublineInput {
  distinguishingText?: string | null;
  totalCount: number;
  /** 別名（統合で引き継いだ旧名など）。空なら出さない */
  aliases?: string[];
}

/** 例: 「漫画家・作品42件・別名 宮子 / Miyako」。区別用テキスト・別名が無ければその項目ごと省く */
export function formatPeopleSubline({
  distinguishingText,
  totalCount,
  aliases = []
}: PeopleSublineInput): string {
  const parts: string[] = [];
  const label = distinguishingText?.trim();
  if (label) parts.push(label);
  parts.push(`作品${totalCount}件`);
  if (aliases.length > 0) parts.push(`別名 ${aliases.join(' / ')}`);
  return parts.join('・');
}
