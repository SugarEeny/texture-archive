/**
 * 本体とバリアントの入れ替え（promote）に伴う、記事 Markdown の作品内参照の付け替え（純関数）。
 *
 * 本体の参照は短い形（`ta:page/N`）、兄弟の参照は `ta:content/<id>/…` で書く規約なので、
 * 本体が変わると「短い形が指す先」が変わる。1 回の走査で次を同時に行う:
 *   ta:page|file/N          → ta:content/<旧本体>/page|file/N
 *   ta:content/<新本体>/…   → ta:page|file/N
 *   ta:removed/ の印も同じ規則（removed を保ったまま）
 * 兄弟の content 形・ta:pending・採録の `ta:<kind>/n` は触らない。
 * 入れ替え後の視点は「旧本体 = 新本体 / 新本体 = 旧本体」なので、役割を逆にして
 * もう 1 回かけると元へ戻る。
 */
import { rewriteMarkdownDestinations } from './markdownDestinations';
import { buildTaRefUrl, type TaRefTarget } from './taContentRef';
import { formatRemovedRef } from './removedRefs';

const REF_PATTERN = /^ta:(removed\/)?(?:content\/(\d+)\/)?(page|file)\/(\d+)$/;

export function swapFamilyMainRefs(
  markdown: string,
  ids: { oldMainId: number; newMainId: number }
): string {
  return rewriteMarkdownDestinations(markdown, (destination) => {
    const m = REF_PATTERN.exec(destination);
    if (!m) return null;
    const [, removed, contentIdText, kind, numText] = m;
    const contentId = contentIdText === undefined ? undefined : Number(contentIdText);
    // 短い形は旧本体を指す → content 形へ / 新本体の content 形 → 短い形 / それ以外は触らない
    let nextContentId: number | undefined;
    if (contentId === undefined) nextContentId = ids.oldMainId;
    else if (contentId === ids.newMainId) nextContentId = undefined;
    else return null;
    const num = Number(numText);
    const target: TaRefTarget =
      kind === 'page' ? { kind: 'page', page: num } : { kind: 'file', fileIndex: num };
    const url = buildTaRefUrl(target, nextContentId);
    return removed ? formatRemovedRef(url) : url;
  });
}
