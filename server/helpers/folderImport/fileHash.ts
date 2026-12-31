import { createHash } from 'crypto';
import * as fs from 'fs';

export interface HashOptions {
  isCanceled: () => boolean;
  /** 読むたびに、読んだ量を知らせる */
  onRead?: (bytes: number) => void;
}

/** 読む範囲（end は含む） */
export interface ByteRange {
  start: number;
  end: number;
}

const WHOLE_FILE: readonly ByteRange[] = [{ start: 0, end: Infinity }];

/** ファイルの SHA-256。途中で中止したときは null、読めなければ throw */
export async function hashFile(
  absolute: string,
  { isCanceled, onRead }: HashOptions,
  ranges: readonly ByteRange[] = WHOLE_FILE
): Promise<string | null> {
  const hash = createHash('sha256');
  for (const range of ranges) {
    for await (const chunk of fs.createReadStream(absolute, range)) {
      if (isCanceled()) return null;
      hash.update(chunk as Buffer);
      onRead?.((chunk as Buffer).length);
    }
  }
  return hash.digest('hex');
}

export const hashBuffer = (buffer: Buffer): string =>
  createHash('sha256').update(buffer).digest('hex');
