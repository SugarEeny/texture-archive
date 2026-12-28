// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createDb } from '../../prismaClient';
import { judgeStagingEntry, listStagingLeftovers } from './stagingLeftovers';

describe('judgeStagingEntry', () => {
  it('tusd が受信中なら残骸にしない', () => {
    // 一覧取得〜削除の間にアップロードが始まるケースを潰すため、進行中は常に最優先で除外する
    expect(judgeStagingEntry({ hasActiveTusUpload: true, content: undefined })).toBeNull();
    expect(judgeStagingEntry({ hasActiveTusUpload: true, content: { path: null } })).toBeNull();
  });

  it('DB に Content 行が無ければ no-content', () => {
    expect(judgeStagingEntry({ hasActiveTusUpload: false, content: undefined })).toBe('no-content');
  });

  it('finalize 済み（path 設定済み）なら finalized', () => {
    expect(
      judgeStagingEntry({ hasActiveTusUpload: false, content: { path: 'contents/a/1' } })
    ).toBe('finalized');
  });

  it('Content 行があり未 finalize なら残骸にしない（アップロード途中）', () => {
    expect(judgeStagingEntry({ hasActiveTusUpload: false, content: { path: null } })).toBeNull();
  });
});

describe('listStagingLeftovers', () => {
  const testDbPath = path.resolve(__dirname, '../../../../prisma/test54.db');
  const db = createDb(`file:${testDbPath}`);
  let dir: string;

  const clean = async () => {
    await db.content.deleteMany({ where: { title: { startsWith: '__staging_test__' } } });
  };

  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-staging-test-'));
    await clean();
    // Content は contentType 必須。専用 DB は db push 直後で空のため用意する
    await db.contentType.upsert({
      where: { id: 'manga' },
      update: {},
      create: { id: 'manga', name: '漫画' }
    });
  });

  afterEach(async () => {
    fs.rmSync(dir, { recursive: true, force: true });
    await clean();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  /** .staging/<id>/slot_0 にファイルを置く */
  function mkStaging(contentId: number, bytes: number): void {
    const abs = path.join(dir, '.staging', String(contentId), 'slot_0');
    fs.mkdirSync(abs, { recursive: true });
    fs.writeFileSync(path.join(abs, 'upload.bin'), Buffer.alloc(bytes));
  }

  /** tusd の受信中マーカーを置く */
  function mkTusInfo(contentId: number): void {
    const abs = path.join(dir, '.tusd_uploads');
    fs.mkdirSync(abs, { recursive: true });
    fs.writeFileSync(
      path.join(abs, `up-${contentId}.info`),
      JSON.stringify({ ID: `up-${contentId}`, MetaData: { contentId: String(contentId) } })
    );
  }

  it('.staging が存在しなければ空リスト', async () => {
    const result = await listStagingLeftovers(dir, db);

    expect(result.items).toEqual([]);
    expect(result.activeCount).toBe(0);
  });

  it('DB 行の無い staging を残骸としてサイズ付きで返す', async () => {
    // 実データの .staging/348 がまさにこの状態（DB に行が無い mp3 3 本が残っていた）
    mkStaging(999_001, 120);

    const result = await listStagingLeftovers(dir, db);

    expect(result.items).toEqual([{ contentId: 999_001, bytes: 120, reason: 'no-content' }]);
  });

  it('finalize 済みの staging は finalized として返す', async () => {
    const content = await db.content.create({
      data: { title: '__staging_test__done', contentTypeId: 'manga', path: 'contents/other/1' }
    });
    mkStaging(content.id, 30);

    const result = await listStagingLeftovers(dir, db);

    expect(result.items).toEqual([{ contentId: content.id, bytes: 30, reason: 'finalized' }]);
  });

  it('未 finalize の staging は残骸にせず、進行中として数える', async () => {
    const content = await db.content.create({
      data: { title: '__staging_test__wip', contentTypeId: 'manga', path: null }
    });
    mkStaging(content.id, 40);

    const result = await listStagingLeftovers(dir, db);

    expect(result.items).toEqual([]);
    expect(result.activeCount).toBe(1);
  });

  it('tusd が受信中の staging は DB 行が無くても残骸にしない', async () => {
    mkStaging(999_002, 60);
    mkTusInfo(999_002);

    const result = await listStagingLeftovers(dir, db);

    expect(result.items).toEqual([]);
    expect(result.activeCount).toBe(1);
  });
});
