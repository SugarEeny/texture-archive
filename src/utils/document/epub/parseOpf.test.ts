import { describe, expect, it } from 'vitest';
import { opfPathFromContainer, parseOpf, resolveHref } from './parseOpf';

describe('opfPathFromContainer', () => {
  it('container.xml から OPF のパスを取り出す', () => {
    const xml = `<?xml version="1.0"?>
      <container xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
        <rootfiles>
          <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
        </rootfiles>
      </container>`;
    expect(opfPathFromContainer(xml)).toBe('OEBPS/content.opf');
  });

  it('rootfile が無ければ null', () => {
    expect(opfPathFromContainer('<container></container>')).toBeNull();
  });
});

describe('resolveHref', () => {
  it('OPF ディレクトリ基準で相対 href を解決する', () => {
    expect(resolveHref('OEBPS/content.opf', 'text/ch1.xhtml')).toBe('OEBPS/text/ch1.xhtml');
    expect(resolveHref('content.opf', 'ch1.xhtml')).toBe('ch1.xhtml');
    expect(resolveHref('OEBPS/content.opf', '../images/a.png')).toBe('images/a.png');
  });
});

describe('parseOpf', () => {
  const opf = `<?xml version="1.0"?>
    <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
      <manifest>
        <item id="ch1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
        <item id="ch2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>
        <item id="img1" href="images/a.png" media-type="image/png"/>
        <item id="css" href="style.css" media-type="text/css"/>
      </manifest>
      <spine>
        <itemref idref="ch1"/>
        <itemref idref="ch2"/>
      </spine>
    </package>`;

  it('spine 順に xhtml のパス一覧を返す', () => {
    const result = parseOpf('OEBPS/content.opf', opf);
    expect(result.spinePaths).toEqual(['OEBPS/text/ch1.xhtml', 'OEBPS/text/ch2.xhtml']);
  });

  it('画像 manifest を href→media-type で返す', () => {
    const result = parseOpf('OEBPS/content.opf', opf);
    expect(result.imagePaths.get('OEBPS/images/a.png')).toBe('image/png');
    expect(result.imagePaths.has('OEBPS/style.css')).toBe(false);
  });
});
