// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import {
  BACKUP_KEEP,
  backupDirOf,
  ensureBackupDir,
  pruneBackupDir,
  pruneBackups
} from './importBackup';

/** `ta-backup-YYYYMMDD-hhmmss.db` を n 件ぶん、古い順に並ぶ名前で作る */
function backupNames(count: number): string[] {
  return Array.from({ length: count }, (_, i) => {
    const seconds = String(i).padStart(6, '0');
    return `ta-backup-20260901-${seconds}.db`;
  });
}

describe('pruneBackups', () => {
  it('新しい方から keep 件を残し、古いものを返す', () => {
    const names = backupNames(23);
    const removed = pruneBackups(names, 20);
    expect(removed).toHaveLength(3);
    // 名前順がそのまま時刻順（buildTimestampedFileName が YYYYMMDD-hhmmss を刻む）
    expect(removed.sort()).toEqual(names.slice(0, 3));
  });

  it('件数が上限以下なら何も消さない', () => {
    expect(pruneBackups(backupNames(20), 20)).toEqual([]);
    expect(pruneBackups([], 20)).toEqual([]);
  });

  it('自分が作った命名のものだけを対象にする', () => {
    // 人が置いたファイルを世代整理で消さない
    const foreign = ['important.db', 'ta-backup.db', 'backup-20260901-000000.db', 'notes.txt'];
    expect(pruneBackups([...foreign, ...backupNames(2)], 0).sort()).toEqual(backupNames(2).sort());
  });

  it('並び順に依存せず同じ結果になる', () => {
    const names = backupNames(5);
    const shuffled = [names[3], names[0], names[4], names[1], names[2]] as string[];
    expect(pruneBackups(shuffled, 2).sort()).toEqual(names.slice(0, 3).sort());
  });

  it('既定の世代数は 20', () => {
    expect(BACKUP_KEEP).toBe(20);
  });
});

describe('バックアップ置き場', () => {
  let dataDir = '';

  beforeEach(async () => {
    dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-csv-backup-'));
  });
  afterEach(async () => {
    await fs.rm(dataDir, { recursive: true, force: true });
  });

  it('無ければ作る（backupDatabase は親ディレクトリが無いと投げるため）', async () => {
    const dir = await ensureBackupDir(dataDir);
    expect(dir).toBe(backupDirOf(dataDir));
    expect((await fs.stat(dir)).isDirectory()).toBe(true);
  });

  it('二度呼んでも落ちない', async () => {
    await ensureBackupDir(dataDir);
    await expect(ensureBackupDir(dataDir)).resolves.toBe(backupDirOf(dataDir));
  });

  it('古い世代だけを実際に消す', async () => {
    const dir = await ensureBackupDir(dataDir);
    for (const name of [...backupNames(3), 'important.db']) {
      await fs.writeFile(path.join(dir, name), 'x');
    }
    expect(await pruneBackupDir(dataDir, 1)).toBe(2);
    expect((await fs.readdir(dir)).sort()).toEqual([
      'important.db',
      'ta-backup-20260901-000002.db'
    ]);
  });

  it('置き場が無くても落ちない（取り込みを止めない）', async () => {
    await expect(pruneBackupDir(dataDir)).resolves.toBe(0);
  });
});
