// @vitest-environment node
/**
 * アップロード中の作品の削除を止めるガード。upload_tasks / contents を無条件 deleteMany するため
 * 専用 numbered DB（test279）を使う。
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { HttpError } from '../HttpError';
import { assertNotUploading } from './uploadingGuard';

const db = createTestDb('test279.db');
const user = { id: 'guard-user', username: 'guard' };
const NOW = new Date('2026-12-21T00:00:00Z');

async function seedTask(id: string, contentId: number, mode: string, status: string) {
  await db.uploadTask.create({
    data: {
      id,
      userId: user.id,
      usernameSnapshot: user.username,
      contentId,
      titleSnapshot: 't',
      mode,
      status,
      fileCount: 1,
      totalBytes: 1n,
      slotsJson: '[]',
      startedAt: NOW,
      heartbeatAt: NOW
    }
  });
}

async function createContent(title: string, parentContentId: number | null = null) {
  return (await db.content.create({ data: { title, contentTypeId: 'manga', parentContentId } })).id;
}

async function blockedOf(ids: number[]): Promise<HttpError | null> {
  try {
    await assertNotUploading(db, ids);
    return null;
  } catch (e) {
    if (e instanceof HttpError) return e;
    throw e;
  }
}

beforeEach(async () => {
  await db.uploadTask.deleteMany();
  await db.content.deleteMany();
  await db.user.upsert({
    where: { id: user.id },
    update: {},
    create: { id: user.id, username: user.username, passwordHash: 'x' }
  });
  await db.contentType.upsert({
    where: { id: 'manga' },
    update: {},
    create: { id: 'manga', name: 'manga' }
  });
});

afterAll(async () => {
  await db.uploadTask.deleteMany();
  await db.content.deleteMany();
  await db.$disconnect();
});

describe('assertNotUploading', () => {
  // 編集の上げ直しも止める。閲覧の制限（busyContents）と違い、消すと仕上げの行き先が無くなる
  for (const mode of ['create', 'edit']) {
    for (const status of ['queued', 'uploading', 'paused', 'finalizing']) {
      it(`${mode} / ${status} の作品は 409 で止める`, async () => {
        const id = await createContent('作品A');
        await seedTask('t1', id, mode, status);
        const err = await blockedOf([id]);
        expect(err?.status).toBe(409);
        expect(err?.extra).toEqual({ uploading: [{ id, title: '作品A' }] });
      });
    }
  }

  for (const status of ['completed', 'failed', 'cancelled']) {
    it(`${status} だけなら止めない`, async () => {
      const id = await createContent('作品A');
      await seedTask('t1', id, 'create', status);
      expect(await blockedOf([id])).toBeNull();
    });
  }

  // 削除は子バリアントも巻き込むので、子へのアップロードも止める。示すのは消そうとした本体
  it('子バリアントがアップロード中なら本体の削除も止める', async () => {
    const parent = await createContent('本体');
    const child = await createContent('バリアント', parent);
    await seedTask('t1', child, 'edit', 'finalizing');
    const err = await blockedOf([parent]);
    expect(err?.extra).toEqual({ uploading: [{ id: parent, title: '本体' }] });
  });

  // 一部だけ消えるのは分かりにくいので、1 件でも混ざれば全体を止め、該当分だけ示す
  it('一括ではアップロード中のものだけを示す', async () => {
    const a = await createContent('A');
    const b = await createContent('B');
    await seedTask('t1', b, 'create', 'uploading');
    const err = await blockedOf([a, b]);
    expect(err?.extra).toEqual({ uploading: [{ id: b, title: 'B' }] });
  });

  it('空の id 列では何もしない', async () => {
    expect(await blockedOf([])).toBeNull();
  });
});
