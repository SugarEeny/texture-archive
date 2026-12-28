// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from './prismaClient';
import { runUserSettingsBootstrap } from './userSettingsBootstrap';
import { defaultViewerSettings } from './appSettings/defaults';

// user を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test43.db');
const db = createDb(`file:${testDbPath}`);

let tmpDir: string;

const ADMIN = 'boot-admin';
const LATER = 'boot-later';

const writeSettings = (obj: unknown) =>
  fs.promises.writeFile(path.join(tmpDir, 'settings.json'), JSON.stringify(obj), 'utf8');

const v14Settings = (over: Record<string, unknown> = {}) => ({
  version: 14,
  viewer: defaultViewerSettings,
  video: { preferredCodec: 'h264' },
  completionLists: [],
  views: [],
  ...over
});

beforeEach(async () => {
  tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ta-boot-'));
  await db.userSetting.deleteMany();
  await db.user.deleteMany();
  // createdAt の順序を確定させるため admin を先に作る
  await db.user.create({
    data: { id: ADMIN, username: 'boot-admin', passwordHash: 'x', role: 'admin' }
  });
  await db.user.create({
    data: { id: LATER, username: 'boot-later', passwordHash: 'x', role: 'admin' }
  });
});

afterEach(async () => {
  await db.userSetting.deleteMany();
  await db.user.deleteMany();
  await fs.promises.rm(tmpDir, { recursive: true, force: true });
});

describe('runUserSettingsBootstrap', () => {
  it('settings.json の viewer / views を初代 admin へ移送する', async () => {
    const viewer = structuredClone(defaultViewerSettings);
    viewer.manga.pc.imageGap = 24;
    await writeSettings(v14Settings({ viewer }));

    await runUserSettingsBootstrap(db, tmpDir);

    const row = await db.userSetting.findUnique({
      where: { userId_key: { userId: ADMIN, key: 'viewer' } }
    });
    expect(row).not.toBeNull();
    expect(JSON.parse(row!.value).manga.pc.imageGap).toBe(24);
    // 2人目の admin には移送しない
    expect(await db.userSetting.count({ where: { userId: LATER } })).toBe(0);
  });

  // 段階3 は down migration が無い。この .bak が唯一の巻き戻し材料になる
  it('移送前のスナップショットを settings.json.v14.bak に残す', async () => {
    await writeSettings(v14Settings());
    await runUserSettingsBootstrap(db, tmpDir);

    const backup = path.join(tmpDir, 'settings.json.v14.bak');
    expect(fs.existsSync(backup)).toBe(true);
    const saved = JSON.parse(await fs.promises.readFile(backup, 'utf8'));
    expect(saved.viewer).toBeDefined();
    expect(saved.version).toBe(14);
  });

  it('2回目の実行は何もしない（冪等）', async () => {
    await writeSettings(v14Settings());
    await runUserSettingsBootstrap(db, tmpDir);

    // 移送後にユーザーが設定を変更したと仮定する
    await db.userSetting.update({
      where: { userId_key: { userId: ADMIN, key: 'viewer' } },
      data: { value: JSON.stringify({ changed: true }) }
    });
    await runUserSettingsBootstrap(db, tmpDir);

    const row = await db.userSetting.findUnique({
      where: { userId_key: { userId: ADMIN, key: 'viewer' } }
    });
    // 上書きされていない
    expect(JSON.parse(row!.value)).toEqual({ changed: true });
  });

  it('settings.json が無ければ何もしない', async () => {
    await runUserSettingsBootstrap(db, tmpDir);
    expect(await db.userSetting.count()).toBe(0);
  });

  it('viewer / views を持たない設定は何もしない', async () => {
    await writeSettings({ version: 15, video: { preferredCodec: 'h264' }, completionLists: [] });
    await runUserSettingsBootstrap(db, tmpDir);
    expect(await db.userSetting.count()).toBe(0);
    // 移送するものが無いので .bak も作らない
    expect(fs.existsSync(path.join(tmpDir, 'settings.json.v14.bak'))).toBe(false);
  });

  it('壊れた settings.json でも例外を投げない（起動を妨げない）', async () => {
    await fs.promises.writeFile(path.join(tmpDir, 'settings.json'), '{ broken', 'utf8');
    await expect(runUserSettingsBootstrap(db, tmpDir)).resolves.toBe('skipped');
  });

  // 初回セットアップがトークン方式になり「起動時に admin が居ない」が正常系になったため、
  // ここで 'deferred' を返さないと呼び出し側（server/index.ts）が settings.json を
  // マテリアライズしてしまい、v15 マイグレーションが viewer/views を削ったファイルを
  // .v14.bak も無いまま書き戻して復旧不能になる
  it('admin が居なければ移送を保留し、移送元を温存する', async () => {
    await db.user.deleteMany();
    await writeSettings(v14Settings());

    const result = await runUserSettingsBootstrap(db, tmpDir);

    expect(result).toBe('deferred');
    expect(await db.userSetting.count()).toBe(0);
    // 移送元がそのまま残っていること（admin ができた後に拾い直せる）
    const kept = JSON.parse(
      await fs.promises.readFile(path.join(tmpDir, 'settings.json'), 'utf8')
    ) as Record<string, unknown>;
    expect(kept.viewer).toBeDefined();
    expect(fs.existsSync(path.join(tmpDir, 'settings.json.v14.bak'))).toBe(false);
  });

  it('保留後に admin ができれば次の実行で移送される', async () => {
    await db.user.deleteMany();
    await writeSettings(v14Settings());
    expect(await runUserSettingsBootstrap(db, tmpDir)).toBe('deferred');

    await db.user.create({
      data: { username: 'admin', passwordHash: 'x', role: 'admin' }
    });

    expect(await runUserSettingsBootstrap(db, tmpDir)).toBe('migrated');
    expect(await db.userSetting.count()).toBeGreaterThan(0);
  });
});
