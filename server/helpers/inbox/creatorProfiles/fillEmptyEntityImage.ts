import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { logger } from '../../logger';

/**
 * 受け皿に保存したプロフィール画像を、マスタ（クリエイター / パブリッシャー）の画像の欄が**空のときだけ**埋める核
 * （`docs/inbox-extension.md` §20-2 / §21）。どのテーブル・どの欄かは `target` が決める。
 *
 * 前に埋めた画像（`rememberedHash`）と同じなら、人が消していても埋め直さない。
 * 「書く → 空なら DB へ → 掃除」の順で、DB へ入れるのは条件付き更新 1 回（書く直前に人が入れても潰さない）。
 * 失敗しても throw しない（受け皿の保存は成功させる前提）。
 */

const LOG_MOD = 'inbox/fillEmptyEntityImage';

export interface FillEmptyImageResult {
  /** written = 埋めた / kept = 触らなかった / none = 受け皿に画像が無い / failed = 例外 */
  status: 'written' | 'kept' | 'none' | 'failed';
  /** 受け皿へ印として残す sha256。埋めたとき以外は rememberedHash のまま */
  nextHash: string | null;
}

export interface FillEmptyImageTarget {
  /** 受け皿の画像を読む。保存先の外・無いファイルは null */
  readSource: (relPath: string) => Promise<Buffer | null>;
  /** 欄の今の値。行が無ければ undefined */
  readCurrent: () => Promise<string | null | undefined>;
  /** マスタ側の置き場へ書き、data 相対パスを返す */
  write: (bytes: Buffer) => Promise<string>;
  /** 欄が null / '' のときだけ `written` を入れ、入れた件数を返す */
  fillIfEmpty: (written: string) => Promise<number>;
  /** `keep` 以外の古い画像を消す */
  cleanup: (keep: string) => Promise<void>;
}

export interface FillEmptyImageInput {
  dataDir: string;
  /** 受け皿の画像（data 相対）。無ければ null */
  profileImagePath: string | null;
  /** 受け皿の反映先が今回の相手のときだけ、前に埋めた画像の sha256。違えば null */
  rememberedHash: string | null;
  /** 失敗時のログに添える */
  logContext: Record<string, unknown>;
}

export async function fillEmptyEntityImage(
  input: FillEmptyImageInput,
  target: FillEmptyImageTarget
): Promise<FillEmptyImageResult> {
  const { dataDir, profileImagePath, rememberedHash } = input;
  const unchanged = (status: 'kept' | 'none' | 'failed'): FillEmptyImageResult => ({
    status,
    nextHash: rememberedHash
  });
  try {
    if (profileImagePath === null) return unchanged('none');
    const bytes = await target.readSource(profileImagePath);
    if (bytes === null) return unchanged('none');

    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    if (sha256 === rememberedHash) return unchanged('kept');

    const current = await target.readCurrent();
    if (current === undefined) return unchanged('kept');
    if (current !== null && current !== '') return unchanged('kept');

    const written = await target.write(bytes);
    // 「空なら書く」を原子的に。書く直前に人が入れた / 行が消えたときは 0 件になる
    if ((await target.fillIfEmpty(written)) === 1) {
      await target.cleanup(written);
      return { status: 'written', nextHash: sha256 };
    }

    if ((await target.readCurrent()) !== written) {
      await fs.promises.unlink(path.join(dataDir, written)).catch(() => undefined);
    }
    return unchanged('kept');
  } catch (err) {
    logger.warn(LOG_MOD, 'Failed to apply a profile image', {
      ...input.logContext,
      error: String(err)
    });
    return unchanged('failed');
  }
}
