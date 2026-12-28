import { describe, it, expect } from 'vitest';
import { initPickerState, pickerReducer, type PickerState } from './pickerState';
import { buildPickerRows, localArchiveContentKey } from './buildPickerRows';
import type { PickerRow, PickerSource } from './pickerTypes';

const file = (name: string) => new File(['x'], name);
const src = (o: Partial<PickerSource> = {}): PickerSource => ({
  slotId: 's',
  localFiles: [],
  zipContents: new Map(),
  ...o
});
const base: PickerState = { containerKey: null, selectedKey: null, query: '', pane: 'list' };

describe('initPickerState', () => {
  it('指定なし: 最上位の先頭のサムネにできる行（書庫・pickable でない行は飛ばす）', () => {
    const s = src({ localFiles: [file('a.txt'), file('b.cbz'), file('c.jpg')] });
    const st = initPickerState(s);
    expect(st.containerKey).toBeNull();
    expect(st.selectedKey).toBe(buildPickerRows(s, null, '').find((r) => r.name === 'c.jpg')!.key);
    expect(st).toMatchObject({ query: '', pane: 'list' });
  });

  it('書庫が 1 つだけ: 最初から中に入り、先頭のサムネにできるエントリを選ぶ', () => {
    const zip = file('book.cbz');
    const s = src({
      localFiles: [zip],
      zipContents: new Map([
        [
          localArchiveContentKey('s', zip),
          [
            { name: 'a.txt', size: 1 },
            { name: 'b.jpg', size: 1 }
          ]
        ]
      ])
    });
    const st = initPickerState(s);
    expect(st.containerKey).not.toBeNull();
    expect(
      buildPickerRows(s, st.containerKey, '').find((r) => r.key === st.selectedKey)?.name
    ).toBe('b.jpg');
  });

  it('initialSelectedFile が画像: その行を選ぶ（最上位のまま）', () => {
    const a = file('a.jpg');
    const b = file('b.jpg');
    const s = src({ localFiles: [a, b] });
    const st = initPickerState(s, b);
    expect(st.containerKey).toBeNull();
    expect(st.selectedKey).toBe(buildPickerRows(s, null, '').find((r) => r.name === 'b.jpg')!.key);
  });

  it('initialSelectedFile が書庫: その中に入り先頭のサムネにできるエントリを選ぶ（他に行があっても）', () => {
    const zip = file('book.zip');
    const s = src({
      localFiles: [file('a.jpg'), zip],
      zipContents: new Map([[localArchiveContentKey('s', zip), [{ name: 'p1.png', size: 1 }]]])
    });
    const st = initPickerState(s, zip);
    expect(st.containerKey).toBe(
      buildPickerRows(s, null, '').find((r) => r.name === 'book.zip')!.key
    );
    expect(st.selectedKey).not.toBeNull();
  });

  it('何も選べなければ selectedKey は null', () => {
    expect(initPickerState(src({ localFiles: [file('a.txt')] })).selectedKey).toBeNull();
    expect(initPickerState(src()).selectedKey).toBeNull();
  });
});

describe('pickerReducer', () => {
  it('enter: 書庫に入り絞り込みを空にする・選択は残す', () => {
    const st = pickerReducer(
      { ...base, query: 'x', selectedKey: 'k' },
      { type: 'enter', key: 'la:1' }
    );
    expect(st).toMatchObject({ containerKey: 'la:1', query: '', selectedKey: 'k' });
  });
  it('exit: 最上位へ戻り絞り込みを空にする・選択は保持', () => {
    const st = pickerReducer(
      { ...base, containerKey: 'la:1', query: 'x', selectedKey: 'e1' },
      { type: 'exit' }
    );
    expect(st).toMatchObject({ containerKey: null, query: '', selectedKey: 'e1' });
  });
  it('select / query / showPreview / showList', () => {
    let st = pickerReducer(base, { type: 'select', key: 'k' });
    expect(st.selectedKey).toBe('k');
    st = pickerReducer(st, { type: 'query', value: 'abc' });
    expect(st.query).toBe('abc');
    st = pickerReducer(st, { type: 'showPreview' });
    expect(st.pane).toBe('preview');
    st = pickerReducer(st, { type: 'showList' });
    expect(st.pane).toBe('list');
  });

  describe('move', () => {
    const row = (key: string, pickable: boolean): PickerRow =>
      ({
        kind: 'local-file',
        key,
        name: key,
        size: 1,
        pickable,
        file: file(key),
        media: 'image'
      }) as PickerRow;
    const rows = [row('a', true), row('arc', false), row('b', true), row('c', true)];

    it('down は次の pickable へ（書庫・非 pickable を飛ばす）', () => {
      const st = pickerReducer(
        { ...base, selectedKey: 'a' },
        { type: 'move', direction: 'down', rows }
      );
      expect(st.selectedKey).toBe('b');
    });
    it('up は前の pickable へ', () => {
      const st = pickerReducer(
        { ...base, selectedKey: 'b' },
        { type: 'move', direction: 'up', rows }
      );
      expect(st.selectedKey).toBe('a');
    });
    it('端では動かない（同じ state を返す）', () => {
      const top = { ...base, selectedKey: 'a' };
      expect(pickerReducer(top, { type: 'move', direction: 'up', rows })).toBe(top);
      const bottom = { ...base, selectedKey: 'c' };
      expect(pickerReducer(bottom, { type: 'move', direction: 'down', rows })).toBe(bottom);
    });
    it('未選択（または見えていない行を選択中）: down は先頭・up は末尾の pickable', () => {
      expect(pickerReducer(base, { type: 'move', direction: 'down', rows }).selectedKey).toBe('a');
      expect(pickerReducer(base, { type: 'move', direction: 'up', rows }).selectedKey).toBe('c');
      const st = pickerReducer(
        { ...base, selectedKey: 'gone' },
        { type: 'move', direction: 'down', rows }
      );
      expect(st.selectedKey).toBe('a');
    });
    it('pickable が 1 つも無ければ何もしない', () => {
      const st = { ...base, selectedKey: 'x' };
      expect(
        pickerReducer(st, { type: 'move', direction: 'down', rows: [row('arc', false)] })
      ).toBe(st);
    });
  });
});
