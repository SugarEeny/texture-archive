// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { createDb } from '../../prismaClient';
import { HttpError } from '../../HttpError';
import { validatePromote } from './validatePromote';

// content を無条件 deleteMany するため専用 numbered DB（test239）を使う
const db = createDb(`file:${path.resolve(__dirname, '../../../../prisma/test239.db')}`);

let dataDir: string;

async function make(
  opts: {
    parentContentId?: number;
    fileSourceContentId?: number;
    deletedAt?: Date;
    title?: string;
  } = {}
): Promise<number> {
  const c = await db.content.create({
    data: { title: opts.title ?? '作品', contentTypeId: 'manga', ...opts }
  });
  return c.id;
}

async function rejection(targetId: number): Promise<HttpError> {
  try {
    await validatePromote(db, dataDir, targetId);
  } catch (e) {
    expect(e).toBeInstanceOf(HttpError);
    return e as HttpError;
  }
  throw new Error('拒否されなかった');
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-promote-validate-'));
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});
afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});
afterAll(async () => {
  await db.$disconnect();
});

describe('validatePromote', () => {
  it('通ると旧本体・新本体・兄弟（論理削除を含む）・家族の id を返す', async () => {
    const main = await make({ title: '本体' });
    const target = await make({ parentContentId: main, title: '対象' });
    const sib = await make({ parentContentId: main });
    const sibDeleted = await make({ parentContentId: main, deletedAt: new Date() });

    const r = await validatePromote(db, dataDir, target);
    expect(r.oldMain.id).toBe(main);
    expect(r.oldMain.title).toBe('本体');
    expect(r.newMain.id).toBe(target);
    expect([...r.siblingIds].sort()).toEqual([sib, sibDeleted].sort());
    expect([...r.familyIds].sort()).toEqual([main, target, sib, sibDeleted].sort());
  });

  it('対象が無ければ 404', async () => {
    expect((await rejection(999999)).status).toBe(404);
  });

  it('対象が本体なら 400 既に本体です', async () => {
    const main = await make();
    const e = await rejection(main);
    expect(e.status).toBe(400);
    expect(e.message).toBe('既に本体です');
  });

  it('対象か本体がゴミ箱なら 409', async () => {
    const main = await make();
    const target = await make({ parentContentId: main, deletedAt: new Date() });
    expect((await rejection(target)).status).toBe(409);

    const main2 = await make({ deletedAt: new Date() });
    const target2 = await make({ parentContentId: main2 });
    expect((await rejection(target2)).status).toBe(409);
  });

  it('家族のどれか（兄弟を含む）が処理中なら 409', async () => {
    const main = await make();
    const target = await make({ parentContentId: main });
    const sib = await make({ parentContentId: main });
    fs.mkdirSync(path.join(dataDir, '.staging', String(sib)), { recursive: true });
    fs.writeFileSync(path.join(dataDir, '.staging', String(sib), 'a.bin'), 'x');
    expect((await rejection(target)).status).toBe(409);
  });

  it('旧本体か対象が実体を借りている / 貸している場合は 409（理由の文言つき）', async () => {
    const other = await make();
    const main = await make();
    const target = await make({ parentContentId: main, fileSourceContentId: other });
    const e = await rejection(target);
    expect(e.status).toBe(409);
    expect(e.message).toBe('実体の貸し借りがある作品は入れ替えられません');

    const main2 = await make({ fileSourceContentId: other });
    const target2 = await make({ parentContentId: main2 });
    expect((await rejection(target2)).status).toBe(409);

    const main3 = await make();
    const target3 = await make({ parentContentId: main3 });
    await make({ fileSourceContentId: target3 });
    expect((await rejection(target3)).status).toBe(409);

    const main4 = await make();
    const target4 = await make({ parentContentId: main4 });
    await make({ fileSourceContentId: main4 });
    expect((await rejection(target4)).status).toBe(409);
  });

  it('兄弟だけが貸し借りしていても拒否しない', async () => {
    const other = await make();
    const main = await make();
    const target = await make({ parentContentId: main });
    await make({ parentContentId: main, fileSourceContentId: other });
    await expect(validatePromote(db, dataDir, target)).resolves.toBeDefined();
  });
});
