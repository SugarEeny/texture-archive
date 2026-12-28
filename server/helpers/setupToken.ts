import fs from 'fs/promises';
import path from 'path';
import { randomBytes, timingSafeEqual } from 'crypto';

/** セットアップトークンの保存先ファイル名。パスを組み立てる側が増えるので単一の出所にする */
export const SETUP_TOKEN_FILE_NAME = 'setup-token.txt';
const TMP_FILE_NAME = `${SETUP_TOKEN_FILE_NAME}.tmp`;
/** 所有者以外に読ませない。トークンの所持＝初回 admin を作る権利そのもの */
const FILE_MODE = 0o600;

export function setupTokenPath(dataDir: string): string {
  return path.join(dataDir, SETUP_TOKEN_FILE_NAME);
}

/**
 * セットアップトークンを取得する。**既存ファイルがあればその値を再利用する**。
 *
 * 毎起動で作り直すと、起動ログを控えてブラウザを開くまでの間にサーバーが再起動した
 * だけでセットアップ不能になる（利用者が持つ値と食い違う）。使い切り・期限なしなので
 * 値を維持しても窓は広がらない — 使用後は clearSetupToken で確実に破棄する。
 */
export async function ensureSetupToken(dataDir: string): Promise<string> {
  const existing = await readSetupToken(dataDir);
  if (existing) return existing;

  const token = randomBytes(32).toString('base64url');
  await fs.mkdir(dataDir, { recursive: true });

  // .tmp へ書いて rename するアトミック書き込み（appSettings/store.ts と同型）。
  // 中断で半端な内容のトークンファイルが残ると、以後ずっとセットアップできなくなる
  const tmp = path.join(dataDir, TMP_FILE_NAME);
  const file = setupTokenPath(dataDir);
  await fs.writeFile(tmp, token, { encoding: 'utf8', mode: FILE_MODE });
  await fs.rename(tmp, file);
  // writeFile の mode は新規作成時しか効かない（既存 .tmp が緩い権限で残っていた場合に
  // そのまま昇格する）ため、rename 後に明示的に締め直す
  await fs.chmod(file, FILE_MODE);
  return token;
}

/** トークンを読む。未発行 / 空ファイルは null。手編集による末尾改行を許容する */
export async function readSetupToken(dataDir: string): Promise<string | null> {
  try {
    const raw = await fs.readFile(setupTokenPath(dataDir), 'utf8');
    const trimmed = raw.trim();
    return trimmed || null;
  } catch {
    return null;
  }
}

/**
 * 提示されたトークンを定数時間で照合する。
 *
 * timingSafeEqual は長さが違うと throw するため先に長さを比べる。トークンは固定長
 * （base64url 43文字）なので、長さの一致/不一致が漏れても攻撃者は何も得られない。
 */
export function verifySetupToken(stored: string, presented: string): boolean {
  if (!stored || !presented) return false;
  const a = Buffer.from(stored, 'utf8');
  const b = Buffer.from(presented, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** トークンを破棄する。冪等（未発行でも成功扱い） */
export async function clearSetupToken(dataDir: string): Promise<void> {
  await fs.rm(setupTokenPath(dataDir), { force: true });
}
