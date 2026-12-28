import type { MatchSignals } from './classifyMatch';
import type { OwnedCollectedIndex } from './ownedCollectedIndex';
import type { OwnedContentIndex } from './ownedContentIndex';
import type { SelfRef } from './ownedLinks';
import type { RelatedCollected } from './relatedCollected';
import type { RelatedContents } from './relatedContents';
import type { ResolvedQuery } from './resolveQueryEntities';
import { titleInfo, type TitleInfo } from './titleCompare';

/** 候補 1 件。作品は root、単独の採録は採録 id。infos は相手の題名（本体・子・畳まれた採録） */
export interface Target {
  kind: 'root' | 'lone';
  id: number;
  infos: TitleInfo[];
  signals: MatchSignals;
}

/** 全照会で共有する、一括で引き終えた材料 */
export interface CandidateContext {
  cIdx: OwnedContentIndex;
  kIdx: OwnedCollectedIndex;
  relC: RelatedContents;
  relK: RelatedCollected;
  /** 作品のヒット（子を含む）→ root。ゴミ箱は含まない */
  rootOfHit: Map<number, number>;
  /** 採録 → 畳み込み先の root */
  fold: Map<number, number>;
}

type Flag = 'publisher' | 'creator';

/**
 * 照会 1 件の候補を集める（DB は引かない）。作品の子のヒットと畳まれた採録は root にまとめ、
 * self の root・self の採録・self の root に畳まれる採録は除く。
 */
export function collectTargets(
  q: TitleInfo,
  ent: ResolvedQuery,
  linked: Set<number>,
  self: SelfRef,
  ctx: CandidateContext
): Map<string, Target> {
  const targets = new Map<string, Target>();
  const touch = (kind: Target['kind'], id: number): Target => {
    const key = `${kind}:${id}`;
    let t = targets.get(key);
    if (!t) {
      t = { kind, id, infos: [], signals: { linked: false, publisher: false, creator: false } };
      targets.set(key, t);
    }
    return t;
  };
  const addRoot = (root: number, flag?: Flag): void => {
    if (flag) touch('root', root).signals[flag] = true;
    else touch('root', root);
  };
  const addContent = (hit: { id: number; title: string }, flag?: Flag): void => {
    const root = ctx.rootOfHit.get(hit.id);
    if (root === undefined) return;
    if (hit.id !== root) touch('root', root).infos.push(titleInfo(hit.title));
    addRoot(root, flag);
  };
  const addCollected = (id: number, flag?: Flag): void => {
    if (id === self.collectedId) return;
    const root = ctx.fold.get(id);
    const t = root === undefined ? touch('lone', id) : touch('root', root);
    const row = ctx.kIdx.byId.get(id);
    if (row) t.infos.push(row.info);
    if (flag) t.signals[flag] = true;
  };

  if (q.key !== '') {
    for (const id of ctx.cIdx.byKey.get(q.key) ?? []) addRoot(id);
    for (const id of ctx.kIdx.byKey.get(q.key) ?? []) addCollected(id);
  }
  const pid = ent.publisherId;
  if (pid !== null) {
    for (const hit of ctx.relC.byPublisher.get(pid) ?? []) addContent(hit, 'publisher');
    for (const id of ctx.relK.byPublisher.get(pid) ?? []) addCollected(id, 'publisher');
  }
  for (const c of ent.creatorIds) {
    for (const hit of ctx.relC.byCreator.get(c) ?? []) addContent(hit, 'creator');
    for (const id of ctx.relK.byCreator.get(c) ?? []) addCollected(id, 'creator');
  }
  for (const root of linked) touch('root', root).signals.linked = true;
  if (self.contentRootId !== null) targets.delete(`root:${self.contentRootId}`);
  return targets;
}
