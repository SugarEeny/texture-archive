import { describe, expect, it } from 'vitest';
import { listMarkdownDestinations, rewriteMarkdownDestinations } from './markdownDestinations';

const upper = (d: string) => (d.startsWith('x:') ? d.toUpperCase() : null);

describe('rewriteMarkdownDestinations', () => {
  it('画像とリンクの宛先を書き換える', () => {
    expect(rewriteMarkdownDestinations('![a](x:1) と [b](x:2)', upper)).toBe(
      '![a](X:1) と [b](X:2)'
    );
  });

  it('null を返した宛先はそのまま残す', () => {
    expect(rewriteMarkdownDestinations('[a](http://e) [b](x:2)', upper)).toBe(
      '[a](http://e) [b](X:2)'
    );
  });

  it('<…> 付きの宛先は括弧を保ち中身だけ渡す', () => {
    const seen: string[] = [];
    const out = rewriteMarkdownDestinations('![a](<x:a b>)', (d) => {
      seen.push(d);
      return 'y:z';
    });
    expect(seen).toEqual(['x:a b']);
    expect(out).toBe('![a](<y:z>)');
  });

  it('参照定義の宛先を書き換える', () => {
    expect(rewriteMarkdownDestinations('[ref]: x:1 "t"\n[r2]: <x:2>', upper)).toBe(
      '[ref]: X:1 "t"\n[r2]: <X:2>'
    );
  });

  it('フェンス内は触らない', () => {
    const md = '```\n![a](x:1)\n```\n![b](x:2)\n~~~~\n[c](x:3)\n~~~~';
    expect(rewriteMarkdownDestinations(md, upper)).toBe(
      '```\n![a](x:1)\n```\n![b](X:2)\n~~~~\n[c](x:3)\n~~~~'
    );
  });

  it('インラインコード内は触らない', () => {
    expect(rewriteMarkdownDestinations('`[a](x:1)` [b](x:2)', upper)).toBe('`[a](x:1)` [b](X:2)');
  });

  it('CRLF を保つ', () => {
    expect(rewriteMarkdownDestinations('[a](x:1)\r\n[b](x:2)\r\n', upper)).toBe(
      '[a](X:1)\r\n[b](X:2)\r\n'
    );
  });

  it('冪等（書き換え後に再度かけても変わらない）', () => {
    const once = rewriteMarkdownDestinations('[a](x:1)', upper);
    expect(rewriteMarkdownDestinations(once, upper)).toBe(once);
  });
});

describe('listMarkdownDestinations', () => {
  it('出現順・重複込みで列挙し、コード内は含めない', () => {
    const md = '[a](x:1) ![b](<y z>)\n`[c](q)`\n```\n[d](r)\n```\n[e](x:1)\n[ref]: w';
    expect(listMarkdownDestinations(md)).toEqual(['x:1', 'y z', 'x:1', 'w']);
  });
});
