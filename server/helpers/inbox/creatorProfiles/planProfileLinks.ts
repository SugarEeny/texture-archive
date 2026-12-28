import { normalizeLinkUrl } from '../../urlDomain';

/**
 * クリエイターのプロフィールの外部リンクの反映計画（`docs/inbox-extension.md` §20-4）。DB に触れない純関数。
 *
 * 受け皿には「前回までに反映先へ足した（または既にあった）URL の集合」を覚えておく。
 * サイトに増えた URL だけを反映先へ足し、人が消したリンクは戻さない。
 */

export interface PlanProfileLinksInput {
  /** 今回の投函の links（正規化済み・重複なし・サイトの順） */
  incoming: readonly string[];
  /** 受け皿が覚えている反映先と URL の集合 */
  reflected: { creatorId: number | null; urls: readonly string[] };
  /** 今回の反映先 */
  targetCreatorId: number;
  /** 反映先 Creator の既存 CreatorLink */
  existing: readonly { url: string; sortOrder: number }[];
}

export interface PlanProfileLinksResult {
  toAdd: { url: string; sortOrder: number }[];
  nextReflected: string[];
}

export function planProfileLinks(input: PlanProfileLinksInput): PlanProfileLinksResult {
  const { incoming, reflected, targetCreatorId, existing } = input;

  // 対応が付け替わったときは覚えた集合を無視する（正しい相手に足すため）
  const remembered = reflected.creatorId === targetCreatorId ? reflected.urls : [];
  const rememberedSet = new Set(remembered);

  // 人が手で入れたリンクは正規化されていないことがあるので、比較時に正規化し直す
  const existingSet = new Set<string>();
  let maxSortOrder = -1;
  for (const link of existing) {
    existingSet.add(normalizeLinkUrl(link.url) ?? link.url);
    if (link.sortOrder > maxSortOrder) maxSortOrder = link.sortOrder;
  }

  const toAdd: { url: string; sortOrder: number }[] = [];
  const nextReflected = [...remembered];
  const nextSet = new Set(remembered);
  let sortOrder = maxSortOrder + 1;
  for (const url of incoming) {
    if (!rememberedSet.has(url) && !existingSet.has(url)) {
      toAdd.push({ url, sortOrder });
      sortOrder += 1;
    }
    // 既存にあった URL も覚える（人が後で消したとき戻さないため）。サイトから消えた URL は残す
    if (!nextSet.has(url)) {
      nextSet.add(url);
      nextReflected.push(url);
    }
  }
  return { toAdd, nextReflected };
}
