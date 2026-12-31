// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { createDb } from '../prismaClient';
import { BackgroundTaskRegistry } from '../backgroundTasks/taskRegistry';
import type { TaskContext, TaskSnapshot } from '../backgroundTasks/taskTypes';
import { closeInterruptedFolderImports, runImportRematch, runImportScan } from './runImportScan';

// content / 採録 / 走査を無条件 deleteMany するため専用 numbered DB（test285）
const db = createDb(`file:${path.resolve(__dirname, '../../../prisma/test285.db')}`);
let importDir: string;
let siteId: number;

beforeEach(async () => {
  importDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ta-import-scan-')));
  await db.folderImportScan.deleteMany();
  await db.folderImportRun.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
  await db.contentType.upsert({
    where: { id: 'image' },
    create: { id: 'image', name: '画像' },
    update: {}
  });
  siteId = (await db.platform.create({ data: { name: 'サイト', type: 'purchase' } })).id;
});
afterEach(() => {
  fs.rmSync(importDir, { recursive: true, force: true });
});
afterAll(async () => {
  await db.$disconnect();
});

function put(relPath: string, body = 'x') {
  const abs = path.join(importDir, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body);
}
const collect = (externalId: string, title: string) =>
  db.collectedMetadata.create({
    data: {
      platformId: siteId,
      externalId,
      title,
      url: 'https://example.com/',
      payload: '{}',
      moduleVersion: 1,
      collectedAt: new Date()
    }
  });
const createScan = (over: object = {}) =>
  db.folderImportScan.create({
    data: {
      rootPath: '絵',
      contentTypeId: 'image',
      route: 'purchase',
      platformId: siteId,
      unit: 'id',
      status: 'scanning',
      ...over
    }
  });
const itemsOf = (scanId: number) =>
  db.folderImportItem.findMany({ where: { scanId }, orderBy: { unitKey: 'asc' } });

/** 本物の登録簿で走らせて、終わった状態を返す */
async function runTask(run: (ctx: TaskContext) => Promise<string>): Promise<TaskSnapshot> {
  const registry = new BackgroundTaskRegistry();
  await new Promise<void>((resolve) => {
    registry.start({ id: 't', label: 't' }, (ctx) => run(ctx).finally(resolve));
  });
  // 状態の書き戻しは run の後のマイクロタスクで済む
  await new Promise((resolve) => setImmediate(resolve));
  return registry.list()[0];
}
const scan = (scanId: number) =>
  runTask((ctx) => runImportScan(ctx, db, { rootRealPath: importDir, scanId }));

