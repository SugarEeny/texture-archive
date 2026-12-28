import { describe, it, expect } from 'vitest';
import {
  INFO_ITEM_OPTIONS,
  formatDocumentPageLabel,
  resolveInfoSlot,
  type InfoSlotContext
} from './infoSlots';

const ctx: InfoSlotContext = {
  title: '吾輩は猫である',
  chapter: '第三章',
  clock: '12:34',
  globalPage: 42,
  secondPage: null,
  writingMode: 'horizontal',
  totalPages: 340,
  isTotalExact: true,
  progressPercent: 37,
  progressDisplay: 'page'
};

describe('resolveInfoSlot', () => {
  it("'none' は空文字（呼び出し側は何も描かない）", () => {
    expect(resolveInfoSlot('none', ctx)).toBe('');
  });

  it('各項目を解決する', () => {
    expect(resolveInfoSlot('title', ctx)).toBe('吾輩は猫である');
    expect(resolveInfoSlot('chapter', ctx)).toBe('第三章');
    expect(resolveInfoSlot('clock', ctx)).toBe('12:34');
    expect(resolveInfoSlot('page', ctx)).toBe('42 / 340');
  });

  it('総ページ数が未確定なら「約」を付す（下部バーと同じ表記）', () => {
    expect(resolveInfoSlot('page', { ...ctx, isTotalExact: false })).toBe('42 / 約340');
  });

  // 見開きでも分母は物理ページ数のまま（単ページ↔見開きで総数が変わらない）
  it('見開きは2ページ分を並記する', () => {
    expect(resolveInfoSlot('page', { ...ctx, secondPage: 43 })).toBe('42 - 43 / 340');
  });

  it('見開きの縦書きは物理配置の順（左→右）に反転する', () => {
    expect(resolveInfoSlot('page', { ...ctx, secondPage: 43, writingMode: 'vertical' })).toBe(
      '43 - 42 / 340'
    );
  });

  it('見開きでも文書末尾（2ページ目なし）は1ページ分だけ出す', () => {
    expect(resolveInfoSlot('page', { ...ctx, secondPage: null })).toBe('42 / 340');
  });
});

// 画像ビューアの pageGrouping（formatPageLabel / orderPagesForDisplay）と同じ書式・同じ規約。
// utils → hooks の依存を作らないため独立して持つ（変えるときは両方揃えること）
describe('formatDocumentPageLabel', () => {
  it('単ページはページ番号のみ', () => {
    expect(formatDocumentPageLabel(5, null, 'horizontal')).toBe('5');
    expect(formatDocumentPageLabel(5, null, 'vertical')).toBe('5');
  });

  it('横書き(LTR)は若いページが左', () => {
    expect(formatDocumentPageLabel(2, 3, 'horizontal')).toBe('2 - 3');
  });

  it('縦書き(RTL)は若いページが右なので並びが反転する', () => {
    expect(formatDocumentPageLabel(2, 3, 'vertical')).toBe('3 - 2');
  });

  it('章が無い（見出しの無い txt 等）なら空文字', () => {
    expect(resolveInfoSlot('chapter', { ...ctx, chapter: null })).toBe('');
  });

  it('総ページ数が 0（未ロード）なら空文字', () => {
    expect(resolveInfoSlot('page', { ...ctx, totalPages: 0 })).toBe('');
  });

  it("進捗表示が 'percent'（連続スクロールの既定）ならページ枠は進捗率になる", () => {
    expect(resolveInfoSlot('page', { ...ctx, progressDisplay: 'percent' })).toBe('37%');
  });

  it("進捗表示が 'percent' なら総ページ数が未確定でも出せる", () => {
    expect(resolveInfoSlot('page', { ...ctx, progressDisplay: 'percent', totalPages: 0 })).toBe(
      '37%'
    );
  });
});

describe('INFO_ITEM_OPTIONS', () => {
  it('5項目（なし + 4種）を日本語ラベル付きで提供する', () => {
    expect(INFO_ITEM_OPTIONS.map((o) => o.value)).toEqual([
      'none',
      'title',
      'chapter',
      'page',
      'clock'
    ]);
    for (const o of INFO_ITEM_OPTIONS) {
      expect(o.label.length).toBeGreaterThan(0);
    }
  });
});
