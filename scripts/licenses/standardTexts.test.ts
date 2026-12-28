// @vitest-environment node
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { standardTextReader } from './standardTexts';

const read = standardTextReader(path.resolve(import.meta.dirname, '../..'));

describe('standardTextReader', () => {
  it('GPL 系の表記から標準の全文を引く（-only / -or-later は問わない）', () => {
    expect(read('GPL-2.0-only')).toMatch(/GNU GENERAL PUBLIC LICENSE\s+Version 2, June 1991/);
    expect(read('GPL-3.0')).toMatch(/GNU GENERAL PUBLIC LICENSE\s+Version 3, 29 June 2007/);
    expect(read('LGPL-2.1')).toMatch(/LESSER GENERAL PUBLIC LICENSE\s+Version 2.1/);
  });

  it('LGPL-3.0 は GPL-3.0 に条件を足す形なので、両方の全文を返す', () => {
    const text = read('LGPL-3.0-or-later');
    expect(text).toMatch(/GNU LESSER GENERAL PUBLIC LICENSE\s+Version 3/);
    expect(text).toMatch(/GNU GENERAL PUBLIC LICENSE\s+Version 3/);
  });

  it('著作権者の表示が要るもの（MIT など）は、標準の文面で埋めない', () => {
    expect(read('MIT')).toBeNull();
    expect(read('不明')).toBeNull();
  });
});
