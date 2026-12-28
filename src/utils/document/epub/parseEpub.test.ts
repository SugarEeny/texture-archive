import { describe, expect, it } from 'vitest';
import { hasValidOffsets } from '../offsetIndex';
import type { ZipEntries } from '../../zipEntry';
import { parseEpub } from './parseEpub';

function fakeEntries(files: Record<string, string>, blobs: Record<string, Blob> = {}): ZipEntries {
  return {
    names: [...Object.keys(files), ...Object.keys(blobs)],
    getText: async (name) => files[name] ?? null,
    getBlob: async (name) => blobs[name] ?? null
  };
}

const container = `<?xml version="1.0"?>
  <container xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
    <rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles>
  </container>`;

const opf = `<?xml version="1.0"?>
  <package xmlns="http://www.idpf.org/2007/opf">
    <manifest>
      <item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
      <item id="c2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
      <item id="i1" href="images/a.png" media-type="image/png"/>
    </manifest>
    <spine><itemref idref="c1"/><itemref idref="c2"/></spine>
  </package>`;

const ch1 = `<html xmlns="http://www.w3.org/1999/xhtml"><body>
  <h1>第一章</h1><p>吾輩は猫である</p></body></html>`;
const ch2 = `<html xmlns="http://www.w3.org/1999/xhtml"><body>
  <h1>第二章</h1><p>名前はまだ無い</p><img src="images/a.png" alt="絵"/></body></html>`;

describe('parseEpub', () => {
  it('spine 順に全 xhtml を連結しグローバル offset を通す', async () => {
    const entries = fakeEntries(
      { 'META-INF/container.xml': container, 'OEBPS/content.opf': opf, 'OEBPS/ch1.xhtml': ch1, 'OEBPS/ch2.xhtml': ch2 },
      { 'OEBPS/images/a.png': new Blob(['x']) }
    );
    const model = await parseEpub(entries);
    expect(model.blocks.map((b) => b.type)).toEqual([
      'heading',
      'paragraph',
      'heading',
      'paragraph',
      'image'
    ]);
    expect(hasValidOffsets(model.blocks)).toBe(true);
    expect(model.blocks[0].offset).toBe(0);
  });

  it('見出しから目次を自動生成する', async () => {
    const entries = fakeEntries({
      'META-INF/container.xml': container,
      'OEBPS/content.opf': opf,
      'OEBPS/ch1.xhtml': ch1,
      'OEBPS/ch2.xhtml': ch2
    });
    const model = await parseEpub(entries);
    expect(model.toc.map((t) => t.title)).toEqual(['第一章', '第二章']);
    expect(model.toc[1].offset).toBe(model.blocks[2].offset);
  });

  it('画像 Blob を imageKey で保持する', async () => {
    const blob = new Blob(['png']);
    const entries = fakeEntries(
      { 'META-INF/container.xml': container, 'OEBPS/content.opf': opf, 'OEBPS/ch1.xhtml': ch1, 'OEBPS/ch2.xhtml': ch2 },
      { 'OEBPS/images/a.png': blob }
    );
    const model = await parseEpub(entries);
    const imageBlock = model.blocks.find((b) => b.type === 'image');
    expect(imageBlock).toBeDefined();
    if (imageBlock && imageBlock.type === 'image') {
      expect(model.images.get(imageBlock.imageKey)).toBe(blob);
    }
  });

  // 実在の pandoc 製 epub（ごんぎつね）を模した構成:
  // BOM + XML 非適合の DOCTYPE + section 入れ子 + <p><img/></p> の挿絵
  it('pandoc 製（XML 非適合 DOCTYPE・段落内挿絵）の epub でも本文と挿絵を取り出す', async () => {
    const pandocOpf = `<?xml version="1.0"?>
      <package xmlns="http://www.idpf.org/2007/opf">
        <manifest>
          <item id="c1" href="Text/ch001.xhtml" media-type="application/xhtml+xml"/>
          <item id="i1" href="media/file0.jpg" media-type="image/jpeg"/>
        </manifest>
        <spine><itemref idref="c1"/></spine>
      </package>`;
    const pandocCh = `\uFEFF<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html[]>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
  <head><title>ごんぎつね</title></head>
  <body epub:type="bodymatter">
    <section id="一" class="level1">
      <h1>一</h1>
      <p>\u3000これは、私が小さいときにきいたお話です。</p>
      <p><img src="../media/file0.jpg" alt="ごん挿絵01" /></p>
    </section>
  </body>
</html>`;
    const blob = new Blob(['jpg']);
    const entries = fakeEntries(
      {
        'META-INF/container.xml': container,
        'OEBPS/content.opf': pandocOpf,
        'OEBPS/Text/ch001.xhtml': pandocCh
      },
      { 'OEBPS/media/file0.jpg': blob }
    );
    const model = await parseEpub(entries);
    expect(model.blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'image']);
    const image = model.blocks[2];
    expect(image.type === 'image' && model.images.get(image.imageKey)).toBe(blob);
    expect(hasValidOffsets(model.blocks)).toBe(true);
  });

  it('container.xml が無ければエラー', async () => {
    await expect(parseEpub(fakeEntries({}))).rejects.toThrow();
  });
});

