import { createHash, randomBytes, timingSafeEqual } from 'crypto';

/**
 * API キーのトークン生成と照合。
 *
 * **保存は SHA-256**（argon2 ではない）。トークンは 32byte のランダム値なので
 * 辞書攻撃・レインボーテーブルが成立せず、パスワードとは脅威モデルが違う。
 * 逆に argon2 は1回 50-100ms かかるため、ページ画像を秒間数枚引くビューアや
 * フォトフレームでは認証だけでレイテンシと CPU が破綻する。
 *
 * 文字種を base64url に寄せているのは、`<img src="...?api_key=...">` に
 * パーセントエンコードなしで直接書けるようにするため。
 */

/** 自前のトークンだと一目で分かる接頭辞。他の資格情報との取り違えを防ぐ */
const TOKEN_MARK = 'ta_';

/** 一覧に見せる先頭部分の長さ（`ta_` + 8文字）。sessions の ID_PREVIEW_LENGTH と同趣旨 */
export const API_KEY_PREFIX_LENGTH = TOKEN_MARK.length + 8;

const TOKEN_BYTES = 32;
const TOKEN_RE = /^ta_[A-Za-z0-9_-]+$/;

export function hashApiKeyToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface GeneratedApiKeyToken {
  /** 生トークン。**発行時のレスポンスでしか返さない**（DB にも残さない） */
  token: string;
  tokenHash: string;
  prefix: string;
}

export function generateApiKeyToken(): GeneratedApiKeyToken {
  const token = `${TOKEN_MARK}${randomBytes(TOKEN_BYTES).toString('base64url')}`;
  return {
    token,
    tokenHash: hashApiKeyToken(token),
    prefix: token.slice(0, API_KEY_PREFIX_LENGTH)
  };
}

/**
 * DB を引く前の足切り。形式が違うものは無駄なクエリを投げずに弾く。
 * セッション Cookie の値（base64url だが `ta_` が付かない）を誤って
 * API キーとして扱わないためでもある。
 */
export function looksLikeApiKeyToken(value: string): boolean {
  return value.length > TOKEN_MARK.length && TOKEN_RE.test(value);
}

/**
 * ハッシュ同士の定数時間比較。
 *
 * ルックアップは unique 列の等値検索なので比較自体は DB 側で済むが、
 * 取得後に「本当に一致しているか」を確かめる箇所では長さ差・内容差で
 * 早期 return しないこの関数を使う。
 */
export function apiKeyHashEquals(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}
