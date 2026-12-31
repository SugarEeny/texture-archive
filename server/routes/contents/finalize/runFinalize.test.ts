// @vitest-environment node
/**
 * HTTP を通さずに確定処理を呼べること（NAS のフォルダからの取り込みが使う入口）。
 * 確定処理そのものの細かい挙動は `finalize.*.test.ts` がルート経由で確かめている。
 */
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import sharp from 'sharp';
import { createDb } from '../../../helpers/prismaClient';
import type { FinalizeEvent } from '../../../helpers/finalizeStream';
import { prepareFinalize, runFinalize } from './runFinalize';

// content を無条件 deleteMany するため専用 numbered DB（test283）
const db = createDb(`file:${path.resolve(__dirname, '../../../../prisma/test283.db')}`);

let dataDir: string;

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-run-finalize-'));
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'cg' },
    create: { id: 'cg', name: 'CG' },
    update: {}
  });
});
afterEach(async () => {
  await fs.promises.rm(dataDir, { recursive: true, force: true });
});
afterAll(async () => {
  await db.$disconnect();
});

async function stageCgContent(): Promise<number> {
  const content = await db.content.create({ data: { title: '作品', contentTypeId: 'cg' } });
  const slotDir = path.join(dataDir, '.staging', String(content.id), 'slot_0');
  fs.mkdirSync(slotDir, { recursive: true });
  const png = await sharp({
    create: { width: 32, height: 32, channels: 3, background: { r: 10, g: 90, b: 160 } }
  })
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(slotDir, '1.png'), png);
  fs.writeFileSync(path.join(slotDir, '2.png'), png);
  return content.id;
}

async function finalize(contentId: number, deferDiffGroups?: boolean) {
  const events: FinalizeEvent[] = [];
  const slots = [{ contentTypeId: 'cg' }];
  const prepared = await prepareFinalize(db, dataDir, contentId, slots);
  const result = await runFinalize(prepared, {
    db,
    dataDir,
    slots,
    contentTypeId: 'cg',
    selfUserId: '',
    emit: (event) => events.push(event),
    deferDiffGroups
  });
  return { events, result };
}

describe('runFinalize', () => {
  it('staging のファイルを作品の実体にし、進捗を emit へ流す', async () => {
    const id = await stageCgContent();
    const { events, result } = await finalize(id);

    const content = await db.content.findUniqueOrThrow({ where: { id } });
    expect(content.path).toBe(`contents/${id}`);
    expect(fs.existsSync(path.join(dataDir, 'contents', String(id), 'content.cbz'))).toBe(true);
    expect(fs.existsSync(path.join(dataDir, '.staging', String(id)))).toBe(false);
    expect(result.variantIds).toEqual([]);
    // 結果は戻り値で返す。emit に出すかは呼び出し側（HTTP のルート）が決める
    expect(events.every((e) => e.type === 'progress')).toBe(true);
    expect(events[0]).toMatchObject({ step: 'archiving', slotOrdinal: 1, slotCount: 1 });
    expect(content.diffGroupVersion).not.toBeNull();
  });

  it('deferDiffGroups なら差分グループは未計算のまま残す（一括処理の走査が拾える）', async () => {
    const id = await stageCgContent();
    await finalize(id, true);
    const content = await db.content.findUniqueOrThrow({ where: { id } });
    expect(content.path).toBe(`contents/${id}`);
    expect(content.diffGroupVersion).toBeNull();
  });
});

describe('prepareFinalize', () => {
  it('作品が無ければ 404', async () => {
    await expect(prepareFinalize(db, dataDir, 999999, [])).rejects.toMatchObject({ status: 404 });
  });
});
