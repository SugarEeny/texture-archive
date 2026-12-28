import type { EntityLink, EntityLinkInput } from '@/services/api';

/** 手動選択の候補として渡されるプラットフォーム。アイコンはまだ持たない一覧もあるため optional */
export interface LinkRowPlatform {
  id: number;
  name: string;
  iconPath?: string | null;
}

/**
 * リンクパネルの編集中の1行。
 *
 * - `platformId` は**手動上書き**だけを表す（null = 自動判定 = サーバーがドメインから解決する）
 * - `platform` は**表示用**。サーバーの解決結果、または手動選択したプラットフォーム。
 *   フロントではドメイン解決を一切行わないので、未保存の URL に対しては null（未判定）になる
 */
export interface LinkRow {
  key: string;
  url: string;
  label: string;
  platformId: number | null;
  platform: LinkRowPlatform | null;
}

/** 行の React key。DB の id は新規行に無いので、モジュール内の連番で通し番号を振る */
let rowKeySeq = 0;
function nextRowKey(): string {
  rowKeySeq += 1;
  return `link-row-${rowKeySeq}`;
}

/** サーバーの外部リンクを編集用の行へ変換する */
export function toLinkRows(links: EntityLink[]): LinkRow[] {
  return links.map((l) => ({
    key: nextRowKey(),
    url: l.url,
    label: l.label ?? '',
    // ドメイン解決は「自動判定のまま」なので上書き指定へ格上げしない
    platformId: l.resolvedBy === 'manual' ? (l.platform?.id ?? null) : null,
    platform: l.platform
  }));
}

/** 空の行を1つ作る */
export function createLinkRow(): LinkRow {
  return { key: nextRowKey(), url: '', label: '', platformId: null, platform: null };
}

/** URL 未入力の行。保存対象から外すだけで、妥当性の判定では無視する */
export function isBlankLinkRow(row: LinkRow): boolean {
  return row.url.trim() === '';
}

/** 先頭のスキーム。`example.com/a:b` のようにパスへ含まれるコロンは拾わない */
const SCHEME_RE = /^([a-z][a-z0-9+.-]*):/i;

/**
 * フロント側の緩い URL チェック。
 * スキーム省略は許す（サーバーが `https://` を補う）が、http(s) 以外のスキームは弾く。
 * サーバーでも同じ判定をしているので、ここは多層防御の1枚目。
 */
export function isValidLinkUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed === '') return false;
  const scheme = SCHEME_RE.exec(trimmed)?.[1];
  if (scheme === undefined) return true;
  const lower = scheme.toLowerCase();
  return lower === 'http' || lower === 'https';
}

/** 未入力の行は無視して、入力済みの行が全て妥当かを返す（`extraValid` へ渡す） */
export function isValidLinkRows(rows: LinkRow[]): boolean {
  return rows.every((row) => isBlankLinkRow(row) || isValidLinkUrl(row.url));
}

/** 保存 API へ送る形へ変換する。未入力の行は落とし、並びは配列順のまま */
export function toLinkInputs(rows: LinkRow[]): EntityLinkInput[] {
  return rows
    .filter((row) => !isBlankLinkRow(row))
    .map((row) => ({
      url: row.url.trim(),
      label: row.label.trim() || null,
      platformId: row.platformId
    }));
}

/**
 * 保存ボタンの dirty 判定（`extraDirty` へ渡す）。
 * 比較するのは**送信内容**なので、未入力の行を足しただけ・表示用の解決結果だけが違う場合は
 * 「変更なし」になる。
 */
export function isSameLinks(a: LinkRow[], b: LinkRow[]): boolean {
  const ia = toLinkInputs(a);
  const ib = toLinkInputs(b);
  if (ia.length !== ib.length) return false;
  return ia.every((x, i) => {
    const y = ib[i];
    return x.url === y.url && x.label === y.label && x.platformId === y.platformId;
  });
}

function patchRow(rows: LinkRow[], index: number, patch: Partial<LinkRow>): LinkRow[] {
  return rows.map((row, i) => (i === index ? { ...row, ...patch } : row));
}

/**
 * URL を書き換える。**自動判定で表示していたプラットフォームは消す** —
 * フロントでドメイン解決はしないので、URL を変えた時点でその表示は古い。
 * 手動指定は利用者の明示的な選択なので残す。
 */
export function setLinkRowUrl(rows: LinkRow[], index: number, url: string): LinkRow[] {
  const row = rows[index];
  if (!row) return rows;
  return patchRow(rows, index, { url, platform: row.platformId === null ? null : row.platform });
}

export function setLinkRowLabel(rows: LinkRow[], index: number, label: string): LinkRow[] {
  return patchRow(rows, index, { label });
}

/** 手動でプラットフォームを指定する。null は「自動判定」へ戻す */
export function setLinkRowPlatform(
  rows: LinkRow[],
  index: number,
  platform: LinkRowPlatform | null
): LinkRow[] {
  return patchRow(rows, index, { platformId: platform?.id ?? null, platform });
}

/** 隣の行と入れ替える。端を越える指定は何もしない */
export function moveLinkRow(rows: LinkRow[], index: number, direction: -1 | 1): LinkRow[] {
  const to = index + direction;
  if (index < 0 || index >= rows.length || to < 0 || to >= rows.length) return rows;
  const next = [...rows];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

export function removeLinkRow(rows: LinkRow[], index: number): LinkRow[] {
  return rows.filter((_, i) => i !== index);
}
