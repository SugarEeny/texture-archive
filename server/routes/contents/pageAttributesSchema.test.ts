// @vitest-environment node
/**
 * PageAttribute の入力検証（ComicInfo.xml <Page> 相当）
 * - 固定語彙外の type を弾く
 * - 未知キーを弾く（.strict()）
 * - キー省略と null を区別する（省略=変更しない / null=既定へ戻す）
 * - bookmark は trim・空文字は弾く・NFC 化・200文字超は弾く
 */
import { describe, it, expect } from 'vitest';
import { pageAttributeInputSchema, COMIC_PAGE_TYPES } from './pageAttributesSchema';

describe('pageAttributeInputSchema', () => {
  it('固定語彙の type を受け付ける', () => {
    for (const type of COMIC_PAGE_TYPES) {
      const result = pageAttributeInputSchema.safeParse({ type });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.type).toBe(type);
    }
  });

  it('固定語彙外の type は弾く', () => {
    const result = pageAttributeInputSchema.safeParse({ type: 'Cover' });
    expect(result.success).toBe(false);
  });

  it('type: null（既定へ戻す）を受け付ける', () => {
    const result = pageAttributeInputSchema.safeParse({ type: null });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.type).toBeNull();
  });

  it('doublePage の true / false / null を受け付ける', () => {
    for (const doublePage of [true, false, null]) {
      const result = pageAttributeInputSchema.safeParse({ doublePage });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.doublePage).toBe(doublePage);
    }
  });

  it('未知キーは弾く（.strict）', () => {
    const result = pageAttributeInputSchema.safeParse({ type: 'Story', unknownKey: 'x' });
    expect(result.success).toBe(false);
  });

  it('キー省略と null を区別する（省略時はキー自体が結果に現れない）', () => {
    const result = pageAttributeInputSchema.safeParse({ type: 'Story' });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect('type' in result.data).toBe(true);
    expect('doublePage' in result.data).toBe(false);
    expect('bookmark' in result.data).toBe(false);
  });

  it('空の入力はすべて省略扱いで通る', () => {
    const result = pageAttributeInputSchema.safeParse({});
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(Object.keys(result.data)).toHaveLength(0);
  });

  it('bookmark は前後の空白を trim する', () => {
    const result = pageAttributeInputSchema.safeParse({ bookmark: '  第一章  ' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.bookmark).toBe('第一章');
  });

  it('bookmark の空白のみ（trim すると空文字）は弾く', () => {
    const result = pageAttributeInputSchema.safeParse({ bookmark: '   ' });
    expect(result.success).toBe(false);
  });

  it('bookmark は NFC 正規化する', () => {
    const nfd = '第一章'.normalize('NFD');
    const result = pageAttributeInputSchema.safeParse({ bookmark: nfd });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.bookmark).toBe('第一章'.normalize('NFC'));
  });

  it('bookmark は200文字超を弾く', () => {
    const result = pageAttributeInputSchema.safeParse({ bookmark: 'あ'.repeat(201) });
    expect(result.success).toBe(false);
  });

  it('bookmark: null（既定へ戻す）を受け付ける', () => {
    const result = pageAttributeInputSchema.safeParse({ bookmark: null });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.bookmark).toBeNull();
  });

  it('3項目すべて同時に指定できる', () => {
    const result = pageAttributeInputSchema.safeParse({
      type: 'FrontCover',
      doublePage: true,
      bookmark: '表紙'
    });
    expect(result.success).toBe(true);
  });
});
