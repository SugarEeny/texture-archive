import { ARTICLE_BODY_MAX } from '../../../server/helpers/contentArticle/articleLimits';

export type ReadMarkdownResult =
  { ok: true; body: string; heading: string | null } | { ok: false; error: string };

/** 拡張子が .md か（記事の本文として読み込める） */
export function isMarkdownFile(file: Pick<File, 'name'>): boolean {
  return file.name.toLowerCase().endsWith('.md');
}

/** 先頭の見出しを探す範囲（長い本文を全部走査しない） */
const HEADING_SCAN = 2000;

/** 本文の先頭近くにある最初の見出し行（`# …` 〜 `###### …`）の文字列。無ければ null */
export function firstHeading(body: string): string | null {
  const m = /^#{1,6}[ \t]+(.+?)[ \t]*$/m.exec(body.slice(0, HEADING_SCAN));
  return m ? m[1] : null;
}

/** `.md` を読む。BOM は落とす。上限を超えたらエラー（アップロードはしない） */
export async function readMarkdownFile(file: File): Promise<ReadMarkdownResult> {
  const text = (await file.text()).replace(/^\uFEFF/, '');
  if (text.length > ARTICLE_BODY_MAX) {
    return {
      ok: false,
      error: `本文は${ARTICLE_BODY_MAX.toLocaleString('en-US')}文字以内にしてください`
    };
  }
  return { ok: true, body: text, heading: firstHeading(text) };
}

/** 本体の記事の本文を保存できるか（追加ページの検証）。保存できるなら null、できないなら理由 */
export function mainBodyIssue(body: string): string | null {
  if (!body.trim()) return '本文を入力してください';
  if (body.length > ARTICLE_BODY_MAX) {
    return `本文は${ARTICLE_BODY_MAX.toLocaleString('en-US')}文字以内で入力してください`;
  }
  return null;
}