describe('runImportScan', () => {
  it('プラットフォームを選んでいなければ、番号付きの名前も題名で照合する（やり直しでも同じ）', async () => {
    const c = await collect('98765432', '星屑の図書館');
    put('絵/98765432_星屑の図書館.jpg');
    const { id } = await createScan({ platformId: null });
    await scan(id);
    const expected = { matchKind: 'title', targetCollectedId: c.id, decision: 'none' };
    expect((await itemsOf(id))[0]).toMatchObject(expected);
    await runTask((ctx) => runImportRematch(ctx, db));
    expect((await itemsOf(id))[0]).toMatchObject(expected);
  });

  it('候補を保存し、ID が一致したものだけを最初から取り込みの対象にする', async () => {
    const c = await collect('98765432', '星屑の図書館');
    await collect('55556666', '夜空');
    put('絵/98765432_p0.jpg', 'abc');
    put('絵/98765432_p1.jpg', 'abc');
    put('絵/11112222.jpg');
    put('絵/夜空.jpg');
    put('絵/.DS_Store');
    const { id } = await createScan();

    expect((await scan(id)).status).toBe('succeeded');
    const items = await itemsOf(id);
    expect(items.map((i) => [i.unitKey, i.matchKind, i.decision])).toEqual([
      ['11112222', 'waiting', 'none'],
      ['98765432', 'id', 'target'],
      ['夜空.jpg', 'title', 'none']
    ]);
    expect(items[1]).toMatchObject({
      sourcePath: '絵',
      fileCount: 2,
      totalBytes: 6n,
      externalId: '98765432',
      targetCollectedId: c.id,
      state: 'idle'
    });
    const saved = await db.folderImportScan.findUniqueOrThrow({ where: { id } });
    expect(saved).toMatchObject({ status: 'ready', fileCount: 4, totalBytes: 8n });
    expect(saved.ignoredFileCount).toBe(1);
    expect(saved.scannedAt).not.toBeNull();
  });

  it('結果を保存している間も、ほかの要求に譲りながら件数を出す（やり直しでも同じ）', async () => {
    for (let i = 0; i < 450; i += 1) put(`絵/${10000000 + i}.jpg`);
    const { id } = await createScan();
    let turns = 0;
    let timer = setImmediate(function count() {
      turns += 1;
      timer = setImmediate(count);
    });
    const watch = async (run: (ctx: TaskContext) => Promise<string>) => {
      const saving: { detail: string; turns: number }[] = [];
      let steps: unknown[] = [];
      await runTask((ctx) =>
        run({
          ...ctx,
          setSteps: (next) => (steps = next),
          setDetail: (detail) => {
            if (detail?.includes('保存')) saving.push({ detail, turns });
          }
        })
      );
      expect(saving.map(({ detail }) => detail)).toEqual([
        '結果を保存しています（0 / 450 件）',
        '結果を保存しています（200 / 450 件）',
        '結果を保存しています（400 / 450 件）',
        '結果を保存しています（450 / 450 件）'
      ]);
      // 書き終えるたびに譲る（始まりの 0 件と最初の 200 件の間には無い）
      const passed = saving.slice(1).map((row) => row.turns);
      expect(new Set(passed).size).toBe(passed.length);
      // 前の段階の 100% を残さない
      expect(steps).toEqual([]);
    };
    try {
      await watch((ctx) => runImportScan(ctx, db, { rootRealPath: importDir, scanId: id }));
      await watch((ctx) => runImportRematch(ctx, db));
      expect(await db.folderImportItem.count({ where: { scanId: id } })).toBe(450);
    } finally {
      clearImmediate(timer);
    }
  });

  it('走査し直すと、増えた分を足して無くなった分を消し、取り込み済みと人の決定は残す', async () => {
    for (const name of ['11111111', '22222222', '33333333']) put(`絵/${name}.jpg`);
    const { id } = await createScan();
    await scan(id);
    const [first, second] = await itemsOf(id);
    await db.folderImportItem.update({ where: { id: first.id }, data: { state: 'done' } });
    await db.folderImportItem.update({
      where: { id: second.id },
      data: { decision: 'new', decidedByUser: true, newTitle: '付けた題名' }
    });

    // 取り込み済みのものは、元を消した後でも記録を残す
    fs.rmSync(path.join(importDir, '絵/11111111.jpg'));
    fs.rmSync(path.join(importDir, '絵/33333333.jpg'));
    put('絵/22222222_p1.jpg');
    put('絵/44444444.jpg');
    await scan(id);

    const items = await itemsOf(id);
    expect(items.map((i) => [i.unitKey, i.state, i.decision, i.fileCount])).toEqual([
      ['11111111', 'done', 'none', 1],
      ['22222222', 'idle', 'new', 2],
      ['44444444', 'idle', 'none', 1]
    ]);
    expect(items[1]).toMatchObject({ id: second.id, newTitle: '付けた題名' });
  });

  it('中止したら前の結果を残し、走査は終わっていないと分かるようにする', async () => {
    put('絵/11111111.jpg');
    const { id } = await createScan();
    await scan(id);
    put('絵/22222222.jpg');
    await runTask((ctx) =>
      runImportScan({ ...ctx, isCanceled: () => true }, db, { rootRealPath: importDir, scanId: id })
    );
    expect(await itemsOf(id)).toHaveLength(1);
    expect(await db.folderImportScan.findUnique({ where: { id } })).toMatchObject({
      status: 'failed',
      errorMessage: '中止しました'
    });
  });

  // 同じファイルが 2 件になり、別々の作品として 2 回取り込まれるのを防ぐ
  it('入れ子のフォルダは細かい方の走査だけが持つ。取り込み済みの記録は外側にも残す', async () => {
    put('絵/11111111.jpg');
    put('絵/まとめ/22222222.jpg');
    put('絵/まとめ/33333333.jpg');
    put('絵/まとめ2/44444444.jpg');
    const outer = await createScan();
    await scan(outer.id);
    await db.folderImportItem.updateMany({
      where: { unitKey: '22222222' },
      data: { state: 'done' }
    });
    const inner = await createScan({ rootPath: '絵/まとめ' });
    await scan(inner.id);
    const keys = async (scanId: number) => (await itemsOf(scanId)).map((i) => i.unitKey);
    expect(await keys(outer.id)).toEqual(['11111111', '22222222', '44444444']);
    expect(await keys(inner.id)).toEqual(['22222222', '33333333']);

    await scan(outer.id);
    expect(await keys(outer.id)).toEqual(['11111111', '22222222', '44444444']);
  });

  it('フォルダが無くなっていれば、理由を残して失敗にする', async () => {
    const { id } = await createScan();
    expect((await scan(id)).status).toBe('failed');
    const saved = await db.folderImportScan.findUniqueOrThrow({ where: { id } });
    expect(saved.status).toBe('failed');
    expect(saved.errorMessage).toMatch(/見つかりません/);
  });
});

