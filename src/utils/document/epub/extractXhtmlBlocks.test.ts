import { describe, expect, it } from 'vitest';
import { hasValidOffsets } from '../offsetIndex';
import { extractXhtmlBlocks } from './extractXhtmlBlocks';

describe('extractXhtmlBlocks', () => {
  it('段落と見出しをブロック化し、CSS/class は無視する', () => {
    const xhtml = `<html xmlns="http://www.w3.org/1999/xhtml"><body>
      <h1 class="title" style="color:red">第一章</h1>
      <p>これは本文です。</p>
    </body></html>`;
    const blocks = extractXhtmlBlocks(xhtml, 'text/ch1.xhtml', new Map());
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph']);
    expect(blocks[0]).toMatchObject({ type: 'heading', level: 1, text: '第一章', offset: 0 });
    expect(blocks[1].text).toBe('これは本文です。');
    expect(hasValidOffsets(blocks)).toBe(true);
  });

  it('ruby/rt をルビ範囲に変換する（rt はテキストに含めない）', () => {
    const xhtml = `<html xmlns="http://www.w3.org/1999/xhtml"><body>
      <p>吾輩は<ruby>猫<rt>ねこ</rt></ruby>である</p>
    </body></html>`;
    const blocks = extractXhtmlBlocks(xhtml, 'a.xhtml', new Map());
    expect(blocks[0].text).toBe('吾輩は猫である');
    expect(blocks[0].rubies).toEqual([{ start: 3, end: 4, ruby: 'ねこ' }]);
  });

  it('em/strong を装飾に変換する', () => {
    const xhtml = `<html xmlns="http://www.w3.org/1999/xhtml"><body>
      <p>これは<strong>重要</strong>です</p>
    </body></html>`;
    const blocks = extractXhtmlBlocks(xhtml, 'a.xhtml', new Map());
    expect(blocks[0].decorations).toEqual([{ start: 3, end: 5, kind: 'bold' }]);
  });

  it('img を画像ブロックに変換する（imageKey は解決済みパス）', () => {
    const resolver = new Map([['text/../images/a.png', 'images/a.png']]);
    const xhtml = `<html xmlns="http://www.w3.org/1999/xhtml"><body>
      <p>前</p>
      <img src="../images/a.png" alt="挿絵"/>
    </body></html>`;
    const blocks = extractXhtmlBlocks(xhtml, 'text/ch.xhtml', resolver);
    const image = blocks.find((b) => b.type === 'image');
    expect(image).toMatchObject({ type: 'image', imageKey: 'images/a.png', alt: '挿絵' });
    expect(image!.text).toBe('￼');
  });

  it('段落内の img も画像ブロックにする（<p><img/></p> は epub の挿絵の一般形）', () => {
    const xhtml = `<html xmlns="http://www.w3.org/1999/xhtml"><body>
      <p>前</p>
      <p><img src="../media/file1.jpg" alt="挿絵01"/></p>
      <p><img src="../media/file2.jpg" alt="挿絵02"/>図の説明</p>
    </body></html>`;
    const blocks = extractXhtmlBlocks(xhtml, 'Text/ch.xhtml', new Map());
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'image', 'image', 'paragraph']);
    expect(blocks[1]).toMatchObject({ imageKey: 'media/file1.jpg', alt: '挿絵01' });
    // 画像 → キャプションの順で出す
    expect(blocks[2]).toMatchObject({ imageKey: 'media/file2.jpg', alt: '挿絵02' });
    expect(blocks[3].text).toBe('図の説明');
    expect(hasValidOffsets(blocks)).toBe(true);
  });

  it('XML 非適合の XHTML（pandoc の <!DOCTYPE html[]>）でも本文を抽出する', () => {
    // 厳格な XML パースでは 2行目 15列目の `[` で失敗する。DOMParser は throw せず
    // parsererror 文書を返すため、検出せずに走査するとエラーメッセージが本文になる
    const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html[]>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
  <head><title>ごんぎつね</title></head>
  <body epub:type="bodymatter">
    <section id="一" class="level1">
      <h1>一</h1>
      <p>これは、私が小さいときにきいたお話です。</p>
      <p><img src="../media/file1.jpg" alt="ごん挿絵01"/></p>
    </section>
  </body>
</html>`;
    const blocks = extractXhtmlBlocks(xhtml, 'OEBPS/Text/ch002.xhtml', new Map());
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'image']);
    expect(blocks[0].text).toBe('一');
    expect(blocks[1].text).toBe('これは、私が小さいときにきいたお話です。');
    expect(blocks[2]).toMatchObject({ imageKey: 'OEBPS/media/file1.jpg' });
    // ブラウザのパースエラーメッセージが本文に混入しない
    expect(blocks.some((b) => /parsererror|error on line/i.test(b.text))).toBe(false);
  });

  it('非整形（閉じタグ欠落）でも HTML パーサ退避で本文を抽出する', () => {
    const xhtml = `<html xmlns="http://www.w3.org/1999/xhtml"><body>
      <p>閉じていない段落
      <p>次の段落</p>
    </body></html>`;
    const blocks = extractXhtmlBlocks(xhtml, 'a.xhtml', new Map());
    expect(blocks.map((b) => b.text)).toEqual(['閉じていない段落', '次の段落']);
  });

  it('先頭 BOM 付きでもパースできる', () => {
    const xhtml = `\uFEFF<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><body><p>本文</p></body></html>`;
    const blocks = extractXhtmlBlocks(xhtml, 'a.xhtml', new Map());
    expect(blocks).toHaveLength(1);
    expect(blocks[0].text).toBe('本文');
  });

  it('空要素・空白のみのノードはスキップする', () => {
    const xhtml = `<html xmlns="http://www.w3.org/1999/xhtml"><body>
      <p></p>
      <p>本文</p>
      <div>   </div>
    </body></html>`;
    const blocks = extractXhtmlBlocks(xhtml, 'a.xhtml', new Map());
    expect(blocks).toHaveLength(1);
    expect(blocks[0].text).toBe('本文');
  });
});
