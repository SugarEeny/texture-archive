import * as fs from 'fs';

/** ある時点のファイル。中身を読んだ後に、同じファイルのままかを確かめるために持つ */
export interface FileStamp {
  absolute: string;
  size: number;
  mtimeMs: number;
  /** ファイルの実体（デバイスと inode）。別の名前でつないだ同じファイルなら一致する */
  identity: string;
  /** 差し替えや書き込みがあれば変わる印（大きさと更新日時を元に戻しても、ctime は戻らない） */
  version: string;
}

/** スキャンが覚えている値（`Math.trunc(stat.mtimeMs)`）と同じになるように、同じ式で求める */
function toMtimeMs(mtimeNs: bigint): number {
  const seconds = Number(mtimeNs / 1_000_000_000n);
  return Math.trunc(seconds * 1000 + Number(mtimeNs % 1_000_000_000n) / 1e6);
}

/** 普通のファイルでなければ（無い・リンク・フォルダ）null */
export async function stampFile(absolute: string): Promise<FileStamp | null> {
  let stat: fs.BigIntStats;
  try {
    stat = await fs.promises.lstat(absolute, { bigint: true });
  } catch (err) {
    const { code } = err as NodeJS.ErrnoException;
    if (code === 'ENOENT' || code === 'ENOTDIR') return null;
    throw err;
  }
  if (!stat.isFile()) return null;
  const identity = `${stat.dev}:${stat.ino}`;
  return {
    absolute,
    size: Number(stat.size),
    mtimeMs: toMtimeMs(stat.mtimeNs),
    identity,
    version: `${identity}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`
  };
}

export async function isSameFile(stamp: FileStamp): Promise<boolean> {
  return (await stampFile(stamp.absolute))?.version === stamp.version;
}