/** [件の場所, 役割, バリアントの名前, 本体の場所, 決定] */
async function worksOf(scanId: number) {
  const rows = await db.folderImportItem.findMany({
    where: { scanId },
    include: { lead: true },
    orderBy: [{ sourcePath: 'asc' }, { unitKey: 'asc' }]
  });
  const placeOf = (row: { sourcePath: string; unitKey: string }) =>
    `${row.sourcePath}/${row.unitKey}`;
  return rows.map((row) => [
    placeOf(row),
    row.role,
    row.variantLabel,
    row.lead && placeOf(row.lead),
    row.decision
  ]);
}

describe('同じ作品に当たった件をまとめる', () => {
  beforeEach(async () => {
    await collect('98765432', '夜空の散歩');
  });

  it('別のフォルダに番号が続いていれば 1 作品のページにまとめ、最初から対象にする', async () => {
    put('絵/a/98765432_p2.jpg', 'c');
    put('絵/b/98765432_p0.jpg', 'a');
    put('絵/b/98765432_p1.jpg', 'b');
    const { id } = await createScan();
    await scan(id);
    const expected = [
      ['絵/a/98765432', 'page', null, '絵/b/98765432', 'none'],
      ['絵/b/98765432', null, null, null, 'target']
    ];
    expect(await worksOf(id)).toEqual(expected);
    await runTask((ctx) => runImportRematch(ctx, db));
    expect(await worksOf(id)).toEqual(expected);
  });

  it('番号が重なればバリアントの案にし、理由を付けて対象から外しておく', async () => {
    put('絵/作者A/98765432_p0.png', 'png-0');
    put('絵/作者A/98765432_p1.png', 'png-1');
    put('絵/作者A/98765432_文字なし.png', 'none');
    put('絵/整理済み/98765432_p0.jpg', 'jpg');
    const { id } = await createScan();
    await scan(id);
    expect(await worksOf(id)).toEqual([
      ['絵/作者A/98765432', null, null, null, 'none'],
      ['絵/作者A/98765432_文字なし', 'variant', '文字なし', '絵/作者A/98765432', 'none'],
      ['絵/整理済み/98765432', 'variant', '整理済み', '絵/作者A/98765432', 'none']
    ]);
    const lead = await db.folderImportItem.findFirstOrThrow({
      where: { scanId: id, leadId: null }
    });
    expect(lead.reviewReason).toMatch(/番号が重なるため/);
  });

  it('中身が同じファイルは 1 つだけにして、最初から対象にする', async () => {
    put('絵/a/98765432_p0.jpg', 'same-0');
    put('絵/a/98765432_p1.jpg', 'same-1');
    put('絵/b/98765432_p0.jpg', 'same-0');
    put('絵/c/98765432_p0.jpg', 'diff-0');
    const { id } = await createScan();
    await scan(id);
    expect((await worksOf(id)).map((w) => w[1])).toEqual([null, 'same', 'variant']);
    fs.rmSync(path.join(importDir, '絵/c'), { recursive: true });
    await scan(id);
    expect((await worksOf(id)).map((w) => [w[1], w[4]])).toEqual([
      [null, 'target'],
      ['same', 'none']
    ]);
  });

  it('比べ方は、スキャンの設定に従う（既定は先頭と末尾だけ）', async () => {
    const body = (mark: string) => `${'x'.repeat(100_000)}${mark}${'x'.repeat(100_000)}`;
    put('絵/a/98765432_p0.jpg', body('1'));
    put('絵/b/98765432_p0.jpg', body('2'));
    const { id } = await createScan();
    await scan(id);
    expect((await worksOf(id)).map((w) => w[1])).toEqual([null, 'same']);
    await db.folderImportScan.update({ where: { id }, data: { compareMode: 'full' } });
    await scan(id);
    expect((await worksOf(id)).map((w) => w[1])).toEqual([null, 'variant']);
  });

  it('題名が一致したものもまとめるが、最初から対象にはしない', async () => {
    put('絵/a/夜空の散歩/1.jpg', 'a1');
    put('絵/a/夜空の散歩/2.jpg', 'a2');
    put('絵/b/夜空の散歩/1.jpg', 'b1');
    const { id } = await createScan({ unit: 'folder' });
    await scan(id);
    expect(await worksOf(id)).toEqual([
      ['絵/a/夜空の散歩/', null, null, null, 'none'],
      ['絵/b/夜空の散歩/', 'variant', 'b', '絵/a/夜空の散歩/', 'none']
    ]);
  });

  it('人が確定した構成は、同じ顔ぶれの間は変えない。増えたら案を作り直して確認に戻す', async () => {
    put('絵/a/98765432_p0.png', 'png');
    put('絵/b/98765432_p0.jpg', 'j');
    const { id } = await createScan();
    await scan(id);
    const [a, b] = await db.folderImportItem.findMany({
      where: { scanId: id },
      orderBy: { sourcePath: 'asc' }
    });
    // 本体を入れ替え、名前を付けて確定した
    await db.folderImportItem.update({
      where: { id: b.id },
      data: {
        leadId: null,
        role: null,
        variantLabel: null,
        decision: 'target',
        decidedByUser: true
      }
    });
    await db.folderImportItem.update({
      where: { id: a.id },
      data: { leadId: b.id, role: 'variant', variantLabel: '元の絵' }
    });
    const confirmed = [
      ['絵/a/98765432', 'variant', '元の絵', '絵/b/98765432', 'none'],
      ['絵/b/98765432', null, null, null, 'target']
    ];
    await runTask((ctx) => runImportRematch(ctx, db));
    expect(await worksOf(id)).toEqual(confirmed);
    await scan(id);
    expect(await worksOf(id)).toEqual(confirmed);

    put('絵/c/98765432_p0.webp', 'webp!!');
    await scan(id);
    expect((await worksOf(id)).map((w) => w[4])).toEqual(['none', 'none', 'none']);
    expect((await worksOf(id)).filter((w) => w[1] === 'variant')).toHaveLength(2);
  });

  it('確定した作品のファイルが減ったときも、確認に戻す', async () => {
    put('絵/a/98765432_p0.png', 'png');
    put('絵/b/98765432_p0.jpg', 'j');
    put('絵/c/98765432_p0.webp', 'webp!!');
    const { id } = await createScan();
    await scan(id);
    await db.folderImportItem.updateMany({
      where: { leadId: null },
      data: { decision: 'target', decidedByUser: true }
    });
    fs.rmSync(path.join(importDir, '絵/b'), { recursive: true });
    await scan(id);
    expect((await worksOf(id)).map((w) => w[4])).toEqual(['none', 'none']);
  });

  it('人が対象から外した作品は、仲間が増えても対象に戻さない', async () => {
    put('絵/a/98765432_p0.png', 'a');
    const { id } = await createScan();
    await scan(id);
    await db.folderImportItem.updateMany({ data: { decision: 'none', decidedByUser: true } });
    put('絵/b/98765432_p1.png', 'b');
    await scan(id);
    await scan(id);
    expect((await worksOf(id)).map((w) => [w[1], w[4]])).toEqual([
      [null, 'none'],
      ['page', 'none']
    ]);
  });

  it('人が飛ばした件・取り込みの途中の件は、まとめ直さない', async () => {
    put('絵/a/98765432_p0.png', 'png');
    const { id } = await createScan();
    await scan(id);
    await db.folderImportItem.updateMany({ data: { decision: 'skip', decidedByUser: true } });
    put('絵/b/98765432_p0.jpg', 'j');
    await scan(id);
    expect((await worksOf(id)).map((w) => [w[1], w[4]])).toEqual([
      [null, 'skip'],
      [null, 'target']
    ]);
  });

  /** 本体を確定する。`roles` は、本体のほかの件の役割（場所の順） */
  async function confirmWork(scanId: number, ...roles: string[]) {
    const data = { decision: 'target', decidedByUser: true };
    await db.folderImportItem.updateMany({ where: { scanId, leadId: null }, data });
    const members = await db.folderImportItem.findMany({
      where: { scanId, leadId: { not: null } },
      orderBy: { sourcePath: 'asc' }
    });
    for (const [i, role] of roles.entries()) {
      await db.folderImportItem.update({ where: { id: members[i].id }, data: { role } });
    }
  }
  const leadOf = (scanId: number) =>
    db.folderImportItem.findFirstOrThrow({ where: { scanId, leadId: null } });

  it('「取り込まない」にした件は、続きが増えても黙って対象に戻さない', async () => {
    put('絵/a/98765432_p0.png', 'a0');
    put('絵/b/98765432_p1.png', 'b1');
    const { id } = await createScan();
    await scan(id);
    await confirmWork(id, 'excluded');
    put('絵/c/98765432_p2.png', 'c2');
    await scan(id);
    expect(await leadOf(id)).toMatchObject({
      decision: 'none',
      reviewReason: expect.stringMatching(/取り込まないことにした/)
    });
    await scan(id);
    expect((await leadOf(id)).decision).toBe('none');
  });

  it('本体のファイルが消えて「取り込まない」件だけが残っても、対象にしない', async () => {
    put('絵/a/98765432_p0.png', 'a0');
    put('絵/b/98765432_p1.png', 'b1');
    const { id } = await createScan();
    await scan(id);
    await confirmWork(id, 'excluded');
    fs.rmSync(path.join(importDir, '絵/a'), { recursive: true });
    await scan(id);
    await scan(id);
    expect(await worksOf(id)).toEqual([['絵/b/98765432', null, null, null, 'none']]);
  });

  it('確定した後にファイルが足されたら、顔ぶれが同じでも確認に戻す', async () => {
    put('絵/a/98765432_p0.png', 'png');
    put('絵/a/98765432_p1.png', 'png1');
    put('絵/b/98765432_p0.jpg', 'j');
    const { id } = await createScan();
    await scan(id);
    await confirmWork(id);
    put('絵/b/98765432_p1.jpg', 'j1');
    await scan(id);
    expect((await worksOf(id)).map((w) => [w[1], w[4]])).toEqual([
      [null, 'none'],
      ['variant', 'none']
    ]);
  });

  it('確定した作品が 1 件だけになったら、理由を付けて確認に戻す', async () => {
    put('絵/a/98765432_p0.png', 'png');
    put('絵/b/98765432_p0.jpg', 'j');
    const { id } = await createScan();
    await scan(id);
    await confirmWork(id);
    fs.rmSync(path.join(importDir, '絵/b'), { recursive: true });
    await scan(id);
    expect(await leadOf(id)).toMatchObject({
      decision: 'none',
      reviewReason: expect.stringMatching(/変わりました/)
    });
    await scan(id);
    expect((await leadOf(id)).decision).toBe('none');
  });

  it('別の作品を選んで確定した構成も、ファイルが変われば確認に戻す', async () => {
    const other = await collect('11112222', '海辺');
    put('絵/a/98765432_p0.png', 'png');
    put('絵/b/98765432_p0.jpg', 'j');
    const { id } = await createScan();
    await scan(id);
    await confirmWork(id);
    await db.folderImportItem.updateMany({
      where: { leadId: null },
      data: { targetCollectedId: other.id }
    });
    await scan(id);
    expect((await leadOf(id)).decision).toBe('target');
    put('絵/b/98765432_p1.jpg', 'j1');
    await scan(id);
    expect(await leadOf(id)).toMatchObject({ decision: 'none', targetCollectedId: other.id });
  });

  it('取り込みの途中の作品に続きが見つかっても、続きだけを対象にしない', async () => {
    put('絵/a/98765432_p0.png', 'a0');
    const { id } = await createScan();
    await scan(id);
    await db.folderImportItem.updateMany({ data: { state: 'queued' } });
    put('絵/b/98765432_p1.png', 'b1');
    await scan(id);
    const [a, b] = await itemsOf(id);
    expect([a, b].map((i) => [i.state, i.decision])).toEqual([
      ['queued', 'target'],
      ['idle', 'none']
    ]);
    expect(b.reviewReason).toMatch(/ほかにもあります/);
  });

  it('失敗した件をまとめ直したら、前の失敗の印を消す', async () => {
    put('絵/a/98765432_p0.png', 'a0');
    put('絵/b/98765432_p1.png', 'b1');
    const { id } = await createScan();
    await scan(id);
    await db.folderImportItem.updateMany({ data: { state: 'failed', errorMessage: 'x' } });
    await runTask((ctx) => runImportRematch(ctx, db));
    const items = await itemsOf(id);
    expect(items.map((i) => [i.state, i.errorMessage])).toEqual([
      ['idle', null],
      ['idle', null]
    ]);
  });

  it('記号を挟む ID の連番は、採録が後から届いても 1 作品のページになる', async () => {
    put('絵/ab-0001_p0.jpg', 'a');
    put('絵/ab-0001_p1.jpg', 'b');
    const { id } = await createScan();
    await scan(id);
    await collect('AB-0001', '海辺');
    await runTask((ctx) => runImportRematch(ctx, db));
    expect((await worksOf(id)).map((w) => [w[1], w[4]])).toEqual([
      [null, 'target'],
      ['page', 'none']
    ]);
  });
});