describe('parseEpub 章区切りの改ページと章タイトルの字下げ', () => {
  /** spine 境界の規則を見出しの規則から切り離すため、見出しを持たない xhtml を後続に置く */
  const opfPlainSecond = `<?xml version="1.0"?>
    <package xmlns="http://www.idpf.org/2007/opf">
      <manifest>
        <item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
        <item id="c2" href="plain.xhtml" media-type="application/xhtml+xml"/>
      </manifest>
      <spine><itemref idref="c1"/><itemref idref="c2"/></spine>
    </package>`;
  const plain = `<html xmlns="http://www.w3.org/1999/xhtml"><body><p>後書き</p></body></html>`;

  /** 見出しの規則を spine 境界の規則から切り離すため、1ファイルに大見出しを2つ置く */
  const opfSingle = `<?xml version="1.0"?>
    <package xmlns="http://www.idpf.org/2007/opf">
      <manifest><item id="c1" href="all.xhtml" media-type="application/xhtml+xml"/></manifest>
      <spine><itemref idref="c1"/></spine>
    </package>`;

  const buildSingle = (body: string) =>
    fakeEntries({
      'META-INF/container.xml': container,
      'OEBPS/content.opf': opfSingle,
      'OEBPS/all.xhtml': `<html xmlns="http://www.w3.org/1999/xhtml"><body>${body}</body></html>`
    });

  it('spine（xhtml ファイル）境界の先頭ブロックに breakBefore を立てる', async () => {
    const model = await parseEpub(
      fakeEntries({
        'META-INF/container.xml': container,
        'OEBPS/content.opf': opfPlainSecond,
        'OEBPS/ch1.xhtml': ch1,
        'OEBPS/plain.xhtml': plain
      })
    );
    // 見出しを持たない xhtml の先頭段落でも spine 境界として改ページする
    expect(model.blocks[2]).toMatchObject({ type: 'paragraph', text: '後書き', breakBefore: true });
  });

  it('作品先頭のブロックには breakBefore を立てない', async () => {
    const model = await parseEpub(buildSingle('<h1>第一章</h1><p>本文</p>'));
    expect(model.blocks[0]).not.toHaveProperty('breakBefore');
  });

  it('ファイル途中の level 1 見出しの直前でも改ページする', async () => {
    const model = await parseEpub(buildSingle('<h1>第一章</h1><p>本文</p><h1>第二章</h1><p>本文2</p>'));
    expect(model.blocks[2]).toMatchObject({ type: 'heading', level: 1, text: '第二章', breakBefore: true });
  });

  it('章タイトル（level 1 見出し）を 2em 字下げする', async () => {
    const model = await parseEpub(buildSingle('<h1>第一章</h1><p>本文</p>'));
    expect(model.blocks[0]).toMatchObject({ type: 'heading', level: 1, indent: 2 });
  });

  it('level 2/3 見出しには breakBefore も字下げも与えない', async () => {
    const model = await parseEpub(buildSingle('<h1>第一章</h1><p>本文</p><h3>第一節</h3>'));
    expect(model.blocks[2]).toMatchObject({ type: 'heading', level: 2, text: '第一節' });
    expect(model.blocks[2]).not.toHaveProperty('breakBefore');
    expect(model.blocks[2]).not.toHaveProperty('indent');
  });

  it('spine 境界と level 1 見出しが同位置でも改ページは1回だけでブロックを増やさない', async () => {
    const model = await parseEpub(
      fakeEntries({
        'META-INF/container.xml': container,
        'OEBPS/content.opf': opf,
        'OEBPS/ch1.xhtml': ch1,
        'OEBPS/ch2.xhtml': ch2
      })
    );
    // ch2 の先頭 = spine 境界かつ h1。boolean なので二重にならず、白紙ページ用のブロックも増えない
    expect(model.blocks[2].breakBefore).toBe(true);
    expect(model.blocks).toHaveLength(5);
    // 描画専用フラグは正準形に参加しない
    expect(hasValidOffsets(model.blocks)).toBe(true);
  });
});

