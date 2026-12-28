import { describe, it, expect } from 'vitest';
import { listBox, FILE_ROW_HEIGHT, FILE_LIST_MAX_HEIGHT, fileRowLabel } from './fileRowMeta';
import { createMockContentDetailFile } from '../../test-utils/mockContentDetail';

describe('listBox: 行数からリストの箱を決める', () => {
  // 以前は 420px 固定で、1ファイルでも 420px の空白が残っていた
  it('件数ぶんだけ伸ばす', () => {
    expect(listBox(1)).toEqual({ height: FILE_ROW_HEIGHT, isCapped: false });
    expect(listBox(3)).toEqual({ height: FILE_ROW_HEIGHT * 3, isCapped: false });
  });

  it('0 件なら高さ 0（空状態を出す側が高さを決める）', () => {
    expect(listBox(0)).toEqual({ height: 0, isCapped: false });
  });

  it('上限で頭打ちにする', () => {
    const box = listBox(500);
    expect(box.height).toBe(FILE_LIST_MAX_HEIGHT);
    expect(box.isCapped).toBe(true);
  });

  // 呼び出し側は上限に達していない間だけ下の境界線を落とす（最後の行の罫線と二重にしない）
  it('ちょうど上限のときは頭打ち扱いにしない', () => {
    const exact = FILE_LIST_MAX_HEIGHT / FILE_ROW_HEIGHT;
    expect(listBox(Math.floor(exact)).isCapped).toBe(false);
    expect(listBox(Math.floor(exact) + 1).isCapped).toBe(true);
  });

  it('行の高さを変えられる（アーカイブの中身も同じ規則で組む）', () => {
    expect(listBox(2, 30)).toEqual({ height: 60, isCapped: false });
  });

  it('負の件数でも壊れない', () => {
    expect(listBox(-3)).toEqual({ height: 0, isCapped: false });
  });
});

describe('fileRowLabel', () => {
  it('音声は曲名を使う（見えている文字で絞れないと使えない）', () => {
    const file = createMockContentDetailFile({ fileName: '01.mp3', trackTitle: 'Nu Dating' });
    expect(fileRowLabel(file, true)).toBe('Nu Dating');
  });

  it('音声以外はファイル名そのまま（vol1.cbz は拡張子込みが意味を持つ）', () => {
    const file = createMockContentDetailFile({ fileName: 'vol1.cbz' });
    expect(fileRowLabel(file, false)).toBe('vol1.cbz');
  });

  it('ファイル名が無ければ "-"', () => {
    expect(fileRowLabel(createMockContentDetailFile({ fileName: null }), false)).toBe('-');
  });
});

describe('fileRowLabel: 元の名前', () => {
  it('音声以外は元の名前（拡張子込み）→ 保存名 → "-"', () => {
    expect(
      fileRowLabel(
        createMockContentDetailFile({ fileName: '0001.zip', originalName: '壁紙.zip' }),
        false
      )
    ).toBe('壁紙.zip');
    expect(fileRowLabel(createMockContentDetailFile({ fileName: '0001.zip' }), false)).toBe(
      '0001.zip'
    );
    expect(fileRowLabel(createMockContentDetailFile({ fileName: null }), false)).toBe('-');
  });

  it('音声は曲名 → 元の名前（拡張子なし）→ 保存名（拡張子なし）', () => {
    const base = { fileName: '0001.mp3', originalName: '夜明け.mp3' };
    expect(fileRowLabel(createMockContentDetailFile({ ...base, trackTitle: '朝の歌' }), true)).toBe(
      '朝の歌'
    );
    expect(fileRowLabel(createMockContentDetailFile(base), true)).toBe('夜明け');
    expect(fileRowLabel(createMockContentDetailFile({ fileName: '0001.mp3' }), true)).toBe('0001');
  });
});
