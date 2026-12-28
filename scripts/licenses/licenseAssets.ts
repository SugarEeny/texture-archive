/** 集めたライセンスを、配信するファイル（一覧 1 つ + 全文）の形にする */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { LicenseEntry, LicenseIndex } from '../../src/types/licenses';
import { BUNDLED_SOFTWARE } from './bundledSoftware';
import { collectPackages } from './collectPackages';
import { trimBlankLines } from './licenseText';
import { standardTextReader } from './standardTexts';

type Source = Omit<LicenseEntry, 'textId'> & { text: string | null };

interface Input {
  appText: string;
  bundled: readonly Source[];
  packages: readonly Source[];
}

/** ファイル名 → 中身。同じ文面は 1 つのファイルになる（名前が中身のハッシュ） */
export function buildLicenseAssets({ appText, bundled, packages }: Input): Map<string, string> {
  const files = new Map<string, string>();
  const addText = (text: string): string => {
    const id = createHash('sha256').update(text).digest('hex').slice(0, 16);
    files.set(`${id}.txt`, text);
    return id;
  };
  const toEntry = ({ text, ...rest }: Source): LicenseEntry => ({
    ...rest,
    textId: text === null ? null : addText(text)
  });
  const index: LicenseIndex = {
    appTextId: addText(appText),
    bundled: bundled.map(toEntry),
    packages: packages.map(toEntry)
  };
  files.set('index.json', JSON.stringify(index));
  return files;
}

export function readLicenseAssets(root: string): Map<string, string> {
  const read = (file: string) => trimBlankLines(fs.readFileSync(path.join(root, file), 'utf8'));
  return buildLicenseAssets({
    appText: read('LICENSE'),
    bundled: BUNDLED_SOFTWARE.map(({ textFile, ...rest }) => ({
      ...rest,
      text: textFile === null ? null : read(textFile)
    })),
    packages: collectPackages(root, standardTextReader(root))
  });
}
