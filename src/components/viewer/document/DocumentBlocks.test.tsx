import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DocBlock } from '../../../utils/document/documentModel';
import { DocumentBlocks } from './DocumentBlocks';

function para(offset: number, text: string, extra?: Partial<DocBlock>): DocBlock {
  return { type: 'paragraph', offset, text, rubies: [], decorations: [], ...extra } as DocBlock;
}

describe('DocumentBlocks', () => {
  it('各ブロックに data-doc-offset を付与する', () => {
    const { container } = render(
      <DocumentBlocks blocks={[para(0, 'あいう'), para(4, 'かきく')]} showRuby imageUrls={new Map()} />
    );
    const els = container.querySelectorAll('[data-doc-offset]');
    expect([...els].map(e => e.getAttribute('data-doc-offset'))).toEqual(['0', '4']);
  });

  // DocumentPageTrack の prev/next スロット（同一チャンクの複製）は offset 空間に参加させない。
  // 複製が data-doc-offset を持つと resolveDomAnchor のコンテナ全体二分探索が壊れるため
  it('interactive=false のときは data-doc-offset を出さない（本文は描画する）', () => {
    const { container } = render(
      <DocumentBlocks
        blocks={[para(0, 'あいう'), para(4, 'かきく')]}
        showRuby
        imageUrls={new Map()}
        interactive={false}
      />
    );
    expect(container.querySelectorAll('[data-doc-offset]').length).toBe(0);
    expect(container.textContent).toContain('あいう');
  });

  it('ルビを ruby/rt で描画し、showRuby=false では基底文字のみ描画する', () => {
    const blocks: DocBlock[] = [
      {
        type: 'paragraph',
        offset: 0,
        text: 'あ漢字う',
        rubies: [{ start: 1, end: 3, ruby: 'かんじ' }],
        decorations: []
      }
    ];
    const withRuby = render(
      <DocumentBlocks blocks={blocks} showRuby imageUrls={new Map()} />
    ).container;
    expect(withRuby.querySelector('ruby')).not.toBeNull();
    expect(withRuby.querySelector('rt')!.textContent).toBe('かんじ');

    const withoutRuby = render(
      <DocumentBlocks blocks={blocks} showRuby={false} imageUrls={new Map()} />
    ).container;
    expect(withoutRuby.querySelector('ruby')).toBeNull();
    expect(withoutRuby.textContent).toContain('漢字');
  });

  it('傍点は text-emphasis スタイルで描画する', () => {
    const blocks: DocBlock[] = [
      {
        type: 'paragraph',
        offset: 0,
        text: 'あいう',
        rubies: [],
        decorations: [{ start: 1, end: 2, kind: 'emphasisDots' }]
      }
    ];
    const { container } = render(<DocumentBlocks blocks={blocks} showRuby imageUrls={new Map()} />);
    const span = container.querySelector('span[style*="text-emphasis"]');
    expect(span).not.toBeNull();
    expect(span!.textContent).toBe('い');
  });

  it('見出しレベルに応じた見出しタグで描画する', () => {
    const blocks: DocBlock[] = [
      { type: 'heading', level: 1, offset: 0, text: '第一部', rubies: [], decorations: [] },
      { type: 'heading', level: 3, offset: 4, text: '一', rubies: [], decorations: [] }
    ];
    const { container } = render(<DocumentBlocks blocks={blocks} showRuby imageUrls={new Map()} />);
    expect(container.querySelector('h2')!.textContent).toBe('第一部');
    expect(container.querySelector('h4')!.textContent).toBe('一');
  });

  it('字下げと地付きがスタイルへ反映される', () => {
    const { container } = render(
      <DocumentBlocks
        blocks={[para(0, 'あ', { indent: 2 }), para(2, 'い', { align: 'end' })]}
        showRuby
        imageUrls={new Map()}
      />
    );
    const [indented, end] = container.querySelectorAll('p');
    expect(indented.style.marginInlineStart).toBe('2em');
    expect(end.style.textAlign).toBe('end');
  });

  it('画像ブロックは imageUrls の URL で img を描画する', () => {
    const blocks: DocBlock[] = [
      {
        type: 'image',
        offset: 0,
        text: '￼',
        imageKey: 'img/01.png',
        alt: '挿絵',
        rubies: [],
        decorations: []
      }
    ];
    const { container } = render(
      <DocumentBlocks blocks={blocks} showRuby imageUrls={new Map([['img/01.png', 'blob:xyz']])} />
    );
    const img = container.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('blob:xyz');
    expect(img.getAttribute('alt')).toBe('挿絵');
  });

  it('挿絵は 1 ページ分（カラムの block-size）を超えないよう制限する', () => {
    const blocks: DocBlock[] = [
      {
        type: 'image',
        offset: 0,
        text: '￼',
        imageKey: 'img/01.png',
        alt: '挿絵',
        rubies: [],
        decorations: []
      }
    ];
    const { container } = render(
      <DocumentBlocks
        blocks={blocks}
        showRuby
        imageUrls={new Map([['img/01.png', 'blob:xyz']])}
        imageMaxBlockSize={640}
      />
    );
    const img = container.querySelector('img')!;
    // multicol 内では親高さが auto でパーセント指定が解決しないため px で与える
    expect(img.style.maxBlockSize).toBe('640px');
    expect(img.style.maxInlineSize).toBe('100%');
  });

  it('改ページブロックは break-before スタイルを持つ', () => {
    const blocks: DocBlock[] = [
      { type: 'pageBreak', offset: 0, text: '', rubies: [], decorations: [], breakBefore: true }
    ];
    const { container } = render(<DocumentBlocks blocks={blocks} showRuby imageUrls={new Map()} />);
    const el = container.querySelector('[data-doc-offset="0"]') as HTMLElement;
    expect(el.style.breakBefore).toBe('column');
  });

  // 大見出しの前後など、パーサが改ページを抑制したケース。ブロックを消すと offset がずれるため
  // 要素は残したまま強制改ページだけを落とす
  it('breakBefore を落とされた改ページブロックは改ページしないが要素は残る', () => {
    const blocks: DocBlock[] = [{ type: 'pageBreak', offset: 0, text: '', rubies: [], decorations: [] }];
    const { container } = render(<DocumentBlocks blocks={blocks} showRuby imageUrls={new Map()} />);
    const el = container.querySelector('[data-doc-offset="0"]') as HTMLElement;
    expect(el).not.toBeNull();
    expect(el.style.breakBefore).toBe('');
  });

  it('breakBefore を持つ段落・見出し・挿絵は break-before:column になる', () => {
    const blocks: DocBlock[] = [
      para(0, 'あ', { breakBefore: true }),
      { type: 'heading', level: 1, offset: 2, text: '章', rubies: [], decorations: [], breakBefore: true },
      {
        type: 'image',
        offset: 4,
        text: '￼',
        imageKey: 'k',
        alt: '',
        rubies: [],
        decorations: [],
        breakBefore: true
      }
    ];
    const { container } = render(<DocumentBlocks blocks={blocks} showRuby imageUrls={new Map()} />);
    for (const el of container.querySelectorAll<HTMLElement>('[data-doc-offset]')) {
      expect(el.style.breakBefore).toBe('column');
    }
  });

  it('breakBefore を持つ見出しは block-start マージンを 0 にする', () => {
    const blocks: DocBlock[] = [
      { type: 'heading', level: 1, offset: 0, text: '章', rubies: [], decorations: [], breakBefore: true }
    ];
    const { container } = render(<DocumentBlocks blocks={blocks} showRuby imageUrls={new Map()} />);
    // 強制改ページ直後のマージンは仕様上トリムされないため、ページ頭の見出しが下がるのを防ぐ
    expect(container.querySelector('h2')!.style.marginBlockStart).toBe('0px');
  });

  it('見出しの indent が marginInlineStart に反映される', () => {
    const blocks: DocBlock[] = [
      { type: 'heading', level: 1, offset: 0, text: '章', rubies: [], decorations: [], indent: 2 }
    ];
    const { container } = render(<DocumentBlocks blocks={blocks} showRuby imageUrls={new Map()} />);
    expect(container.querySelector('h2')!.style.marginInlineStart).toBe('2em');
  });
});