describe('parseEpub エントリ読み出しの並列発行', () => {
  it('1件目の xhtml が未解決でも全 spine の getText を発行し、spine 順にモデルを組む', async () => {
    const texts: Record<string, string> = {
      'META-INF/container.xml': container,
      'OEBPS/content.opf': opf,
      'OEBPS/ch1.xhtml': ch1,
      'OEBPS/ch2.xhtml': ch2
    };
    const resolvers = new Map<string, (text: string | null) => void>();
    const issued: string[] = [];
    const entries: ZipEntries = {
      names: Object.keys(texts),
      // container / opf は spine 解決の前提なので即解決し、spine xhtml のみ手動 resolve で保留する
      getText: (name) => {
        if (!name.endsWith('.xhtml')) return Promise.resolve(texts[name] ?? null);
        issued.push(name);
        return new Promise((resolve) => resolvers.set(name, resolve));
      },
      getBlob: async () => null
    };
    const modelPromise = parseEpub(entries);
    // container → opf の解決に必要な microtask だけ流す（spine の完了は待たない）
    for (let i = 0; i < 10; i++) await Promise.resolve();
    // 直列実装では ch1 が未解決の間 ch2 は発行されない → ここで red になる
    expect(issued).toEqual(['OEBPS/ch1.xhtml', 'OEBPS/ch2.xhtml']);
    resolvers.get('OEBPS/ch1.xhtml')!(ch1);
    resolvers.get('OEBPS/ch2.xhtml')!(ch2);
    const model = await modelPromise;
    expect(model.blocks.map((b) => b.type)).toEqual([
      'heading',
      'paragraph',
      'heading',
      'paragraph',
      'image'
    ]);
    expect(model.toc.map((t) => t.title)).toEqual(['第一章', '第二章']);
    expect(hasValidOffsets(model.blocks)).toBe(true);
  });

  it('1件目の画像が未解決でも全画像の getBlob を発行する', async () => {
    const opfTwoImages = `<?xml version="1.0"?>
      <package xmlns="http://www.idpf.org/2007/opf">
        <manifest>
          <item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
          <item id="i1" href="images/a.png" media-type="image/png"/>
          <item id="i2" href="images/b.png" media-type="image/png"/>
        </manifest>
        <spine><itemref idref="c1"/></spine>
      </package>`;
    const texts: Record<string, string> = {
      'META-INF/container.xml': container,
      'OEBPS/content.opf': opfTwoImages,
      'OEBPS/ch1.xhtml': ch1
    };
    const blobs = new Map<string, Blob>([
      ['OEBPS/images/a.png', new Blob(['a'])],
      ['OEBPS/images/b.png', new Blob(['b'])]
    ]);
    const resolvers = new Map<string, (blob: Blob | null) => void>();
    const issued: string[] = [];
    const entries: ZipEntries = {
      names: [...Object.keys(texts), ...blobs.keys()],
      getText: async (name) => texts[name] ?? null,
      getBlob: (name) => {
        issued.push(name);
        return new Promise((resolve) => resolvers.set(name, resolve));
      }
    };
    const modelPromise = parseEpub(entries);
    for (let i = 0; i < 10; i++) await Promise.resolve();
    // 直列実装では a.png が未解決の間 b.png は発行されない → ここで red になる
    expect(issued).toEqual(['OEBPS/images/a.png', 'OEBPS/images/b.png']);
    for (const [name, resolve] of resolvers) resolve(blobs.get(name) ?? null);
    const model = await modelPromise;
    expect(model.images.get('OEBPS/images/a.png')).toBe(blobs.get('OEBPS/images/a.png'));
    expect(model.images.get('OEBPS/images/b.png')).toBe(blobs.get('OEBPS/images/b.png'));
  });
});
