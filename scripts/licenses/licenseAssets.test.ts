// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LicenseIndex } from '../../src/types/licenses';
import { BUNDLED_SOFTWARE } from './bundledSoftware';
import { buildLicenseAssets } from './licenseAssets';

const REPO = path.resolve(import.meta.dirname, '../..');
const readRepo = (file: string) => fs.readFileSync(path.join(REPO, file), 'utf8');

describe('buildLicenseAssets', () => {
  const pkg = { version: '1.0.0', license: 'MIT', url: 'https://example.com/' };
  const files = buildLicenseAssets({
    appText: 'AGPL text',
    bundled: [{ ...pkg, name: 'tusd', text: 'same text' }],
    packages: [
      { ...pkg, name: 'a', text: 'same text' },
      { ...pkg, name: 'b', text: 'other text' },
      { ...pkg, name: 'c', text: null }
    ]
  });
  const index = JSON.parse(files.get('index.json')!) as LicenseIndex;

  it('一覧から全文のファイルを引ける', () => {
    expect(files.get(`${index.appTextId}.txt`)).toBe('AGPL text');
    expect(files.get(`${index.packages[1].textId}.txt`)).toBe('other text');
    expect(index.packages[2]).toEqual({ ...pkg, name: 'c', textId: null });
  });

  it('同じ文面は 1 つのファイルにまとめる', () => {
    expect(index.packages[0].textId).toBe(index.bundled[0].textId);
    expect(files.size).toBe(1 + 3);
  });
});

describe('BUNDLED_SOFTWARE（実際の一覧）', () => {
  const notices = readRepo('THIRD_PARTY_NOTICES.md');
  /** 見出しの下にある表の 1 列目 */
  const namesUnder = (heading: string) =>
    notices
      .split(`## ${heading}\n`)[1]
      .split('\n## ')[0]
      .split('\n')
      .filter((line) => line.startsWith('| ') && !line.startsWith('| 名前'))
      .map((line) => line.split('|')[1].trim());

  it('THIRD_PARTY_NOTICES.md に書いたものが、すべてアプリの一覧にもある', () => {
    const documented = [
      ...namesUnder('このリポジトリに含まれるもの'),
      ...namesUnder('Docker のイメージに入るもの')
    ].filter((name) => !name.includes('テスト用'));
    expect(documented.length).toBeGreaterThan(5);
    const missing = documented.filter(
      (cell) => !BUNDLED_SOFTWARE.some((s) => cell.includes(s.name))
    );
    expect(missing).toEqual([]);
    expect(BUNDLED_SOFTWARE.length).toBeGreaterThanOrEqual(documented.length);
  });

  it('全文のファイルが実在し、版は THIRD_PARTY_NOTICES.md と同じ', () => {
    for (const s of BUNDLED_SOFTWARE) {
      if (s.textFile) expect(readRepo(s.textFile).trim().length).toBeGreaterThan(100);
      if (s.version) expect(notices).toContain(s.version.split('（')[0]);
    }
  });

  it('shadcn/ui の全文は THIRD_PARTY_NOTICES.md に載せたものと同じ', () => {
    const text = readRepo('scripts/licenses/texts/shadcn-ui.txt').trim();
    expect(notices.split('## shadcn/ui\n')[1].trim()).toBe(text);
  });
});
