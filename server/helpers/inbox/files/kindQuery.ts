import { COLLECTED_FILE_KIND_LIMITS, type CollectedFileKind } from './collectedFilesSchema';

/**
 * 任意のクエリ `?kind=` の読み取り。無ければ null、既知の kind ならその値、
 * それ以外（知らない kind・配列・空文字）は 'invalid'（呼び出し側が口ごとの作法で弾く）
 */
export function parseKindQuery(raw: unknown): CollectedFileKind | null | 'invalid' {
  if (raw === undefined) return null;
  if (
    typeof raw === 'string' &&
    Object.prototype.hasOwnProperty.call(COLLECTED_FILE_KIND_LIMITS, raw)
  ) {
    return raw as CollectedFileKind;
  }
  return 'invalid';
}
