import { describe, expect, it } from 'vitest';
import { ARTICLE_BODY_MAX } from '../../../server/helpers/contentArticle/articleLimits';
import { firstHeading, isMarkdownFile, readMarkdownFile } from './readMarkdownFile';

const md = (body: string, name = 'note.md') => new File([body], name, { type: 'text/markdown' });

describe('isMarkdownFile', () => {
  it('拡張子 .md（大文字小文字を問わない）だけを true にする', () => {
    expect(isMarkdownFile(md('', 'a.md'))).toBe(true);
    expect(isMarkdownFile(md('', 'A.MD'))).toBe(true);
    expect(isMarkdownFile(md('', 'a.md.zip'))).toBe(false);
    expect(isMarkdownFile(md('', 'a.txt'))).toBe(false);
  });
});

describe('firstHeading', () => {
  it('先頭近くの「# 見出し」を返す（# の数・前後の空白は落とす）', () => {
    expect(firstHeading('\n\n# 題名 \n本文')).toBe('題名');
    expect(firstHeading('前置き\n## 小見出し\n')).toBe('小見出し');
  });
  it('見出しが無ければ null', () => {
    expect(firstHeading('本文だけ')).toBeNull();
    expect(firstHeading('#タグではない')).toBeNull();
  });
});

describe('readMarkdownFile', () => {
  it('本文を読み、BOM を落とし、見出しを返す', async () => {
    const r = await readMarkdownFile(md('\uFEFF# 題\n本文'));
    expect(r).toEqual({ ok: true, body: '# 題\n本文', heading: '題' });
  });

  it('上限を超えたらエラー', async () => {
    const r = await readMarkdownFile(md('a'.repeat(ARTICLE_BODY_MAX + 1)));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('200,000');
  });
});
