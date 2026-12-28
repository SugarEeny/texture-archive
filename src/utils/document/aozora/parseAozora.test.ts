// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildFullText, hasValidOffsets } from '../offsetIndex';
import { parseAozora } from './parseAozora';

const encode = (s: string) => new TextEncoder().encode(s);

const RULE = '-------------------------------------------------------';

// ルビ・見出し3種・改ページ・字下げ（行/ブロック）・地付き・傍点・未対応注記・外字を網羅
const FIXTURE = [
  'テスト作品',
  '青空　太郎',
  '',
  RULE,
  '【テキスト中に現れる記号について】',
  '',
  '《》：ルビ',
  '（例）大変《たいへん》',
  '',
  '｜：ルビの付く文字列の始まりを特定する記号',
  RULE,
  '',
  '吾輩《わがはい》は猫である',
  '',
  '序章［＃「序章」は大見出し］',
  '｜第一節《だいいっせつ》［＃「第一節」は中見出し］',
  '細目［＃「細目」は小見出し］',
  '［＃改ページ］',
  '［＃２字下げ］字下げされた行',
  '［＃ここから３字下げ］',
  'ブロック字下げ一行目',
  'ブロック字下げ二行目',
  '［＃ここで字下げ終わり］',
  '［＃地付き］（完）',
  '重要な言葉［＃「言葉」に傍点］がある',
  '※［＃「ゐ」、U+3090］の字',
  '未対応［＃ここからキャプション］の注記',
  '※［＃「てへん＋劣」、第3水準1-84-77］のまま',
  '［＃中見出し］',
  '部の見出し',
  '［＃中見出し終わり］',
  '',
  '底本：「テスト全集　第一巻」テスト書房',
  '　　　1990（平成2）年発行'
].join('\n');

// 正準形の凍結スナップショット。この文字列が変わる変更は保存済みしおり位置を壊す
const FROZEN_CANONICAL = [
  'テスト作品',
  '青空　太郎',
  '',
  '',
  '吾輩は猫である',
  '',
  '序章',
  '第一節',
  '細目',
  '', // 改ページ（空 text の pageBreak ブロック）
  '字下げされた行',
  'ブロック字下げ一行目',
  'ブロック字下げ二行目',
  '（完）',
  '重要な言葉がある',
  'ゐの字',
  '未対応の注記',
  '※のまま',
  '部の見出し'
].join('\n');

describe('parseAozora 統合フィクスチャ', () => {
  const result = parseAozora(encode(FIXTURE));

  it('正準形（buildFullText）が凍結スナップショットと完全一致する', () => {
    expect(buildFullText(result.blocks)).toBe(FROZEN_CANONICAL);
  });

  it('オフセット不変条件と totalLength が整合する', () => {
    expect(hasValidOffsets(result.blocks)).toBe(true);
    expect(result.totalLength).toBe(FROZEN_CANONICAL.length);
  });

  it('ルビはオフセット空間から除去され、ブロックローカル範囲で保持される', () => {
    const block = result.blocks[4];
    expect(block.text).toBe('吾輩は猫である');
    expect(block.rubies).toEqual([{ start: 0, end: 2, ruby: 'わがはい' }]);
  });

  it('見出し3種（行内形式）が heading ブロックになる', () => {
    expect(result.blocks[6]).toMatchObject({ type: 'heading', level: 1, text: '序章' });
    expect(result.blocks[7]).toMatchObject({
      type: 'heading',
      level: 2,
      text: '第一節',
      rubies: [{ start: 0, end: 3, ruby: 'だいいっせつ' }]
    });
    expect(result.blocks[8]).toMatchObject({ type: 'heading', level: 3, text: '細目' });
  });

  it('見出しブロック形式も heading ブロックになる', () => {
    expect(result.blocks[18]).toMatchObject({ type: 'heading', level: 2, text: '部の見出し' });
  });

  it('改ページは空 text の pageBreak ブロック', () => {
    expect(result.blocks[9]).toMatchObject({ type: 'pageBreak', text: '' });
  });

  it('字下げ（行形式 / ブロック形式）が indent に反映される', () => {
    expect(result.blocks[10]).toMatchObject({ type: 'paragraph', indent: 2 });
    expect(result.blocks[11]).toMatchObject({ type: 'paragraph', indent: 3 });
    expect(result.blocks[12]).toMatchObject({ type: 'paragraph', indent: 3 });
    expect(result.blocks[13].type === 'paragraph' && result.blocks[13].indent).toBeUndefined();
  });

  it('地付きが align: end に反映される', () => {
    expect(result.blocks[13]).toMatchObject({ type: 'paragraph', text: '（完）', align: 'end' });
  });

  it('傍点が emphasisDots デコレーションになる', () => {
    expect(result.blocks[14].text).toBe('重要な言葉がある');
    expect(result.blocks[14].decorations).toEqual([{ start: 3, end: 5, kind: 'emphasisDots' }]);
  });

  it('外字注記は U+XXXX 置換 / 面区点のみは ※ を残す', () => {
    expect(result.blocks[15].text).toBe('ゐの字');
    expect(result.blocks[17].text).toBe('※のまま');
  });

  it('未対応の行内注記は本文に出さず除去される', () => {
    expect(result.blocks[16].text).toBe('未対応の注記');
  });

  it('toc が heading から生成される', () => {
    expect(result.toc).toEqual([
      { level: 1, title: '序章', offset: 23, blockIndex: 6 },
      { level: 2, title: '第一節', offset: 26, blockIndex: 7 },
      { level: 3, title: '細目', offset: 30, blockIndex: 8 },
      { level: 2, title: '部の見出し', offset: 93, blockIndex: 18 }
    ]);
  });

  it('images は空 Map', () => {
    expect(result.images.size).toBe(0);
  });

  it('大見出しは fullPage + breakBefore を持ち、中見出し・小見出しは持たない', () => {
    expect(result.blocks[6]).toMatchObject({ type: 'heading', level: 1, fullPage: true, breakBefore: true });
    for (const block of [result.blocks[7], result.blocks[8]]) {
      expect(block).not.toHaveProperty('fullPage');
      expect(block).not.toHaveProperty('breakBefore');
    }
  });

  it('改ページブロックは breakBefore（描画専用フラグ）を持つ', () => {
    // 直前の blocks[8]（小見出し）は大見出しではないため抑制されない
    expect(result.blocks[9]).toMatchObject({ type: 'pageBreak', breakBefore: true });
  });
});

