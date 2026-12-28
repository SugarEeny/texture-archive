import { describe, it, expect } from 'vitest';
import { normalizeSourceRole } from './normalizeSourceRole';
import { normalizeSourceTerm } from '../siteTerms/normalizeSourceTerm';

describe('normalizeSourceRole', () => {
  it('前後の空白を落とす（半角・全角スペース・タブ・改行）', () => {
    expect(normalizeSourceRole('  原作  ')).toBe('原作');
    expect(normalizeSourceRole('　原作　')).toBe('原作');
    expect(normalizeSourceRole('\t原作\n')).toBe('原作');
  });

  it('NFD を NFC に寄せる', () => {
    // 濁点付き（プ・デ）を含むので NFD にすると別文字列になる。ソース直書きは編集経路で NFC 化され得るため明示構築する
    const nfc = 'プロデュース'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);

    expect(normalizeSourceRole(nfd)).toBe(nfc);
  });

  it('大小は畳まない（CV と cv は別の鍵になる）', () => {
    // 畳むと管理画面に出る表記が拡張の送った姿と食い違う（設計判断の固定）
    expect(normalizeSourceRole('CV')).toBe('CV');
    expect(normalizeSourceRole('cv')).toBe('cv');
    expect(normalizeSourceRole('CV')).not.toBe(normalizeSourceRole('cv'));
  });

  it('内部の空白は保つ', () => {
    expect(normalizeSourceRole('原作 / 作画')).toBe('原作 / 作画');
    expect(normalizeSourceRole('原作　作画')).toBe('原作　作画');
  });

  it('冪等（2 回通しても同じ）', () => {
    const once = normalizeSourceRole(`  ${'プロデュース'.normalize('NFD')}  `);
    expect(normalizeSourceRole(once)).toBe(once);
  });

  it('空白だけなら空文字になる（空を弾くのは呼び出し側の zod）', () => {
    expect(normalizeSourceRole('   ')).toBe('');
  });

  it('採録の用語表記の正規化（normalizeSourceTerm）と同じ実装である', () => {
    // 役割と用語（作品形式・レーティング）で規則が食い違うと、採録のいろいろな種目で
    // 「同じ見た目の表記なのに片方だけ引ける」というつまずきが起きるため、
    // siteTerms/normalizeSourceTerm.ts はこの関数をそのまま再エクスポートしている。
    // 参照が同一であることを固定し、将来コピーへ書き換えられても検知できるようにする
    expect(normalizeSourceTerm).toBe(normalizeSourceRole);
  });
});
