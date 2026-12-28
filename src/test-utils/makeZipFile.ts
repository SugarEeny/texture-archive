// テストで実物の zip / cbz / epub を組み立てるヘルパー。
// zip 読み取りは自前モジュール（openZipEntries）なのでモックせず、本物のアーカイブを食わせる。

/** 名前 → テキスト内容のマップから zip の File を作る */
export async function makeZipFile(
  fileName: string,
  entries: Record<string, string>
): Promise<File> {
  const { ZipWriter, BlobWriter, TextReader } = await import('@zip.js/zip.js');
  const writer = new ZipWriter(new BlobWriter('application/zip'));
  for (const [name, content] of Object.entries(entries)) {
    await writer.add(name, new TextReader(content));
  }
  const blob = await writer.close();
  return new File([blob], fileName, { type: 'application/zip' });
}

/** container.xml を自動で添えた epub の File を作る */
export async function makeEpubFile(fileName: string, opfXml: string): Promise<File> {
  const container = `<?xml version="1.0"?>
    <container xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
      <rootfiles>
        <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
      </rootfiles>
    </container>`;
  return makeZipFile(fileName, {
    'META-INF/container.xml': container,
    'OEBPS/content.opf': opfXml
  });
}
