/**
 * ライセンス文を同梱していない部品に添える、GPL 系の標準の全文。
 * MIT などは文面に著作権者の名前が要るので、ここでは埋めない（作れない）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { trimBlankLines } from './licenseText';

const DIR = 'scripts/licenses/texts';
const FILES: Record<string, readonly string[]> = {
  'GPL-2.0': ['GPL-2.0.txt'],
  'GPL-3.0': ['GPL-3.0.txt'],
  'LGPL-2.1': ['LGPL-2.1.txt'],
  // LGPL-3.0 は GPL-3.0 に条件を足す形で書かれている
  'LGPL-3.0': ['LGPL-3.0.txt', 'GPL-3.0.txt']
};

export function standardTextReader(root: string): (license: string) => string | null {
  return (license) => {
    const files = FILES[license.replace(/-(?:only|or-later)$/, '')];
    if (!files) return null;
    return files
      .map((f) => trimBlankLines(fs.readFileSync(path.join(root, DIR, f), 'utf8')))
      .join('\n\n');
  };
}
