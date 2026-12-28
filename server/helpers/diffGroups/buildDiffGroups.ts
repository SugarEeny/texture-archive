import { comparePageOrder } from './pageOrder';
import type { DiffGroup, DiffGroupPage, FamilyPage } from './types';

/**
 * 差分候補ペア（後段で isDiffPair が true になったもの）を推移的に束ね、
 * 差分グループを作る。a-b・b-c が両方差分なら a/b/c は 1 つのグループになる
 * （union-find）。1 ページだけの集合はグループとして出さない。
 *
 * 純粋関数。`pages` / `diffPairs` は変更しない。
 */
export function buildDiffGroups(
  pages: readonly FamilyPage[],
  diffPairs: readonly { a: number; b: number }[]
): DiffGroup[] {
  const parent = pages.map((_, i) => i);
  const find = (x: number): number => {
    let root = x;
    while (parent[root] !== root) root = parent[root];
    // 経路圧縮
    let cur = x;
    while (parent[cur] !== root) {
      const next = parent[cur];
      parent[cur] = root;
      cur = next;
    }
    return root;
  };

  for (const { a, b } of diffPairs) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  }

  const membersByRoot = new Map<number, number[]>();
  for (let i = 0; i < pages.length; i++) {
    const root = find(i);
    const members = membersByRoot.get(root);
    if (members) members.push(i);
    else membersByRoot.set(root, [i]);
  }

  const groups: DiffGroup[] = [];
  for (const members of membersByRoot.values()) {
    if (members.length < 2) continue;
    const groupPages = members.map((i) => toDiffGroupPage(pages[i])).sort(comparePageOrder);
    groups.push({ groupNo: -1, pages: groupPages });
  }

  groups.sort((x, y) => comparePageOrder(x.pages[0], y.pages[0]));
  groups.forEach((g, i) => {
    g.groupNo = i;
  });

  return groups;
}

function toDiffGroupPage(page: FamilyPage): DiffGroupPage {
  return {
    contentId: page.contentId,
    fileIndex: page.fileIndex,
    entryIndex: page.entryIndex,
    memberIndex: page.memberIndex,
    filePath: page.filePath,
    fileName: page.fileName
  };
}
