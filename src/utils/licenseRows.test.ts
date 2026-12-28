import { describe, expect, it } from 'vitest';
import { createMockLicenseIndex } from '@/test-utils/mockLicenses';
import { buildLicenseRows, type LicenseRow } from './licenseRows';

const index = createMockLicenseIndex();
const labels = (rows: LicenseRow[]) =>
  rows.map((r) => (r.kind === 'heading' ? `# ${r.label}` : r.entry.name));

describe('buildLicenseRows', () => {
  it('同梱のものと npm のパッケージを、見出しで分けて並べる', () => {
    expect(labels(buildLicenseRows(index, ''))).toEqual([
      '# 同梱・別プログラム',
      'tusd',
      '# npm パッケージ（3 件）',
      'hls.js',
      'isarray',
      'react'
    ]);
  });

  it('名前の一部で絞り込み、当たらない組は見出しごと消す。前後の空白と大文字小文字は見ない', () => {
    expect(labels(buildLicenseRows(index, ' HLS '))).toEqual([
      '# npm パッケージ（1 件）',
      'hls.js'
    ]);
    expect(buildLicenseRows(index, 'nai')).toEqual([]);
  });

  it('名前が同じで版が違うものを、別の行として見分けられる', () => {
    const [a, b] = [index.packages[0], { ...index.packages[0], version: '0.1.0' }];
    const keys = buildLicenseRows({ ...index, bundled: [], packages: [a, b] }, '').map(
      (r) => r.key
    );
    expect(new Set(keys).size).toBe(3);
  });
});