describe('DocumentBlocks フルページ見出し', () => {
  const fullPage = (extra?: Record<string, unknown>): DocBlock =>
    ({
      type: 'heading',
      level: 1,
      offset: 0,
      text: '第一章',
      rubies: [],
      decorations: [],
      fullPage: true,
      breakBefore: true,
      ...extra
    }) as DocBlock;

  it('pageBlockSize ぶんの block-size を占有し中央寄せする', () => {
    const { container } = render(
      <DocumentBlocks blocks={[fullPage()]} showRuby imageUrls={new Map()} pageBlockSize={640} />
    );
    const h2 = container.querySelector('h2')!;
    // multicol 内では親高さが auto でパーセント指定が解決しないため px で与える
    expect(h2.style.blockSize).toBe('640px');
    expect(h2.className).toContain('items-center');
    expect(h2.className).toContain('justify-center');
    expect(h2.style.breakBefore).toBe('column');
  });

  it('マージンを持たない（カラムを 1px でも超えると見出しが分断されるため）', () => {
    const { container } = render(
      <DocumentBlocks blocks={[fullPage()]} showRuby imageUrls={new Map()} pageBlockSize={640} />
    );
    expect(container.querySelector('h2')!.className).toContain('[margin-block:0]');
  });

  // InlineText はルビ/傍点ごとに span を分けるため、flex 直下に置くと span 1個ずつが
  // flex アイテムになり折り返さなくなる
  it('flex の子を1個に畳む', () => {
    const { container } = render(
      <DocumentBlocks blocks={[fullPage()]} showRuby imageUrls={new Map()} pageBlockSize={640} />
    );
    expect(container.querySelector('h2')!.childElementCount).toBe(1);
  });

  it('data-doc-offset とルビ描画の契約を保つ', () => {
    const blocks: DocBlock[] = [fullPage({ rubies: [{ start: 0, end: 2, ruby: 'だいいち' }] })];
    const { container } = render(
      <DocumentBlocks blocks={blocks} showRuby imageUrls={new Map()} pageBlockSize={640} />
    );
    expect(container.querySelector('[data-doc-offset="0"]')).not.toBeNull();
    expect(container.querySelector('ruby')).not.toBeNull();
    // rt はオフセット空間に参加しないが textContent には挟まる（'第一' + rt + '章'）
    expect(container.querySelector('rt')!.textContent).toBe('だいいち');
    expect(container.textContent).toBe('第一だいいち章');
  });

  it('pageBlockSize 未指定でも描画できる', () => {
    const { container } = render(<DocumentBlocks blocks={[fullPage()]} showRuby imageUrls={new Map()} />);
    expect(container.querySelector('h2')!.style.blockSize).toBe('');
    expect(container.textContent).toContain('第一章');
  });
});
