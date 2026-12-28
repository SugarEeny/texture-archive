// epub から OPF（package document）のテキストを取り出す。
// パス解決は既存の epub ビューアーと同じ opfPathFromContainer を使う。

import { openZipEntries } from '../zipEntry';
import { opfPathFromContainer } from '../document/epub/parseOpf';

const CONTAINER_PATH = 'META-INF/container.xml';

export async function readEpubOpfXml(file: File): Promise<string | null> {
  try {
    const entries = await openZipEntries(file);
    const containerXml = await entries.getText(CONTAINER_PATH);
    if (!containerXml) return null;
    const opfPath = opfPathFromContainer(containerXml);
    return opfPath ? await entries.getText(opfPath) : null;
  } catch {
    return null;
  }
}
