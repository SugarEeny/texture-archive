// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import sharp from 'sharp';
import { createDb } from '../prismaClient';
import { resetBusyContentsForTest } from '../uploadTasks/busyContents';
import { createDataDirGuard } from './dataDirGuard';
import { deleteItemSource } from './deleteItemSource';
import { groupImportUnits } from './groupImportUnits';
import { importItem } from './importItem';
import { unitColumns } from './importItemRows';
import { createImportUnitFiles } from './importUnitFiles';
import { KEEP_REASONS } from './keepSource';
import { scanImportFiles } from './scanImportFiles';

// 作品・走査を無条件 deleteMany するため専用 numbered DB（test298）
const db = createDb(`file:${path.resolve(__dirname, '../../../prisma/test298.db')}`);
let base: string;
let importDir: string;
let dataDir: string;

beforeEach(async () => {
  resetBusyContentsForTest();
  base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ta-delete-source-')));
  importDir = path.join(base, 'import');
  dataDir = path.join(base, 'data');
  fs.mkdirSync(importDir);
  fs.mkdirSync(dataDir);
  await db.folderImportScan.deleteMany();
  await db.uploadTask.deleteMany();
  await db.content.deleteMany();
  for (const id of ['manga', 'files']) {
    await db.contentType.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(base, { recursive: true, force: true });
});
afterAll(async () => {
  await db.$disconnect();
});

const abs = (relPath: string) => path.join(importDir, relPath);
function put(relPath: string, body: string | Buffer) {
  fs.mkdirSync(path.dirname(abs(relPath)), { recursive: true });
  fs.writeFileSync(abs(relPath), body);
}
const png = (shade: string) =>
  sharp({ create: { width: 40, height: 60, channels: 3, background: shade } })
    .png()
    .toBuffer();
const sourceFiles = () =>
  (fs.readdirSync(importDir, { recursive: true, encoding: 'utf8' }) as string[]).sort();
const unitFiles = () =>
  createImportUnitFiles({ rootRealPath: importDir, resolveKnownId: () => null });
const itemOf = (id: number) => db.folderImportItem.findUniqueOrThrow({ where: { id } });
const contentDir = (id: number | null) => path.join(dataDir, 'contents', String(id));

/** 移行元をフォルダごとに 1 件として走査し、件を作る（まだ取り込まない） */
async function scanAll(contentTypeId = 'files', rootPath = '') {
  const unit = 'folder' as const;
  const scan = await db.folderImportScan.create({
    data: { rootPath, contentTypeId, route: 'purchase', unit, status: 'ready' }
  });
  const { files } = await scanImportFiles(importDir, rootPath);
  const { units } = groupImportUnits(files, { unit, contentTypeId, resolveKnownId: () => null });
  const items = [];
  for (const found of units) {
    const data = { scanId: scan.id, ...unitColumns(found, null), matchKind: 'none' };
    items.push(await db.folderImportItem.create({ data }));
  }
  return items;
}
async function runImport(id: number) {
  await db.folderImportItem.update({
    where: { id },
    data: { decision: 'new', state: 'queued' }
  });
  const result = await importItem(
    {
      db,
      dataDir,
      rootRealPath: importDir,
      unitFiles: unitFiles(),
      selfUserId: '',
      diskReserveBytes: 0
    },
    id
  );
  expect(result).toMatchObject({ status: 'done' });
  return itemOf(id);
}
/** 1 フォルダだけの移行元を取り込む */
async function importOne(contentTypeId = 'files', rootPath = '') {
  const [item] = await scanAll(contentTypeId, rootPath);
  return runImport(item.id);
}
const remove = async (id: number, over: object = {}) =>
  deleteItemSource(
    {
      db,
      dataDir,
      rootRealPath: importDir,
      unitFiles: unitFiles(),
      guard: await createDataDirGuard(db, dataDir),
      isCanceled: () => false,
      compare: 'full',
      ...over
    },
    id
  );

describe('deleteItemSource', () => {
  it('中身が全部一致すれば、元ファイルと空になったフォルダを消し、消した時刻を残す', async () => {
    put('購入/潮風の譜面/a.zip', 'one');
    put('購入/潮風の譜面/b.txt', 'two');
    const item = await importOne('files', '購入');

    expect(await remove(item.id)).toMatchObject({ status: 'deleted', files: 2, bytes: 6 });
    // スキャンしたフォルダ自体は残す
    expect(sourceFiles()).toEqual(['購入']);
    const after = await itemOf(item.id);
    expect(after.sourceDeletedAt).not.toBeNull();
    expect(after.sourceDeletePlan).toBeNull();
    expect(fs.readdirSync(contentDir(item.contentId)).sort()).toEqual(
      expect.arrayContaining(['a.zip', 'b.txt'])
    );
  });

  it('cbz にまとめた画像も、中の 1 枚ずつと比べて消す', async () => {
    put('夜明け/1.png', await png('#111'));
    put('夜明け/2.png', await png('#222'));
    const item = await importOne('manga');
    expect(fs.readdirSync(contentDir(item.contentId))).toContain('content.cbz');
    expect(await remove(item.id)).toMatchObject({ status: 'deleted', files: 2 });
    expect(sourceFiles()).toEqual([]);
  });

  it('対象外だったファイルがあるフォルダは、そのファイルごと残す', async () => {
    put('作品/a.txt', 'one');
    put('作品/.hidden', 'secret');
    const item = await importOne();
    expect(await remove(item.id)).toMatchObject({ status: 'deleted', files: 1 });
    expect(sourceFiles()).toEqual(['作品', '作品/.hidden']);
  });

  it('保存先の中身が 1 バイトでも違えば、何も消さず、理由を残す', async () => {
    put('作品/a.txt', 'one');
    put('作品/b.txt', 'two');
    const item = await importOne();
    fs.writeFileSync(path.join(contentDir(item.contentId), 'b.txt'), 'twO');
    expect(await remove(item.id)).toMatchObject({
      status: 'kept',
      reason: '中身が保存先と違います',
      isSystemError: false
    });
    expect(sourceFiles()).toEqual(['作品', '作品/a.txt', '作品/b.txt']);
    expect((await itemOf(item.id)).sourceKeptReason).toBe('中身が保存先と違います');
  });

  it('大きさだけで比べるときは、中身を読まずに消す。大きさが違えば消さない', async () => {
    put('作品/a.txt', 'one');
    const item = await importOne();
    const saved = path.join(contentDir(item.contentId), 'a.txt');
    const read = vi.fn();
    fs.writeFileSync(saved, 'four');
    expect(await remove(item.id, { compare: 'size', onRead: read })).toMatchObject({
      status: 'kept',
      reason: KEEP_REASONS.mismatch
    });
    fs.writeFileSync(saved, 'onE');
    expect(await remove(item.id, { compare: 'size', onRead: read })).toMatchObject({
      status: 'deleted'
    });
    expect(read).not.toHaveBeenCalled();
    expect(sourceFiles()).toEqual([]);
  });

  it('大きさだけで比べるときも、元ファイルが変わった・ゴミ箱にある件は消さない', async () => {
    put('作品/a.txt', 'one');
    const item = await importOne();
    await db.content.update({ where: { id: item.contentId! }, data: { deletedAt: new Date() } });
    expect(await remove(item.id, { compare: 'size' })).toMatchObject({
      reason: KEEP_REASONS.trashed
    });
    await db.content.update({ where: { id: item.contentId! }, data: { deletedAt: null } });
    fs.utimesSync(abs('作品/a.txt'), new Date(1000), new Date(1000));
    expect(await remove(item.id, { compare: 'size' })).toMatchObject({
      reason: KEEP_REASONS.sourceChanged
    });
    expect(sourceFiles()).toContain('作品/a.txt');
  });

  it('スキャンの後に元ファイルが変わっていれば消さない（増えたときも）', async () => {
    put('作品/a.txt', 'one');
    const item = await importOne();
    put('作品/new.txt', 'added');
    expect(await remove(item.id)).toMatchObject({
      status: 'kept',
      reason: expect.stringContaining('スキャンの後')
    });
    expect(sourceFiles()).toEqual(['作品', '作品/a.txt', '作品/new.txt']);
  });

  it('スキャンしたフォルダごと無くなっていれば、その件だけの理由にする', async () => {
    put('購入/潮風の譜面/a.zip', 'one');
    const item = await importOne('files', '購入');
    fs.renameSync(abs('購入'), abs('別の名前'));
    expect(await remove(item.id)).toEqual({
      status: 'kept',
      reason: KEEP_REASONS.sourceChanged,
      isSystemError: false
    });
    // 移行元そのものが外れているのは、ほかの件でも起こる失敗
    fs.renameSync(importDir, path.join(base, 'unmounted'));
    expect(await remove(item.id)).toMatchObject({ status: 'kept', isSystemError: true });
  });

  it('作品がゴミ箱にあれば消さない', async () => {
    put('作品/a.txt', 'one');
    const item = await importOne();
    await db.content.update({
      where: { id: item.contentId! },
      data: { deletedAt: new Date() }
    });
    expect(await remove(item.id)).toMatchObject({
      status: 'kept',
      reason: '作品がゴミ箱にあります'
    });
    expect(sourceFiles()).toContain('作品/a.txt');
  });

  it('保存先のファイルが無くなっていれば消さない', async () => {
    put('作品/a.txt', 'one');
    const item = await importOne();
    fs.rmSync(path.join(contentDir(item.contentId), 'a.txt'));
    expect(await remove(item.id)).toMatchObject({
      status: 'kept',
      reason: '保存先のファイルが見つかりません'
    });
    expect(sourceFiles()).toContain('作品/a.txt');
  });

  it('取り込んでいない件・作品を完全に消した件は、対象にしない', async () => {
    put('作品/a.txt', 'one');
    put('別/b.txt', 'two');
    const [first, second] = await scanAll();
    expect(await remove(first.id)).toEqual({ status: 'skipped' });
    const done = await runImport(second.id);
    await db.content.delete({ where: { id: done.contentId! } });
    expect(await remove(done.id)).toEqual({ status: 'skipped' });
    expect(sourceFiles()).toEqual(expect.arrayContaining(['作品/a.txt', '別/b.txt']));
  });

  it('比べている間に元ファイルが書き換わったら、消さない', async () => {
    put('作品/a.txt', 'one');
    const item = await importOne();
    const onRead = () => fs.writeFileSync(abs('作品/a.txt'), 'NEW');
    expect(await remove(item.id, { onRead })).toMatchObject({ status: 'kept' });
    expect(fs.readFileSync(abs('作品/a.txt'), 'utf8')).toBe('NEW');
  });

  it('比べている間に作品がゴミ箱へ入ったら、消さない', async () => {
    put('作品/a.txt', 'one');
    const item = await importOne();
    let trashed: Promise<unknown> | null = null;
    const isCanceled = () => {
      trashed ??= db.content
        .update({ where: { id: item.contentId! }, data: { deletedAt: new Date() } })
        .then(() => null);
      return false;
    };
    const syncToDisk = async () => {
      await trashed;
    };
    expect(await remove(item.id, { isCanceled, syncToDisk })).toMatchObject({
      status: 'kept',
      reason: '作品がゴミ箱にあります'
    });
    expect(sourceFiles()).toContain('作品/a.txt');
  });

  it('保存先を書き込み終えられなければ、消さない', async () => {
    put('作品/a.txt', 'one');
    const item = await importOne();
    const syncToDisk = () => Promise.reject(new Error('EIO: i/o error'));
    expect(await remove(item.id, { syncToDisk })).toMatchObject({
      status: 'kept',
      isSystemError: true
    });
    expect(sourceFiles()).toContain('作品/a.txt');
  });

  it('中止したら、比べている途中の作品には触らない', async () => {
    put('作品/a.txt', 'one');
    const item = await importOne();
    expect(await remove(item.id, { isCanceled: () => true })).toEqual({ status: 'canceled' });
    expect(sourceFiles()).toContain('作品/a.txt');
    expect((await itemOf(item.id)).sourceKeptReason).toBeNull();
  });

  describe('途中で落ちた後', () => {
    async function interrupted() {
      put('作品/a.txt', 'one');
      put('作品/b.txt', 'two');
      const item = await importOne();
      const unlink = fs.promises.unlink.bind(fs.promises);
      const spy = vi.spyOn(fs.promises, 'unlink').mockImplementation(async (target) => {
        if (String(target).endsWith('b.txt')) {
          const denied = { code: 'EACCES', syscall: 'unlink' };
          throw Object.assign(new Error('EACCES: permission denied'), denied);
        }
        await unlink(target);
      });
      const first = await remove(item.id);
      spy.mockRestore();
      expect(sourceFiles()).toEqual(['作品', '作品/b.txt']);
      return { item, first };
    }

    it('権限が無くて消せなければ、理由を残す。直した後は、残りだけを確かめて続ける', async () => {
      const { item, first } = await interrupted();
      expect(first).toMatchObject({
        status: 'kept',
        reason: '元ファイルを消す権限がありません',
        isSystemError: true
      });
      expect(await remove(item.id)).toMatchObject({ status: 'deleted' });
      expect(sourceFiles()).toEqual([]);
      expect(await itemOf(item.id)).toMatchObject({
        sourceDeletePlan: null,
        sourceKeptReason: null
      });
    });

    it('残りのファイルも、あらためて中身を比べる', async () => {
      const { item } = await interrupted();
      fs.writeFileSync(path.join(contentDir(item.contentId), 'b.txt'), 'twO');
      expect(await remove(item.id)).toMatchObject({ status: 'kept' });
      expect(sourceFiles()).toEqual(['作品', '作品/b.txt']);
    });

    it('残りのファイルが書き換わっていれば消さない。後から増えたファイルにも触らない', async () => {
      const { item } = await interrupted();
      put('作品/c.txt', 'later');
      put('作品/b.txt', 'changed');
      expect(await remove(item.id)).toMatchObject({ status: 'kept' });
      expect(sourceFiles()).toEqual(['作品', '作品/b.txt', '作品/c.txt']);
    });

    it('全部消した直後に落ちていても、消した記録を付けて終える', async () => {
      const { item } = await interrupted();
      fs.rmSync(abs('作品'), { recursive: true });
      expect(await remove(item.id)).toMatchObject({ status: 'deleted' });
      expect((await itemOf(item.id)).sourceDeletedAt).not.toBeNull();
    });
  });

  describe('同じ中身として取り込まなかった件', () => {
    async function withSame(body: string) {
      put('本体/a.txt', 'one');
      put('写し/a.txt', body);
      const items = await scanAll();
      const lead = items.find((item) => item.sourcePath === '本体')!;
      const same = items.find((item) => item.sourcePath === '写し')!;
      await db.folderImportItem.update({
        where: { id: same.id },
        data: { leadId: lead.id, role: 'same' }
      });
      return { lead, same };
    }

    it('本体の保存先と全部一致すれば消す', async () => {
      const { lead, same } = await withSame('one');
      expect(await remove(same.id)).toEqual({ status: 'skipped' });
      await runImport(lead.id);
      expect(await remove(same.id)).toMatchObject({ status: 'deleted' });
      expect(sourceFiles()).toEqual(['本体', '本体/a.txt']);
    });

    it('かんたんな比べ方で同じとみなしただけで、中身が違えば消さない', async () => {
      const { lead, same } = await withSame('onE');
      await runImport(lead.id);
      expect(await remove(same.id)).toMatchObject({ status: 'kept' });
      expect(sourceFiles()).toContain('写し/a.txt');
    });

    it('size では、保存先へコピーしていないので中身まで比べる。size-all なら大きさだけ', async () => {
      const { lead, same } = await withSame('onE');
      await runImport(lead.id);
      expect(await remove(same.id, { compare: 'size' })).toMatchObject({ status: 'kept' });
      expect(await remove(same.id, { compare: 'size-all' })).toMatchObject({ status: 'deleted' });
      expect(sourceFiles()).toEqual(['本体', '本体/a.txt']);
    });

    it('人が外した件は、中身が同じでも消さない', async () => {
      const { lead, same } = await withSame('one');
      await runImport(lead.id);
      await db.folderImportItem.update({ where: { id: same.id }, data: { role: 'excluded' } });
      expect(await remove(same.id)).toEqual({ status: 'skipped' });
      expect(sourceFiles()).toContain('写し/a.txt');
    });
  });

  it('続きのページの件は、本体と一緒に確かめて消す', async () => {
    put('前半/1.png', await png('#111'));
    put('後半/2.png', await png('#222'));
    const items = await scanAll('manga');
    const lead = items.find((item) => item.sourcePath === '前半')!;
    const page = items.find((item) => item.sourcePath === '後半')!;
    await db.folderImportItem.update({
      where: { id: page.id },
      data: { leadId: lead.id, role: 'page' }
    });
    await runImport(lead.id);
    expect(await remove(page.id)).toEqual({ status: 'skipped' });
    expect(await remove(lead.id)).toMatchObject({ status: 'deleted', files: 2 });
    expect(sourceFiles()).toEqual([]);
    expect((await itemOf(page.id)).sourceDeletedAt).not.toBeNull();
  });

  // 同じ場所を別の名前でつないでいると、元ファイルを消すことが作品を消すことになる
  it('元と保存先が同じ実体なら消さない', async () => {
    put('作品/a.txt', 'one');
    const item = await importOne();
    const saved = path.join(contentDir(item.contentId), 'a.txt');
    fs.rmSync(saved);
    fs.linkSync(abs('作品/a.txt'), saved);
    expect(await remove(item.id)).toMatchObject({
      status: 'kept',
      reason: 'アプリのデータの置き場所と同じ場所にあります'
    });
    expect(sourceFiles()).toContain('作品/a.txt');
  });
});
