// @vitest-environment node
/**
 * `prepareMergedImageCleanup` の platform 分岐。統合で捨てた採録行のサムネ・作品ファイルの束と、
 * 引き継がなかったアイコンだけが消えることを確かめる。Platform / 採録を deleteMany するため専用 DB（test227）。
 */
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../test/createTestApp';
import { fileSetDir } from '../inbox/files/fileSetPaths';
import { applyMerge } from './applyMerge';
import { prepareMergedImageCleanup } from './mergedImageCleanup';

const db = createTestDb('test227.db');
let dataDir: string;

beforeEach(async () => {
  dataDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ta-merge-cleanup-'));
  await db.collectedMetadata.deleteMany();
  await db.platform.deleteMany();
});

afterEach(async () => {
  await fs.promises.rm(dataDir, { recursive: true, force: true });
});

afterAll(async () => {
  await db.$disconnect();
});

function put(rel: string): string {
  const abs = path.join(dataDir, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, 'x');
  return rel;
}
const exists = (rel: string) => fs.existsSync(path.join(dataDir, rel));

interface Row {
  id: number;
  thumb: string;
  setId: number;
  setDir: string;
}

/** サムネと（取り込み済みの印を付けるなら）束を持つ採録行を作る。実体ファイルも置く */
async function makeCollected(platformId: number, externalId: string, marked = false): Promise<Row> {
  const thumb = put(`.inbox/thumbnails/${platformId}-${externalId}.jpg`);
  const row = await db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      url: 'https://example.com/x',
      payload: '{}',
      moduleVersion: 1,
      collectedAt: new Date(),
      thumbnailPath: thumb
    }
  });
  const set = await db.collectedFileSet.create({
    data: {
      collectedId: row.id,
      state: 'pending',
      kind: 'images',
      manifest: '[]',
      fileCount: 0,
      totalBytes: 0,
      collectedAt: new Date(),
      ...(marked && { importedAt: new Date() })
    }
  });
  const dir = fileSetDir(dataDir, set.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '0.bin'), 'x');
  return { id: row.id, thumb, setId: set.id, setDir: dir };
}

describe('prepareMergedImageCleanup(platform)', () => {
  it('捨てた行のサムネと束だけを消し、残った行の分は残す', async () => {
    const from = (await db.platform.create({ data: { name: '旧' } })).id;
    const to = (await db.platform.create({ data: { name: '新' } })).id;
    const droppedFrom = await makeCollected(from, 'both'); // 印なし同士 → from を捨てる
    const keptTo = await makeCollected(to, 'both');
    const moved = await makeCollected(from, 'only-from'); // 衝突なし → 付け替え

    const cleanup = await prepareMergedImageCleanup(db, dataDir, 'platform', from, to);
    await applyMerge(db, 'platform', { fromId: from, toId: to, keepName: 'to' });
    await cleanup();

    expect(exists(droppedFrom.thumb)).toBe(false);
    expect(fs.existsSync(droppedFrom.setDir)).toBe(false);
    expect(exists(keptTo.thumb)).toBe(true);
    expect(fs.existsSync(keptTo.setDir)).toBe(true);
    expect(exists(moved.thumb)).toBe(true);
    expect(fs.existsSync(moved.setDir)).toBe(true);
  });

  it('from だけに印があれば to 側の行の実体が消える', async () => {
    const from = (await db.platform.create({ data: { name: '旧' } })).id;
    const to = (await db.platform.create({ data: { name: '新' } })).id;
    const keptFrom = await makeCollected(from, 'k', true);
    const droppedTo = await makeCollected(to, 'k');

    const cleanup = await prepareMergedImageCleanup(db, dataDir, 'platform', from, to);
    await applyMerge(db, 'platform', { fromId: from, toId: to, keepName: 'to' });
    await cleanup();

    expect(exists(droppedTo.thumb)).toBe(false);
    expect(fs.existsSync(droppedTo.setDir)).toBe(false);
    expect(exists(keptFrom.thumb)).toBe(true);
    expect(fs.existsSync(keptFrom.setDir)).toBe(true);
  });

  it('統合が行われなければ（行が残っていれば）何も消さない', async () => {
    const from = (await db.platform.create({ data: { name: '旧' } })).id;
    const to = (await db.platform.create({ data: { name: '新' } })).id;
    const a = await makeCollected(from, 'both');
    await makeCollected(to, 'both');

    const cleanup = await prepareMergedImageCleanup(db, dataDir, 'platform', from, to);
    await cleanup();

    expect(exists(a.thumb)).toBe(true);
    expect(fs.existsSync(a.setDir)).toBe(true);
  });

  it('引き継がなかったアイコンだけが消え、引き継いだアイコンは残る', async () => {
    const f1 = (await db.platform.create({ data: { name: '旧1' } })).id;
    const t1 = (await db.platform.create({ data: { name: '新1' } })).id;
    const f2 = (await db.platform.create({ data: { name: '旧2' } })).id;
    const t2 = (await db.platform.create({ data: { name: '新2' } })).id;
    const lostIcon = put(`platforms/${f1}/icon-aaaaaaaaaaaa.png`);
    const keptTo = put(`platforms/${t1}/icon-bbbbbbbbbbbb.png`);
    const inherited = put(`platforms/${f2}/icon-cccccccccccc.png`);
    await db.platform.update({ where: { id: f1 }, data: { iconPath: lostIcon } });
    await db.platform.update({ where: { id: t1 }, data: { iconPath: keptTo } });
    await db.platform.update({ where: { id: f2 }, data: { iconPath: inherited } });

    const c1 = await prepareMergedImageCleanup(db, dataDir, 'platform', f1, t1);
    await applyMerge(db, 'platform', { fromId: f1, toId: t1, keepName: 'to' });
    await c1();
    const c2 = await prepareMergedImageCleanup(db, dataDir, 'platform', f2, t2);
    await applyMerge(db, 'platform', { fromId: f2, toId: t2, keepName: 'to' });
    await c2();

    expect(exists(lostIcon)).toBe(false);
    expect(exists(keptTo)).toBe(true);
    expect(exists(inherited)).toBe(true);
  });
});
