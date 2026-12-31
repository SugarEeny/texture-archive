// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import type { TaskContext, TaskStep } from '../backgroundTasks/taskTypes';
import { findSameUnits } from './findSameUnits';
import { groupImportUnits } from './groupImportUnits';
import type { ImportMatch } from './matchImportUnits';
import { scanImportFiles } from './scanImportFiles';

let root: string;
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ta-same-units-')));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

function put(relPath: string, body: Buffer | string) {
  const abs = path.join(root, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body);
}
const MB = 1024 * 1024;

/** 進捗の口に渡されたものを、順に記録する */
function recorder(isCanceled = () => false) {
  const details: string[] = [];
  const log = { steps: [] as TaskStep[], advanced: 0, details };
  const ctx = {
    setSteps: (steps: TaskStep[]) => (log.steps = steps),
    setDetail: (detail: string) => details.push(detail),
    advance: () => (log.advanced += 1),
    isCanceled
  } as unknown as TaskContext;
  return { ctx, log };
}
/** ファイル名の ID が同じものを、同じ採録に一致したことにする */
async function run(ctx: TaskContext) {
  const { files } = await scanImportFiles(root, '');
  const options = { unit: 'id', contentTypeId: 'image', resolveKnownId: () => null } as const;
  const { units } = groupImportUnits(files, options);
  const matches = units.map(({ parsed }): ImportMatch => ({
    kind: parsed.externalId === null ? 'none' : 'waiting',
    target: null,
    candidates: [],
    reviewReason: null
  }));
  return findSameUnits(ctx, root, units, matches, 'full');
}

describe('findSameUnits', () => {
  it('読む必要のある作品だけを数え、読んだ量を途中でも知らせる', async () => {
    const body = Buffer.alloc(60 * MB, 1);
    put('a/98765432_p0.png', body);
    put('b/98765432_p0.png', body);
    // 大きさが違うので読まない
    put('a/11112222_p0.png', 'x');
    put('b/11112222_p0.png', 'xx');
    // 1 か所だけ
    put('a/33334444_p0.png', 'x');
    const { ctx, log } = recorder();
    expect([...(await run(ctx)).values()]).toEqual(['a\u000098765432']);

    expect(log.steps).toEqual([{ key: 'compare', label: '同じ中身の確認', done: 0, total: 1 }]);
    expect(log.advanced).toBe(1);
    expect(log.details[0]).toBe('同じ中身のファイルを探しています（0 / 1 作品、0.0 / 0.1 GB）');
    expect(log.details).toContain('同じ中身のファイルを探しています（0 / 1 作品、0.1 / 0.1 GB）');
    expect(log.details.at(-1)).toBe('同じ中身のファイルを探しています（1 / 1 作品、0.1 / 0.1 GB）');
  });

  it('読む必要が無ければ、進捗を変えない', async () => {
    put('a/98765432_p0.png', 'x');
    put('b/98765432_p0.png', 'xx');
    const { ctx, log } = recorder();
    expect((await run(ctx)).size).toBe(0);
    expect(log).toEqual({ steps: [], advanced: 0, details: [] });
  });

  it('中止したら、残りの作品は比べない', async () => {
    for (const id of ['98765432', '11112222']) {
      put(`a/${id}_p0.png`, 'xx');
      put(`b/${id}_p0.png`, 'xx');
    }
    const { ctx, log } = recorder(() => log.advanced > 0);
    expect((await run(ctx)).size).toBe(1);
  });
});
