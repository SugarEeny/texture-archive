import { describe, it, expect } from 'vitest';
import { buildPromotePreview, type PromoteFamilyItem } from './promotePreview';

const item = (over: Partial<PromoteFamilyItem> & { id: number }): PromoteFamilyItem => ({
  isMain: false,
  title: `T${over.id}`,
  label: null,
  typeName: '漫画',
  summary: '',
  ...over
});

const main = item({ id: 1, isMain: true, title: '放課後の秘密 第1巻', summary: '120 ページ' });
const cg = item({ id: 2, title: '描き下ろし', label: '描き下ろし差分', typeName: 'CG集' });
const memo = item({ id: 3, title: 'x', label: '制作メモ', typeName: '記事' });

describe('buildPromotePreview', () => {
  it('入れ替え前は 本体 / 差分 1 / 差分 2 の順で、バリアントの名前はラベル優先', () => {
    const p = buildPromotePreview([main, cg, memo], 3)!;
    expect(p.before.map((r) => [r.role, r.name, r.detail])).toEqual([
      ['本体', '放課後の秘密 第1巻', '漫画 · 120 ページ'],
      ['差分 1', '描き下ろし差分', 'CG集'],
      ['差分 2', '制作メモ', '記事']
    ]);
  });

  it('入れ替え後は 新本体 → 旧本体（差分 1）→ 他の順。新本体は旧本体の題名を持つ', () => {
    const p = buildPromotePreview([main, cg, memo], 3)!;
    expect(p.after.map((r) => [r.id, r.role, r.name, r.isNew])).toEqual([
      [3, '本体', '放課後の秘密 第1巻', true],
      [1, '差分 1', '放課後の秘密 第1巻', false],
      [2, '差分 2', '描き下ろし差分', false]
    ]);
    expect(p.newMainName).toBe('制作メモ');
    expect(p.oldMainName).toBe('放課後の秘密 第1巻');
  });

  it('旧本体にラベルがあれば差分 1 の名前はそのラベル', () => {
    const labeled = { ...main, label: '初版' };
    const p = buildPromotePreview([labeled, cg], 2)!;
    expect(p.after[1].name).toBe('初版');
  });

  it('対象が本体 / 家族に無い / 本体が無いときは null', () => {
    expect(buildPromotePreview([main, cg], 1)).toBeNull();
    expect(buildPromotePreview([main, cg], 99)).toBeNull();
    expect(buildPromotePreview([cg, memo], 2)).toBeNull();
  });
});
