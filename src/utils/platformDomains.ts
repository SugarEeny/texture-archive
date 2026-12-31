import { stripWildcard } from '../../server/helpers/urlDomain';

/** スキーム付きかどうか（`https://…`）。判定に使うだけでスキーム自体は捨てる */
const HAS_SCHEME_RE = /^[a-z][a-z0-9+.-]*:\/\//i;

/**
 * 入力をチップ表示用のホスト名へ整える。
 *
 * URL を丸ごと貼られてもホスト名だけを取り出し、小文字化・末尾ドット・ポートを落とす。
 * 先頭の `*.` も落とす（サーバーと同じ規則）。**`www.` は落とさない** — サーバーも落とさずに
 * 保存するので、ここで落とすと登録した見た目と保存される値がずれる。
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

  const normalized = stripWildcard(hostname.replace(/\.$/, ''));
  return !normalized || normalized.includes('*') ? null : normalized;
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

/** 国別ドメインの手前に来る、種別を表すラベル（`co.jp` など）。ここまで広げるとほかのサイトも含む */
const SECOND_LEVEL_LABELS = new Set([
  ...['co', 'ne', 'or', 'ac', 'go', 'ed', 'gr', 'lg', 'ad'],
  ...['com', 'net', 'org', 'edu', 'gov']
]);

/** 先頭のラベルを除いたドメイン。除くと広すぎる・除く必要が無いなら null */
function widerDomainOf(domain: string): string | null {
  const labels = domain.split('.');
  // www. 付きは、そのままで人ごとのサブドメインを判定できる。末尾が数字なら IP アドレス
  if (labels.length < 3 || labels[0] === 'www' || /^\d+$/.test(labels.at(-1)!)) return null;
  const [second, top] = labels.slice(1);
  if (labels.length === 3 && top!.length === 2 && SECOND_LEVEL_LABELS.has(second!)) return null;
  return labels.slice(1).join('.');
}

/**
 * 登録を広げる案。人ごとにサブドメインが変わるサイトで誰かのページの URL を貼ると、
 * その人のリンクしか判定できないので、`creator.example.net` に対して `example.net` を出す。
 * サブドメインごとに別のサイトのこともあるので、自動では広げず人に選んでもらう。
 */
export function widerDomains(domains: string[]): string[] {
  const wider = domains.flatMap((domain) => widerDomainOf(domain) ?? []);
  return [...new Set(wider)].filter((d) => !domains.includes(d) && !domains.includes(`www.${d}`));
}

/** `wider` に含まれる登録を、最初にあった位置で `wider` 1 つに置き換える */
export function widenDomains(domains: string[], wider: string): string[] {
  return [...new Set(domains.map((d) => (d.endsWith(`.${wider}`) ? wider : d)))];
}