describe('runImportRematch', () => {
  it('ファイルを読まずに照合だけやり直し、後から届いた採録に当てる', async () => {
    put('絵/98765432.jpg');
    put('絵/ab-0001.jpg');
    const { id } = await createScan();
    await scan(id);
    expect((await itemsOf(id)).map((i) => i.matchKind)).toEqual(['waiting', 'none']);

    const c = await collect('98765432', '星屑の図書館');
    // 記号を挟む ID は、採録が届いて初めて ID と分かる
    await collect('AB-0001', '夜空');
    fs.rmSync(path.join(importDir, '絵'), { recursive: true });
    await runTask((ctx) => runImportRematch(ctx, db));

    const items = await itemsOf(id);
    expect(items.map((i) => [i.matchKind, i.decision, i.externalId])).toEqual([
      ['id', 'target', '98765432'],
      ['id', 'target', 'AB-0001']
    ]);
    expect(items[0].targetCollectedId).toBe(c.id);
  });

  it('人が選んだ相手と「飛ばす」は変えない', async () => {
    put('絵/98765432.jpg');
    put('絵/11112222.jpg');
    const chosen = await collect('77778888', '人が選んだ相手');
    const { id } = await createScan();
    await scan(id);
    const [a, b] = await itemsOf(id);
    await db.folderImportItem.update({
      where: { id: a.id },
      data: { decision: 'skip', decidedByUser: true }
    });
    await db.folderImportItem.update({
      where: { id: b.id },
      data: { decision: 'target', decidedByUser: true, targetCollectedId: chosen.id }
    });
    await collect('98765432', '後から届いた採録');
    await collect('11112222', '後から届いた採録 2');
    await runTask((ctx) => runImportRematch(ctx, db));

    const items = await itemsOf(id);
    expect(items[0].decision).toBe('skip');
    expect(items[1]).toMatchObject({ decision: 'target', targetCollectedId: chosen.id });
  });
});

describe('closeInterruptedFolderImports', () => {
  it('前のプロセスで途切れた走査と取り込みを、続きから始められる状態に戻す', async () => {
    const run = await db.folderImportRun.create({ data: { status: 'running' } });
    const { id } = await createScan();
    const item = (unitKey: string, state: string) =>
      db.folderImportItem.create({
        data: {
          scanId: id,
          sourcePath: '絵',
          unitKey,
          searchText: '',
          fileCount: 1,
          totalBytes: 1n,
          manifestHash: '',
          parsed: '{}',
          matchKind: 'id',
          runId: run.id,
          state
        }
      });
    await item('1', 'running');
    await item('2', 'done');

    expect(await closeInterruptedFolderImports(db)).toEqual({ scans: 1, runs: 1 });
    expect((await itemsOf(id)).map((i) => i.state)).toEqual(['queued', 'done']);
    expect(await db.folderImportRun.findFirst()).toMatchObject({ status: 'interrupted' });
    expect(await db.folderImportScan.findFirst()).toMatchObject({ status: 'failed' });
  });
});
