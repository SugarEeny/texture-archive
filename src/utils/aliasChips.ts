/**
 * 入力をチップ表示用の別名へ整える。
 *
 * 前後の空白を落とし、**Unicode を NFC へ正規化する**。
 * macOS のファイル名は NFD（バ = ハ + 結合濁点）なので、ファイル名由来の文字列を
 * そのまま貼られると、見た目が同じでも NFC で保存されているタグ名と一致しない
 * （SQLite の LIKE はバイト比較）。→ docs/lessons.md「Unicode 正規化（NFC/NFD）と検索の不一致」
 *
 * 長さや文字種の検証はサーバーの責務なので、ここは「空なら null」に留める。
 */
export function normalizeAliasChip(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed === '') return null;

  return trimmed.normalize('NFC');
}

/** 正規化して末尾に足す。解釈できない入力と既に同じものがある場合は増やさない */
export function addAliasChip(aliases: string[], input: string): string[] {
  const normalized = normalizeAliasChip(input);
  if (normalized === null || aliases.includes(normalized)) return aliases;
  return [...aliases, normalized];
}

export function removeAliasChip(aliases: string[], alias: string): string[] {
  return aliases.filter((a) => a !== alias);
}

/**
 * 入力欄に残っている文字列を確定させる。
 * Enter を押し忘れたまま保存されても入力が消えないように、送信直前に通す。
 */
export function commitPendingAlias(aliases: string[], pending: string): string[] {
  return pending.trim() === '' ? aliases : addAliasChip(aliases, pending);
}

/** 保存ボタンの dirty 判定（`extraDirty` へ）。並びも含めて比較する */
export function isSameAliases(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((alias, i) => alias === b[i]);
}

/**
 * 入力途中の文字列が妥当か（`extraValid` へ）。未入力は「入力していないだけ」なので妥当。
 * 別名に形式の制約は無いので実質常に妥当だが、ドメイン入力と同じ口を持たせて
 * チップ入力 UI の呼び出し側を揃える。
 */
export function isValidPendingAlias(pending: string): boolean {
  return pending.trim() === '' || normalizeAliasChip(pending) !== null;
}
