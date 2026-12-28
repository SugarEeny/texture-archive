// ダイアログで人が選んだ作品形式・レーティングのうち、用語対応表に「覚える」べき差分を取り出す。
// 純関数。buildRoleAliasChanges と同じ形（役割は行が複数あるが、作品形式・レーティングは
// 採録あたり高々1件なので単発の関数になっている）。

import type { SiteTermKind, TermAliasRememberItem } from '../../services/api/termAliasApi';

/** 表記の同一視は buildRoleAliasChanges の normalizeSourceRole と同じ規則: trim + NFC、大小は畳まない */
export function normalizeSourceTerm(raw: string): string {
  return raw.trim().normalize('NFC');
}

export interface TermAliasChange {
  kind: SiteTermKind;
  /** trim + NFC 済みの原表記 */
  sourceTerm: string;
  /** 対応表の現在値。null = 新規 */
  from: string | null;
  to: string;
}

/**
 * 覚えるべき差分を1件だけ判定する。選んでいない（chosenTargetId が null）／
 * 対応表どおりで変わっていなければ null
 */
export function buildTermAliasChange(
  kind: SiteTermKind,
  sourceTerm: string,
  resolvedTargetId: string | null,
  chosenTargetId: string | null
): TermAliasChange | null {
  const normalized = normalizeSourceTerm(sourceTerm);
  if (!normalized || !chosenTargetId) return null;
  if (chosenTargetId === resolvedTargetId) return null;
  return { kind, sourceTerm: normalized, from: resolvedTargetId, to: chosenTargetId };
}

/** `POST /api/term-aliases/remember` の items 形へ */
export function toTermRememberItems(
  changes: readonly TermAliasChange[],
  platformId: number
): TermAliasRememberItem[] {
  return changes.map((c) => ({
    platformId,
    kind: c.kind,
    sourceTerm: c.sourceTerm,
    targetId: c.to
  }));
}
