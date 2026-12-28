/**
 * 文字列しか出せない選択肢・一覧で、同名別人を見分けるための表示名。
 * 区別用テキストがあれば「山田太郎（声優）」、無ければ名前だけ。
 * 契約一覧の行の表示名はサーバが組み立てるので、同じ規則を `server/routes/subscriptionContractsDto.ts` にも置いている。
 */
export function creatorDisplayLabel(creator: {
  name: string;
  distinguishingText: string | null;
}): string {
  const dt = creator.distinguishingText?.trim();
  return dt ? `${creator.name}（${dt}）` : creator.name;
}
