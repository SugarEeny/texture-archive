/**
 * fpcalc（Chromaprint）の出力を読む純粋関数。
 *
 * ⚠️ **fpcalc は入力を開けなくても exit code 0 を返す**（`ERROR: ...` を出すだけ）。
 * 終了コードでは失敗を判定できないので、出力そのものを見て判断する。
 */

export interface FpcalcOutput {
  /** 音源の尺（秒）。stdin 経由で渡すと 0 になる */
  durationSec: number;
  /** raw 指紋。符号付き 32bit に畳んである（Int32 LE で保存するため） */
  words: number[];
}

const readField = (lines: readonly string[], name: string): string | null => {
  const prefix = `${name}=`;
  const line = lines.find((l) => l.startsWith(prefix));
  return line === undefined ? null : line.slice(prefix.length);
};

/**
 * `fpcalc -raw` の出力をパースする。
 * @returns 指紋が取れなければ null（エラー出力・指紋なし・壊れた数値）
 */
export function parseFpcalcOutput(stdout: string): FpcalcOutput | null {
  const lines = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const raw = readField(lines, 'FINGERPRINT');
  if (raw === null || raw.length === 0) return null;

  const words: number[] = [];
  for (const token of raw.split(',')) {
    const n = Number(token);
    // 壊れた出力を黙って通さない。NaN のまま保存すると BER が意味を失う
    if (!Number.isFinite(n)) return null;
    // 出力は符号なし 32bit。| 0 で符号付きへ畳む（ビット列は変わらない）
    words.push(n | 0);
  }

  const durationRaw = readField(lines, 'DURATION');
  const durationSec = durationRaw === null ? 0 : Number(durationRaw);
  return {
    durationSec: Number.isFinite(durationSec) ? durationSec : 0,
    words
  };
}
