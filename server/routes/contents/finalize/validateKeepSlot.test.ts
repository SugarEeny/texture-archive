import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { validateKeepSlot } from './validateKeepSlot';
import type { PrismaClient } from '../../../helpers/prismaClient';

// 外部依存（DB）だけを差し替える。ステージングは実ディレクトリで検査する
function fakeDb(rows: { fileIndex: number; fileName: string | null }[]) {
  return { contentFile: { findMany: vi.fn().mockResolvedValue(rows) } } as unknown as PrismaClient;
}

describe('validateKeepSlot（編集で既存を残したまま足す時の検査）', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keep-slot-'));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const stage = (...names: string[]) =>
    names.forEach((n) => fs.writeFileSync(path.join(dir, n), 'x'));

  it('novel: 残す zip が 1 つ + 新しい zip → 拒否', async () => {
    stage('b.zip');
    const db = fakeDb([{ fileIndex: 0, fileName: 'a.zip' }]);
    const err = await validateKeepSlot({
      db,
      contentId: 1,
      keep: [{ fileIndex: 0, entryName: null }],
      slotDir: dir,
      slotContentTypeId: 'novel'
    });
    expect(err).toContain('アーカイブ');
  });

  it('novel: 既存の zip を残さない（削除予定）なら新しい zip は通る', async () => {
    stage('b.zip');
    const db = fakeDb([{ fileIndex: 0, fileName: 'a.zip' }]);
    const err = await validateKeepSlot({
      db,
      contentId: 1,
      keep: [],
      slotDir: dir,
      slotContentTypeId: 'novel'
    });
    expect(err).toBeNull();
  });

  it('files: 残す zip + 新しい zip → 許可', async () => {
    stage('b.zip');
    const db = fakeDb([{ fileIndex: 0, fileName: 'a.zip' }]);
    const err = await validateKeepSlot({
      db,
      contentId: 1,
      keep: [{ fileIndex: 0, entryName: null }],
      slotDir: dir,
      slotContentTypeId: 'files'
    });
    expect(err).toBeNull();
  });

  it('manga: 残す cbz（同じ cbz の複数ページは 1 つと数える）+ 新しい zip → 拒否', async () => {
    stage('b.zip');
    const db = fakeDb([
      { fileIndex: 0, fileName: '1.cbz' },
      { fileIndex: 0, fileName: '1.cbz' }
    ]);
    const err = await validateKeepSlot({
      db,
      contentId: 1,
      keep: [
        { fileIndex: 0, entryName: 'p1.jpg' },
        { fileIndex: 0, entryName: 'p2.jpg' }
      ],
      slotDir: dir,
      slotContentTypeId: 'manga'
    });
    expect(err).toContain('1つのみ');
  });

  it('manga: 残す cbz + 新しい画像（ページ追加）→ 許可', async () => {
    stage('p3.jpg');
    const db = fakeDb([{ fileIndex: 0, fileName: '1.cbz' }]);
    const err = await validateKeepSlot({
      db,
      contentId: 1,
      keep: [{ fileIndex: 0, entryName: 'p1.jpg' }],
      slotDir: dir,
      slotContentTypeId: 'manga'
    });
    expect(err).toBeNull();
  });

  it('ステージングが無くても落ちない（既存を並べ替えるだけの保存）', async () => {
    const db = fakeDb([{ fileIndex: 0, fileName: '1.cbz' }]);
    const err = await validateKeepSlot({
      db,
      contentId: 1,
      keep: [{ fileIndex: 0, entryName: 'p1.jpg' }],
      slotDir: path.join(dir, 'none'),
      slotContentTypeId: 'manga'
    });
    expect(err).toBeNull();
  });
});