describe('parseAozora 見出しの字下げ（注記があるときのみ）', () => {
  it('［＃N字下げ］付きの中見出しは indent に字数を反映する', () => {
    const result = parseAozora(encode('［＃３字下げ］第一章［＃「第一章」は中見出し］'));
    expect(result.blocks[0]).toMatchObject({ type: 'heading', level: 2, text: '第一章', indent: 3 });
  });

  it('字下げ注記の無い中見出しには字下げを当てない', () => {
    const result = parseAozora(encode('第一章［＃「第一章」は中見出し］'));
    expect(result.blocks[0]).toMatchObject({ type: 'heading', level: 2 });
    expect(result.blocks[0]).not.toHaveProperty('indent');
  });

  it('ブロック形式 ［＃ここからN字下げ］ の中の見出しにも字下げが効く', () => {
    const source = ['［＃ここから２字下げ］', '細目［＃「細目」は小見出し］', '［＃ここで字下げ終わり］'].join('\n');
    const result = parseAozora(encode(source));
    expect(result.blocks[0]).toMatchObject({ type: 'heading', level: 3, text: '細目', indent: 2 });
  });

  it('字下げを反映しても正準形（text / offset）は変わらない', () => {
    const result = parseAozora(encode('［＃３字下げ］第一章［＃「第一章」は中見出し］'));
    expect(buildFullText(result.blocks)).toBe('第一章');
    expect(hasValidOffsets(result.blocks)).toBe(true);
  });
});

describe('parseAozora 大見出しのフルページ化', () => {
  it('改ページ直後の大見出しでは改ページ側の breakBefore が落ちる（白紙ページを作らない）', () => {
    const source = ['本文', '［＃改ページ］', '第一章［＃「第一章」は大見出し］', '本文2'].join('\n');
    const result = parseAozora(encode(source));
    expect(result.blocks[1].breakBefore).toBeUndefined();
    expect(result.blocks[2]).toMatchObject({ type: 'heading', level: 1, fullPage: true, breakBefore: true });
    // 描画専用フラグを立てても正準形は不変（ブロックを増減させていない）
    expect(buildFullText(result.blocks)).toBe('本文\n\n第一章\n本文2');
    expect(hasValidOffsets(result.blocks)).toBe(true);
  });

  it('前後に大見出しの無い改ページは breakBefore を保つ', () => {
    const result = parseAozora(encode(['本文', '［＃改ページ］', '本文2'].join('\n')));
    expect(result.blocks[1].breakBefore).toBe(true);
  });
});

describe('parseAozora 基本ケース', () => {
  it('空入力は空のモデルを返す', () => {
    const result = parseAozora(encode(''));
    expect(result.blocks).toEqual([]);
    expect(result.totalLength).toBe(0);
    expect(result.toc).toEqual([]);
  });

  it('注記のない平文は行ごとの paragraph になり空行も保持する', () => {
    const result = parseAozora(encode('一行目\n\n三行目'));
    expect(result.blocks.map(b => b.text)).toEqual(['一行目', '', '三行目']);
    expect(hasValidOffsets(result.blocks)).toBe(true);
    expect(result.totalLength).toBe('一行目\n\n三行目'.length);
  });

  it('未対応注記のみの行は行ごと除去される', () => {
    const result = parseAozora(encode('一行目\n［＃ページの左右中央］\n二行目'));
    expect(result.blocks.map(b => b.text)).toEqual(['一行目', '二行目']);
    expect(hasValidOffsets(result.blocks)).toBe(true);
  });
});
