import { describe, expect, it } from 'vitest';
import { parseEpubMetadata } from './parseEpubMetadata';

/** EPUB2 系: 役割は dc:creator の opf:role 属性で表す */
const EPUB2_OPF = `<?xml version="1.0"?>
  <package xmlns="http://www.idpf.org/2007/opf" version="2.0">
    <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"
              xmlns:opf="http://www.idpf.org/2007/opf">
      <dc:title>魔女の旅</dc:title>
      <dc:creator opf:role="aut">山田太郎</dc:creator>
      <dc:creator opf:role="ill">鈴木花子</dc:creator>
    </metadata>
  </package>`;

describe('parseEpubMetadata', () => {
  it('dc:title と opf:role 付きの dc:creator を取り出す', () => {
    const result = parseEpubMetadata(EPUB2_OPF);

    expect(result?.source).toBe('epub');
    expect(result?.title).toBe('魔女の旅');
    expect(result?.creators).toEqual([
      { name: '山田太郎', sourceRole: 'aut' },
      { name: '鈴木花子', sourceRole: 'ill' }
    ]);
  });

  // EPUB3 は opf:role 属性を廃し、meta refines で役割を後付けする
  it('EPUB3 の meta refines から役割表記を解決する', () => {
    const opf = `<?xml version="1.0"?>
      <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
        <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
          <dc:title>魔女の旅</dc:title>
          <dc:creator id="c01">山田太郎</dc:creator>
          <meta refines="#c01" property="role" scheme="marc:relators">ill</meta>
        </metadata>
      </package>`;

    expect(parseEpubMetadata(opf)?.creators).toEqual([{ name: '山田太郎', sourceRole: 'ill' }]);
  });

  it('役割指定が無い dc:creator は空の役割表記になる', () => {
    const opf = `<?xml version="1.0"?>
      <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
        <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
          <dc:creator>山田太郎</dc:creator>
        </metadata>
      </package>`;

    expect(parseEpubMetadata(opf)?.creators).toEqual([{ name: '山田太郎', sourceRole: '' }]);
  });

  it('dc:publisher と複数の dc:subject を取り出す', () => {
    const opf = `<?xml version="1.0"?>
      <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
        <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
          <dc:publisher>さんぷる社</dc:publisher>
          <dc:subject>ファンタジー</dc:subject>
          <dc:subject>冒険</dc:subject>
          <dc:subject>ファンタジー</dc:subject>
        </metadata>
      </package>`;

    const result = parseEpubMetadata(opf);

    expect(result?.publisher).toBe('さんぷる社');
    expect(result?.tagNames).toEqual(['ファンタジー', '冒険']);
  });

  it('dc:date を YYYY-MM-DD に正規化する', () => {
    const dated = (value: string) => `<?xml version="1.0"?>
      <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
        <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:date>${value}</dc:date></metadata>
      </package>`;

    expect(parseEpubMetadata(dated('2020-05-03'))?.releaseDate).toBe('2020-05-03');
    expect(parseEpubMetadata(dated('2020-05-03T09:00:00Z'))?.releaseDate).toBe('2020-05-03');
    expect(parseEpubMetadata(dated('2020'))?.releaseDate).toBe('2020-01-01');
    expect(parseEpubMetadata(dated('いつか'))?.releaseDate).toBeUndefined();
  });

  it('belongs-to-collection をシリーズ名と巻数にする', () => {
    const opf = `<?xml version="1.0"?>
      <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
        <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
          <meta property="belongs-to-collection" id="col01">魔女の旅</meta>
          <meta refines="#col01" property="group-position">3</meta>
        </metadata>
      </package>`;

    const result = parseEpubMetadata(opf);

    expect(result?.seriesName).toBe('魔女の旅');
    expect(result?.volNumber).toBe(3);
  });

  it('package 要素が無ければ null を返す', () => {
    expect(parseEpubMetadata('<?xml version="1.0"?><other/>')).toBeNull();
    expect(parseEpubMetadata('壊れた <<<')).toBeNull();
  });
});
