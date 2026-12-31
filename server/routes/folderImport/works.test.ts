// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../../test/createTestApp';
import { errorHandler } from '../../middleware/errorHandler';
import { stubAuth } from '../../test/stubAuth';
import { BackgroundTaskRegistry } from '../../helpers/backgroundTasks/taskRegistry';
import { VARIANT_REASONS } from '../../helpers/folderImport/arrangeWork';
import {
  FOLDER_IMPORT_TASK_ID,
  FOLDER_IMPORT_TASK_LABELS
} from '../../helpers/folderImport/importDtoTypes';
import { createFolderImportRouter } from './index';

// 採録・走査を無条件 deleteMany するため専用 numbered DB（test293）
const db = createTestDb('test293.db');
const registry = new BackgroundTaskRegistry();
const app = express();
app.use(express.json());
app.use(stubAuth());
app.use(
  '/api',
  createFolderImportRouter({
    db,
    dataDir: '/nonexistent-data',
    importDir: '/nonexistent',
    registry
  })
);
app.use(errorHandler);

const [OVERLAP] = VARIANT_REASONS;
let scanId: number;
let collectedId: number;

beforeEach(async () => {
  await db.folderImportScan.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
  await db.contentType.upsert({
    where: { id: 'image' },
    create: { id: 'image', name: '画像' },
    update: {}
  });
  const { id: platformId } = await db.platform.create({
    data: { name: 'サイト', type: 'purchase' }
  });
  const settings = { rootPath: '絵', contentTypeId: 'image', route: 'purchase', unit: 'id' };
  scanId = (
    await db.folderImportScan.create({ data: { ...settings, platformId, status: 'ready' } })
  ).id;
  collectedId = (
    await db.collectedMetadata.create({
      data: {
        platformId,
        externalId: '98765432',
        title: '夜空の散歩',
        url: 'https://example.com/',
        payload: '{}',
        moduleVersion: 1,
        collectedAt: new Date()
      }
    })
  ).id;
});
afterAll(async () => {
  await db.$disconnect();
});

const PARSED = {
  parsed: {
    externalId: '98765432',
    idSource: 'known',
    ambiguousId: false,
    page: 0,
    title: null,
    titleCandidates: []
  },
  blocked: null,
  hasNestedFiles: false,
  pageRanges: [[0, 1]]
};
const item = (sourcePath: string, over: object = {}) =>
  db.folderImportItem.create({
    data: {
      scanId,
      sourcePath,
      unitKey: '98765432',
      searchText: `${sourcePath}\n98765432`,
      fileCount: 2,
      totalBytes: 10n,
      manifestHash: '',
      parsed: JSON.stringify(PARSED),
      matchKind: 'id',
      targetCollectedId: collectedId,
      ...over
    }
  });
/** 本体 + バリアント + 同じ中身の、まだ確定していない作品 */
async function proposal(folder = '絵', over: object = {}) {
  const lead = await item(`${folder}/a`, { reviewReason: OVERLAP, ...over });
  const join = { leadId: lead.id, ...over };
  const variant = await item(`${folder}/b`, { ...join, role: 'variant', variantLabel: 'b' });
  const same = await item(`${folder}/c`, { ...join, role: 'same' });
  return { lead, variant, same };
}
const get = (query = '') => request(app).get(`/api/folder-import/items?${query}`);
const post = (url: string, body: object) =>
  request(app).post(`/api/folder-import/${url}`).send(body);
const row = (id: number) => db.folderImportItem.findUniqueOrThrow({ where: { id } });

describe('GET /folder-import/items - 1 作品にまとめた件', () => {
  it('作品ごとに 1 行にし、本体・バリアント・取り込まない件の内訳を付ける', async () => {
    const { lead, variant, same } = await proposal();
    const single = await item('絵/z');
    const { body } = await get();
    expect(body.items.map((i: { id: number }) => i.id)).toEqual([lead.id, single.id]);
    expect(body.items[0].work).toMatchObject([
      { id: lead.id, role: 'main', sourcePath: '絵/a', fileCount: 2, pageRanges: [[0, 1]] },
      { id: variant.id, role: 'variant', variantLabel: 'b' },
      { id: same.id, role: 'same', variantLabel: null }
    ]);
    expect(body.items[1].work).toEqual([]);
    expect(body).toMatchObject({ total: 2, byKind: { all: 2, id: 2 } });
    expect(body.proposals).toEqual({ id: 1, title: 0 });
  });

  it('まとめた側のフォルダ名でも、作品が見つかる', async () => {
    const { lead } = await proposal();
    const { body } = await get(`q=${encodeURIComponent('絵/b')}`);
    expect(body.items.map((i: { id: number }) => i.id)).toEqual([lead.id]);
  });

  it('走査ごとの件数も、作品の数で数える', async () => {
    await proposal();
    const { body } = await request(app).get('/api/folder-import/status');
    expect(body.scans[0]).toMatchObject({ itemCount: 1, selectedCount: 0 });
  });
});

