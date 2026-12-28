/**
 * cbz（store = 無圧縮の zip）を書く。
 * 一時ファイルへ書いてから rename するので、途中で落ちても壊れた cbz は残らない。
 */
import { ZipArchive } from 'archiver';
import * as fs from 'fs';
import * as path from 'path';
import { logger } from '../../server/helpers/logger';

export interface CbzEntry {
  name: string;
  data: Buffer;
}

export async function writeCbz(destPath: string, entries: CbzEntry[]): Promise<void> {
  await fs.promises.mkdir(path.dirname(destPath), { recursive: true });
  const tmpPath = `${destPath}.tmp-${process.pid}`;
  try {
    await new Promise<void>((resolve, reject) => {
      const out = fs.createWriteStream(tmpPath);
      const arc = new ZipArchive({ store: true });
      out.on('close', () => resolve());
      out.on('error', reject);
      arc.on('error', reject);
      arc.pipe(out);
      for (const e of entries) arc.append(e.data, { name: e.name });
      void arc.finalize();
    });
    await fs.promises.rename(tmpPath, destPath);
  } catch (err) {
    logger.error('seedFiles', 'cbz の書き込みに失敗', { destPath, err: String(err) });
    await fs.promises.rm(tmpPath, { force: true });
    throw err;
  }
}
