import * as fs from 'fs';

export interface DiskUsage {
  /** ファイルシステム全体のバイト数 */
  total: number;
  /** 一般ユーザーが実際に書き込める空き（bavail 基準。df の Avail と一致する） */
  free: number;
  /** 使用中のバイト数（予約ブロックは used にも free にも入らない） */
  used: number;
}

/**
 * data ディレクトリが載っているファイルシステムの容量。
 * statfs は一部のファイルシステム/コンテナで失敗し得るため、
 * throw せず null を返してページ側で「取得不可」を出せるようにする。
 */
export async function getDiskUsage(dataDir: string): Promise<DiskUsage | null> {
  try {
    const stats = await fs.promises.statfs(dataDir);
    const blockSize = Number(stats.bsize);
    const total = Number(stats.blocks) * blockSize;
    // free は bfree でなく bavail。root 予約分はユーザーから見て空きではない
    const free = Number(stats.bavail) * blockSize;
    const used = total - Number(stats.bfree) * blockSize;
    return { total, free, used };
  } catch {
    return null;
  }
}