describe('まとめた件の決定', () => {
  it('本体を対象にすればよく、まとめた件だけを単独では変えられない', async () => {
    const { lead, variant } = await proposal();
    const res = await post('items/decide', { ids: [lead.id, variant.id], decision: 'target' });
    expect(res.body).toEqual({ changed: 1 });
    expect((await row(variant.id)).decision).toBe('none');
  });
});

describe('POST /folder-import/items/:id/arrangement', () => {
  const arrange = (id: number, members: object[]) => post(`items/${id}/arrangement`, { members });

  it('本体を入れ替え、名前を直して確定する。相手は新しい本体へ引き継ぐ', async () => {
    const { lead, variant, same } = await proposal();
    const res = await arrange(lead.id, [
      { id: lead.id, role: 'variant', label: ' 元の絵 ' },
      { id: variant.id, role: 'main' },
      { id: same.id, role: 'excluded' }
    ]);
    expect(res.status).toBe(200);
    expect(res.body.item).toMatchObject({
      id: variant.id,
      decision: 'target',
      decidedByUser: true,
      target: { collectedId, title: '夜空の散歩' }
    });
    expect(await row(variant.id)).toMatchObject({ leadId: null, role: null, variantLabel: null });
    expect(await row(lead.id)).toMatchObject({
      leadId: variant.id,
      role: 'variant',
      variantLabel: '元の絵',
      decision: 'none'
    });
    // 中身が同じという判定は、確定しても残す
    expect(await row(same.id)).toMatchObject({ leadId: variant.id, role: 'same' });
  });

  it('続きのページ・取り込まない、に変えられる', async () => {
    const { lead, variant, same } = await proposal();
    await arrange(lead.id, [
      { id: lead.id, role: 'main' },
      { id: variant.id, role: 'excluded' },
      { id: same.id, role: 'page' }
    ]);
    expect(await row(variant.id)).toMatchObject({ role: 'excluded', variantLabel: null });
    expect(await row(same.id)).toMatchObject({ role: 'page', leadId: lead.id });
  });

  it('本体が 1 つでない・バリアントの名前が無いなら 400', async () => {
    const { lead, variant, same } = await proposal();
    const rest = [{ id: same.id, role: 'excluded' }];
    const twoMains = [{ id: lead.id, role: 'main' }, { id: variant.id, role: 'main' }, ...rest];
    const noLabel = [
      { id: lead.id, role: 'main' },
      { id: variant.id, role: 'variant', label: ' ' },
      ...rest
    ];
    expect((await arrange(lead.id, twoMains)).status).toBe(400);
    expect((await arrange(lead.id, noLabel)).status).toBe(400);
  });

  it('見ていた間に構成が変わっていたら 409 で、何も変えない', async () => {
    const { lead, variant } = await proposal();
    const res = await arrange(lead.id, [
      { id: lead.id, role: 'variant', label: 'a' },
      { id: variant.id, role: 'main' }
    ]);
    expect(res.status).toBe(409);
    expect(await row(lead.id)).toMatchObject({ leadId: null, decision: 'none' });
  });

  it('「新規で登録」にした作品は、構成だけを直しても新規のまま', async () => {
    const { lead, variant, same } = await proposal('絵', { decision: 'none' });
    await db.folderImportItem.update({
      where: { id: lead.id },
      data: { decision: 'new', decidedByUser: true, newTitle: '別の題名' }
    });
    const res = await post(`items/${lead.id}/arrangement`, {
      members: [
        { id: variant.id, role: 'main' },
        { id: lead.id, role: 'excluded' },
        { id: same.id, role: 'excluded' }
      ]
    });
    expect(res.status).toBe(200);
    expect(await row(variant.id)).toMatchObject({ decision: 'new', newTitle: '別の題名' });
  });

  it('走査・照合・元ファイルの削除をしている間は 409。取り込みの間は、ほかの作品を直せる', async () => {
    const { lead, variant, same } = await proposal();
    const members = [
      { id: lead.id, role: 'main' },
      { id: variant.id, role: 'excluded' },
      { id: same.id, role: 'excluded' }
    ];
    const during = async (label: string) => {
      let finish = () => {};
      registry.start({ id: FOLDER_IMPORT_TASK_ID, label }, () => {
        return new Promise<string>((resolve) => (finish = () => resolve('')));
      });
      const saved = await post(`items/${lead.id}/arrangement`, { members });
      const bulk = await post('items/confirm-variants', { kind: 'id', expected: 5 });
      finish();
      await vi.waitFor(() =>
        expect(registry.get(FOLDER_IMPORT_TASK_ID)?.status).not.toBe('running')
      );
      return [saved.status, bulk.body.error];
    };
    const busy = expect.stringMatching(/元ファイルの削除が終わってから/);
    expect(await during(FOLDER_IMPORT_TASK_LABELS.scan)).toEqual([409, busy]);
    expect(await during(FOLDER_IMPORT_TASK_LABELS.rematch)).toEqual([409, busy]);
    expect(await during(FOLDER_IMPORT_TASK_LABELS.sourceDelete)).toEqual([409, busy]);
    expect((await row(lead.id)).decision).toBe('none');
    expect((await during(FOLDER_IMPORT_TASK_LABELS.import))[0]).toBe(200);
  });

  it('取り込みが始まった作品は 409', async () => {
    const { lead, variant, same } = await proposal();
    await db.folderImportItem.update({ where: { id: lead.id }, data: { state: 'queued' } });
    const res = await arrange(lead.id, [
      { id: lead.id, role: 'main' },
      { id: variant.id, role: 'excluded' },
      { id: same.id, role: 'excluded' }
    ]);
    expect(res.status).toBe(409);
  });
});

