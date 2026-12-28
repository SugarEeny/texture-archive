import { describe, expect, it } from 'vitest';
import { extractFileMetadata } from './extractFileMetadata';
import { makeEpubFile, makeZipFile } from '../../test-utils/makeZipFile';

const COMIC_INFO = `<?xml version="1.0"?>
  <ComicInfo>
    <Series>魔女の旅</Series>
    <Number>3</Number>
    <Writer>山田太郎</Writer>
  </ComicInfo>`;

// 音声パスの集約ロジックは extractAudioMetadata.test.ts で読み取り役を差し替えて検証する
describe('extractFileMetadata', () => {
  it('cbz 同梱の ComicInfo.xml を読む', async () => {
    const cbz = await makeZipFile('魔女の旅_03.cbz', {
      'ComicInfo.xml': COMIC_INFO,
      '001.jpg': 'dummy'
    });

    const result = await extractFileMetadata([cbz]);

    expect(result).toMatchObject({
      source: 'comicinfo',
      title: '魔女の旅',
      volNumber: 3,
      creators: [{ name: '山田太郎', sourceRole: 'Writer' }]
    });
  });

  it('ComicInfo.xml を含まない cbz では null', async () => {
    const cbz = await makeZipFile('画集.cbz', { '001.jpg': 'dummy' });

    expect(await extractFileMetadata([cbz])).toBeNull();
  });

  it('epub の OPF を読む', async () => {
    const opf = `<?xml version="1.0"?>
      <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
        <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
          <dc:title>魔女の旅</dc:title>
          <dc:publisher>さんぷる社</dc:publisher>
        </metadata>
      </package>`;
    const epub = await makeEpubFile('majo.epub', opf);

    expect(await extractFileMetadata([epub])).toMatchObject({
      source: 'epub',
      title: '魔女の旅',
      publisher: 'さんぷる社'
    });
  });

  it('対象外のファイルしか無ければ null', async () => {
    const png = new File(['dummy'], '001.png', { type: 'image/png' });

    expect(await extractFileMetadata([png])).toBeNull();
    expect(await extractFileMetadata([])).toBeNull();
  });
});
