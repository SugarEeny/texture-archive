import { describe, expect, it } from 'vitest';
import { findEpubCoverPath, extractCoverImageFile } from './coverImage';
import { makeZipFile } from '../../test-utils/makeZipFile';

describe('findEpubCoverPath', () => {
  it('EPUB3 の properties="cover-image" から解決する', () => {
    const opf = `<?xml version="1.0"?>
      <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
        <manifest>
          <item id="c" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>
          <item id="p1" href="text/p1.xhtml" media-type="application/xhtml+xml"/>
        </manifest>
      </package>`;

    expect(findEpubCoverPath('OEBPS/content.opf', opf)).toBe('OEBPS/images/cover.jpg');
  });

  // EPUB2 は manifest に印を付けられないので metadata 側から id を指す
  it('EPUB2 の meta name="cover" から manifest を引く', () => {
    const opf = `<?xml version="1.0"?>
      <package xmlns="http://www.idpf.org/2007/opf" version="2.0">
        <metadata><meta name="cover" content="cover-img"/></metadata>
        <manifest>
          <item id="cover-img" href="cover.png" media-type="image/png"/>
        </manifest>
      </package>`;

    expect(findEpubCoverPath('OEBPS/content.opf', opf)).toBe('OEBPS/cover.png');
  });

  it('表紙の指定が無ければ null', () => {
    const opf = `<?xml version="1.0"?>
      <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
        <manifest><item id="p1" href="p1.xhtml" media-type="application/xhtml+xml"/></manifest>
      </package>`;

    expect(findEpubCoverPath('content.opf', opf)).toBeNull();
  });

  it('画像でない item を指していても採用しない', () => {
    const opf = `<?xml version="1.0"?>
      <package xmlns="http://www.idpf.org/2007/opf" version="2.0">
        <metadata><meta name="cover" content="p1"/></metadata>
        <manifest><item id="p1" href="p1.xhtml" media-type="application/xhtml+xml"/></manifest>
      </package>`;

    expect(findEpubCoverPath('content.opf', opf)).toBeNull();
  });
});

describe('extractCoverImageFile', () => {
  const OPF = `<?xml version="1.0"?>
    <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
      <manifest>
        <item id="c" href="cover.png" media-type="image/png" properties="cover-image"/>
      </manifest>
    </package>`;

  const CONTAINER = `<?xml version="1.0"?>
    <container xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
      <rootfiles>
        <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
      </rootfiles>
    </container>`;

  it('epub の表紙画像をファイルとして取り出す', async () => {
    const epub = await makeZipFile('majo.epub', {
      'META-INF/container.xml': CONTAINER,
      'OEBPS/content.opf': OPF,
      'OEBPS/cover.png': 'PNG-BYTES'
    });

    const cover = await extractCoverImageFile(epub);

    expect(cover?.name).toBe('cover.png');
    expect(await cover?.text()).toBe('PNG-BYTES');
  });

  it('表紙が無い epub では null', async () => {
    const epub = await makeZipFile('majo.epub', {
      'META-INF/container.xml': CONTAINER,
      'OEBPS/content.opf': `<?xml version="1.0"?>
        <package xmlns="http://www.idpf.org/2007/opf" version="3.0"><manifest/></package>`
    });

    expect(await extractCoverImageFile(epub)).toBeNull();
  });

  it('対象外の拡張子では null', async () => {
    expect(await extractCoverImageFile(new File(['x'], 'a.png'))).toBeNull();
  });
});
