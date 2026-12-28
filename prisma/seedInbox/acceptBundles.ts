import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { acceptCollectedFile } from '../../server/helpers/inbox/files/acceptCollectedFile';
import type { FileSetDeclareResult } from '../../server/helpers/inbox/files/declareFileSet';
import type { PrismaClient } from '../../server/helpers/prismaClient';
import type { SeedBundle } from './collectedBundles';

/**
 * 宣言の応答（`declareFileSet` の結果）に従って、束のファイルを受け入れる。
 *
 * - 応答が `pending` のときだけ動く（`unchanged` / `kept` / 上限超過は何もしない）
 * - 受け入れるのは「まだ届いていない index（`remaining`）」のうち `bundle.acceptIndices` に入るもの。
 *   受信待ちの束は acceptIndices が一部なので、残りは pending のまま残る
 * - `acceptCollectedFile` は `srcPath` を移動 / 削除するので、必ず一時ファイルへ書き出して渡す
 *   （メモリ上の束は何度でも使える）
 * - 拒否されたら理由付きで throw する（seed が黙って欠けた束を作らない）
 *
 * @returns 受け入れた index の並び
 */
export async function acceptBundleFiles(
  db: PrismaClient,
  dataDir: string,
  declared: FileSetDeclareResult,
  bundle: SeedBundle
): Promise<number[]> {
  if (declared.outcome !== 'pending') return [];
  const allowed = new Set(bundle.acceptIndices);
  const targets = declared.remaining.filter((i) => allowed.has(i));
  if (targets.length === 0) return [];
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-seed-inbox-accept-'));
  const accepted: number[] = [];
  try {
    for (const index of targets) {
      const srcPath = path.join(tmpDir, `src-${index}`);
      await fs.writeFile(srcPath, bundle.files[index].data);
      const result = await acceptCollectedFile(db, dataDir, {
        setId: declared.setId,
        index,
        srcPath
      });
      if (result.outcome === 'rejected') {
        throw new Error(
          `束のファイルを受け入れられない: ${bundle.key} (${bundle.kind}) index=${index} 理由=${result.reason}`
        );
      }
      accepted.push(index);
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
  return accepted;
}
