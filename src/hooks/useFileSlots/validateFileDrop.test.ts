import { describe, it, expect } from 'vitest';
import { validateFileDrop } from './validateFileDrop';
import type { FileSlot } from '../../utils/fileUtils';

const f = (name: string) => new File([], name);

const emptySlot: FileSlot = {
  id: 'main',
  type: 'main',
  files: [],
  label: '',
  contentTypeId: ''
};

const masterDataWithPdf = {
  archiveTypeAssignments: [
    { contentTypeId: 'manga', archiveTypeId: 'cbz', isDefault: true },
    { contentTypeId: 'manga', archiveTypeId: 'pdf', isDefault: false },
    { contentTypeId: 'cg', archiveTypeId: 'pdf', isDefault: false },
    { contentTypeId: 'image', archiveTypeId: 'pdf', isDefault: false }
  ]
} as Parameters<typeof validateFileDrop>[3];

describe('validateFileDrop - PDF', () => {
  it('空スロットへの単一 PDF ドロップは許可', () => {
    const result = validateFileDrop(emptySlot, [f('book.pdf')], 'manga', masterDataWithPdf);
    expect(result.ok).toBe(true);
  });

  it('複数 PDF ドロップはエラー', () => {
    const result = validateFileDrop(
      emptySlot,
      [f('a.pdf'), f('b.pdf')],
      'manga',
      masterDataWithPdf
    );
    expect(result.ok).toBe(false);
    expect((result as { ok: false; error: string }).error).toContain('PDF');
  });

  it('PDF と画像の同時ドロップはエラー', () => {
    const result = validateFileDrop(
      emptySlot,
      [f('book.pdf'), f('cover.jpg')],
      'manga',
      masterDataWithPdf
    );
    expect(result.ok).toBe(false);
    expect((result as { ok: false; error: string }).error).toContain('PDF');
  });

  it('既にファイルがあるスロットへの PDF ドロップはエラー', () => {
    const slotWithImage: FileSlot = { ...emptySlot, files: [f('p1.jpg')] };
    const result = validateFileDrop(slotWithImage, [f('book.pdf')], 'manga', masterDataWithPdf);
    expect(result.ok).toBe(false);
  });

  it('PDF スロットへの追加ドロップはエラー', () => {
    const slotWithPdf: FileSlot = { ...emptySlot, files: [f('book.pdf')] };
    const result = validateFileDrop(slotWithPdf, [f('extra.jpg')], 'manga', masterDataWithPdf);
    expect(result.ok).toBe(false);
  });

  it('image contentType でも単一 PDF は許可', () => {
    const result = validateFileDrop(emptySlot, [f('scan.pdf')], 'image', masterDataWithPdf);
    expect(result.ok).toBe(true);
  });

  it('cg contentType でも単一 PDF は許可', () => {
    const result = validateFileDrop(emptySlot, [f('artbook.pdf')], 'cg', masterDataWithPdf);
    expect(result.ok).toBe(true);
  });
});

// psd / clip は作品形式 image のページとして受け付ける（表示はサーバで描画）。cg / manga には入れない
describe('validateFileDrop - psd / clip', () => {
  const masterDataWithPsd = {
    archiveTypeAssignments: [
      { contentTypeId: 'manga', archiveTypeId: 'cbz', isDefault: true },
      { contentTypeId: 'manga', archiveTypeId: 'jpg', isDefault: false },
      { contentTypeId: 'image', archiveTypeId: 'jpg', isDefault: true },
      { contentTypeId: 'image', archiveTypeId: 'psd', isDefault: true },
      { contentTypeId: 'image', archiveTypeId: 'clip', isDefault: true }
    ]
  } as Parameters<typeof validateFileDrop>[3];

  it('image では psd と jpg を同時に受け付ける', () => {
    const result = validateFileDrop(
      emptySlot,
      [f('layered.psd'), f('cover.jpg')],
      'image',
      masterDataWithPsd
    );
    expect(result.ok).toBe(true);
  });

  it('jpg があるスロットに clip を追加できる', () => {
    const slotWithJpg: FileSlot = { ...emptySlot, files: [f('p1.jpg')] };
    const result = validateFileDrop(slotWithJpg, [f('canvas.clip')], 'image', masterDataWithPsd);
    expect(result.ok).toBe(true);
  });

  it('manga では psd を拒否する', () => {
    const result = validateFileDrop(emptySlot, [f('layered.psd')], 'manga', masterDataWithPsd);
    expect(result.ok).toBe(false);
  });

  it('画像の入った manga スロットにも psd は足せない', () => {
    const slotWithJpg: FileSlot = { ...emptySlot, files: [f('p1.jpg')] };
    const result = validateFileDrop(slotWithJpg, [f('layered.psd')], 'manga', masterDataWithPsd);
    expect(result.ok).toBe(false);
  });

  it('作品形式が未選択でも psd を受け付ける', () => {
    const result = validateFileDrop(emptySlot, [f('layered.psd')], '', masterDataWithPsd);
    expect(result.ok).toBe(true);
  });
});

describe('validateFileDrop - 書庫は「その他ファイル」だけ複数可', () => {
  const md = { archiveTypeAssignments: [] } as never;
  const slotWithZip = { ...emptySlot, files: [f('a.zip')] };

  it('novel に zip を 2 つ同時にドロップ → 拒否', () => {
    const r = validateFileDrop(emptySlot, [f('a.zip'), f('b.zip')], 'novel', md);
    expect(r.ok).toBe(false);
  });

  it('novel で既に zip があるスロットへ zip を追加 → 拒否', () => {
    const r = validateFileDrop(slotWithZip, [f('b.zip')], 'novel', md);
    expect(r.ok).toBe(false);
  });

  it('novel に zip を 1 つ → 許可', () => {
    expect(validateFileDrop(emptySlot, [f('a.zip')], 'novel', md).ok).toBe(true);
  });

  it('files には zip を 2 つ入れられる', () => {
    expect(validateFileDrop(emptySlot, [f('a.zip'), f('b.zip')], 'files', md).ok).toBe(true);
    expect(validateFileDrop(slotWithZip, [f('b.zip')], 'files', md).ok).toBe(true);
  });

  it('作品形式が未選択なら書庫が 2 つでも通す（形式が決まってから警告する）', () => {
    expect(validateFileDrop(emptySlot, [f('a.zip'), f('b.zip')], '', md).ok).toBe(true);
  });
});
