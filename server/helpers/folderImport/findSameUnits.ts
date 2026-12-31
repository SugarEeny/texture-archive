import type { TaskContext } from '../backgroundTasks/taskTypes';
import { importUnitKey } from './arrangeMatches';
import type { ImportUnit } from './groupImportUnits';
import type { ImportMatch } from './matchImportUnits';
import { findSameContents, plannedReadBytes, type SameContentsMode } from './sameContents';
import { yieldToOthers } from './yieldToOthers';

/** 読まずに済む作品が続くとき、この件数ごとにほかの要求へ譲る */
const YIELD_EVERY = 100;

const toGB = (bytes: number) => (bytes / 1024 ** 3).toFixed(1);

/** 同じ作品になりうる件を集める。1 件だけの作品は入れない */
function groupComparable(units: readonly ImportUnit[], matches: readonly ImportMatch[]) {
  const groups = new Map<object | string, ImportUnit[]>();
  units.forEach((unit, i) => {
    const { kind, target } = matches[i];
    const isMatched = kind === 'id' || kind === 'title';
    const key = isMatched ? target : kind === 'waiting' ? unit.parsed.externalId : null;
    if (key === null) return;
    const list = groups.get(key);
    if (list) list.push(unit);
    else groups.set(key, [unit]);
  });
  return [...groups.values()]
    .filter((group) => group.length > 1)
    .map((group) => group.map((unit) => ({ key: importUnitKey(unit), files: unit.files })));
}

/**
 * 同じ作品になりうる件どうしで、中身が同じものを探す。
 * 採録がまだ無いもの（採録待ち）も、後で照合だけをやり直したときのために ID で比べておく。
 *
 * 1 作品で数十 GB を読むこともあるので、**作品の数だけでなく読んだ量も知らせる**
 * （作品の数だけだと、大きな作品の間ずっと止まって見える）。
 */
export async function findSameUnits(
  ctx: TaskContext,
  rootRealPath: string,
  units: readonly ImportUnit[],
  matches: readonly ImportMatch[],
  mode: SameContentsMode
): Promise<Map<string, string>> {
  const works = groupComparable(units, matches).map((members) => ({
    members,
    planned: plannedReadBytes(members, mode)
  }));
  const workCount = works.filter(({ planned }) => planned > 0).length;
  const totalBytes = works.reduce((sum, { planned }) => sum + planned, 0);
  let doneWorks = 0;
  let doneBytes = 0;
  const report = (readBytes = 0) => {
    const count = `${doneWorks.toLocaleString()} / ${workCount.toLocaleString()} 作品`;
    const read = `${toGB(doneBytes + readBytes)} / ${toGB(totalBytes)} GB`;
    ctx.setDetail(`同じ中身のファイルを探しています（${count}、${read}）`);
  };
  if (workCount > 0) {
    ctx.setSteps([{ key: 'compare', label: '同じ中身の確認', done: 0, total: workCount }]);
    report();
  }

  const same = new Map<string, string>();
  for (const [i, { members, planned }] of works.entries()) {
    if (i % YIELD_EVERY === 0) await yieldToOthers();
    if (ctx.isCanceled()) break;
    const startedAt = Date.now();
    let read = 0;
    const found = await findSameContents(rootRealPath, members, {
      mode,
      isCanceled: () => ctx.isCanceled(),
      onRead: (bytes) => {
        read += bytes;
        report(Math.min(read, planned));
      }
    });
    found.forEach((owner, key) => same.set(key, owner));
    if (planned === 0) continue;
    // 途中で違うと分かって読まなかった分も、済んだものとして進める
    doneWorks += 1;
    doneBytes += planned;
    ctx.advance('compare', Date.now() - startedAt);
    report();
  }
  return same;
}
