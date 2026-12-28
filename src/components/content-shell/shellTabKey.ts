const SLOT_PREFIX = 'slot:';
const ARTICLE_PREFIX = 'article:';

export type ParsedShellKey = { kind: 'slot' | 'article'; id: string };

/** `ShellTab.key`（slot:<id> / article:<key>）を分解する。タブ行のハンドラが種類で振り分けるのに使う */
export function parseShellKey(key: string): ParsedShellKey {
  if (key.startsWith(ARTICLE_PREFIX))
    return { kind: 'article', id: key.slice(ARTICLE_PREFIX.length) };
  return { kind: 'slot', id: key.startsWith(SLOT_PREFIX) ? key.slice(SLOT_PREFIX.length) : key };
}

/** 選択中のタブの key。記事タブが開いていれば記事、それ以外はスロット */
export function selectedShellKey(
  articleOpen: boolean,
  activeArticleKey: string | null,
  selectedSlotId: string
): string {
  return articleOpen
    ? `${ARTICLE_PREFIX}${activeArticleKey ?? ''}`
    : `${SLOT_PREFIX}${selectedSlotId}`;
}