describe('構成と一緒に相手を変える・つなげないファイル', () => {
  const arrange = (id: number, body: object) => post(`items/${id}/arrangement`, body);

  it('相手を選び直したときは、構成と一緒に保存する', async () => {
    const { lead, variant, same } = await proposal();
    const { platformId } = await db.collectedMetadata.findUniqueOrThrow({
      where: { id: collectedId }
    });
    const other = await db.collectedMetadata.create({
      data: {
        platformId,
        externalId: '55556666',
        title: '海辺のねこ',
        url: 'https://example.com/',
        payload: '{}',
        moduleVersion: 1,
        collectedAt: new Date()
      }
    });
    const members = [
      { id: lead.id, role: 'main' },
      { id: variant.id, role: 'variant', label: 'b' },
      { id: same.id, role: 'excluded' }
    ];
    const target = { contentId: null, collectedId: other.id };
    const res = await arrange(lead.id, { members, target });
    expect(res.body.item).toMatchObject({ target: { title: '海辺のねこ' }, decision: 'target' });
    const missing = { contentId: null, collectedId: 999999 };
    expect((await arrange(lead.id, { members, target: missing })).status).toBe(404);
  });

  it('書庫や PDF は、続きのページにできない', async () => {
    const { lead, variant, same } = await proposal();
    const parsed = JSON.stringify({ ...PARSED, pageRanges: null });
    await db.folderImportItem.update({ where: { id: variant.id }, data: { parsed } });
    const { body } = await get();
    expect(body.items[0].work.map((m: { canBePage: boolean }) => m.canBePage)).toEqual([
      true,
      false,
      true
    ]);
    const members = [
      { id: lead.id, role: 'main' },
      { id: variant.id, role: 'page' },
      { id: same.id, role: 'excluded' }
    ];
    expect((await arrange(lead.id, { members })).status).toBe(400);
  });

  it('中身が同じ相手の場所が分かる', async () => {
    const { same } = await proposal();
    const parsed = JSON.stringify({ ...PARSED, sameAs: '絵/a\u000098765432' });
    await db.folderImportItem.update({ where: { id: same.id }, data: { parsed } });
    const { body } = await get();
    expect(body.items[0].work[2]).toMatchObject({ role: 'same', sameAsPath: '絵/a' });
    expect(body.items[0].work[0].sameAsPath).toBeNull();
  });
});

describe('POST /folder-import/items/confirm-variants', () => {
  it('バリアントの案だけを、まとめて確定する', async () => {
    const a = await proposal('絵/1');
    const b = await proposal('絵/2');
    const title = await proposal('絵/3', { matchKind: 'title' });
    const skipped = await proposal('絵/4', { decision: 'skip', decidedByUser: true });
    // 人が対象から外したもの
    const declined = await proposal('絵/6', { decidedByUser: true });
    const gap = await proposal('絵/5', { reviewReason: 'p3 が見つかりません' });
    const res = await post('items/confirm-variants', { kind: 'id', expected: 2 });
    expect(res.body).toEqual({ changed: 2 });
    for (const { lead } of [a, b]) {
      expect(await row(lead.id)).toMatchObject({ decision: 'target', decidedByUser: true });
    }
    expect((await row(title.lead.id)).decision).toBe('none');
    expect((await row(skipped.lead.id)).decision).toBe('skip');
    expect((await row(gap.lead.id)).decision).toBe('none');
    expect((await row(declined.lead.id)).decision).toBe('none');
  });

  it('画面に出ていた数と違えば 409 で、何も変えない', async () => {
    const { lead } = await proposal();
    expect((await post('items/confirm-variants', { kind: 'id', expected: 5 })).status).toBe(409);
    expect((await row(lead.id)).decision).toBe('none');
  });
});
