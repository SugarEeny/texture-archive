/** スキーム付きかどうか（`https://…`）。判定に使うだけでスキーム自体は捨てる */
const HAS_SCHEME_RE = /^[a-z][a-z0-9+.-]*:\/\//i;

/**
 * 入力をチップ表示用のホスト名へ整える。
 *
 * URL を丸ごと貼られてもホスト名だけを取り出し、小文字化・末尾ドット・ポートを落とす。
 * **`www.` は落とさない** — サーバー側のドメイン解決も落とさないので、
 * ここで落とすと登録した見た目と実際の一致条件がずれる。
 *
 * 厳密な検証（IP / 空ラベル / 制御文字など）はサーバーの責務なので、
 * ここは「解釈できなければ null」に留める。
 */
export function normalizeDomainChip(input: string): string | null {
  const trimmed = input.trim();
  // 空白を含むものはドメインではない（URL に食わせると %20 に化けて通ってしまう）
  if (trimmed === '' || /\s/.test(trimmed)) return null;

  const withScheme = HAS_SCHEME_RE.test(trimmed) ? trimmed : `https://${trimmed}`;
  let hostname: string;
  try {
    hostname = new URL(withScheme).hostname;
  } catch {
    return null;
  }

  const normalized = hostname.replace(/\.$/, '');
  return normalized === '' ? null : normalized;
}

/** 正規化して末尾に足す。解釈できない入力と既に同じものがある場合は増やさない */
export function addDomainChip(domains: string[], input: string): string[] {
  const normalized = normalizeDomainChip(input);
  if (normalized === null || domains.includes(normalized)) return domains;
  return [...domains, normalized];
}

export function removeDomainChip(domains: string[], domain: string): string[] {
  return domains.filter((d) => d !== domain);
}

/**
 * 入力欄に残っている文字列を確定させる。
 * Enter を押し忘れたまま保存されても入力が消えないように、送信直前に通す。
 */
export function commitPendingDomain(domains: string[], pending: string): string[] {
  return pending.trim() === '' ? domains : addDomainChip(domains, pending);
}

/** 保存ボタンの dirty 判定（`extraDirty` へ）。並びも含めて比較する */
export function isSameDomains(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((d, i) => d === b[i]);
}

/** 入力途中の文字列が妥当か（`extraValid` へ）。未入力は「入力していないだけ」なので妥当 */
export function isValidPendingDomain(pending: string): boolean {
  return pending.trim() === '' || normalizeDomainChip(pending) !== null;
}
