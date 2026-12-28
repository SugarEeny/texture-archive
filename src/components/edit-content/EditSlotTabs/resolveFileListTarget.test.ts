import { describe, it, expect } from 'vitest';
import { resolveFileListTarget } from './resolveFileListTarget';
import type { ExistingEditSlot, NewEditVariantSlot } from '../../../hooks/useEditFileSlots/types';

type ExistingFile = ExistingEditSlot['files'][number];

const existing = (overrides: Partial<ExistingEditSlot> = {}): ExistingEditSlot => ({
  kind: 'existing-variant',
  id: 'v1',
  contentId: 10,
  label: 'v1',
  files: [],
  markedForDeletion: false,
  ...overrides
});

const newVariant = (overrides: Partial<NewEditVariantSlot> = {}): NewEditVariantSlot => ({
  id: 'new-variant-1',
  label: '',
  files: [],
  contentTypeId: 'manga',
  maturityRatingId: '',
  score: null,
  creators: [],
  tags: [],
  ...overrides
});

const file = (fileName: string): ExistingFile => ({
  fileIndex: 0,
  fileName,
  length: null,
  fileSize: null
});

const main = { mainContentId: 1, mainContentTypeId: 'manga' };

function resolve(
  parts: {
    existingSlots?: ExistingEditSlot[];
    newVariantSlots?: NewEditVariantSlot[];
    newFilesPerSlot?: Record<string, File[]>;
  },
  selected?: string,
  mainProps = main
) {
  return resolveFileListTarget(
    {
      existingSlots: parts.existingSlots ?? [existing({ id: 'main', kind: 'existing-main' })],
      newVariantSlots: parts.newVariantSlots ?? [],
      newFilesPerSlot: parts.newFilesPerSlot ?? {}
    },
    selected,
    mainProps
  );
}

describe('resolveFileListTarget: スロットの解決', () => {
  const existingSlots = [existing({ id: 'main', kind: 'existing-main' }), existing({ id: 'v1' })];
  const newVariantSlots = [newVariant()];

  it('指定したスロットを選ぶ（既存 / 新規）', () => {
    const a = resolve({ existingSlots, newVariantSlots }, 'v1');
    expect(a.slotId).toBe('v1');
    expect(a.activeExisting?.id).toBe('v1');
    expect(a.activeNew).toBeUndefined();
    const b = resolve({ existingSlots, newVariantSlots }, 'new-variant-1');
    expect(b.activeNew?.id).toBe('new-variant-1');
    expect(b.activeExisting).toBeUndefined();
  });

  it('存在しない id は先頭に寄せる', () => {
    expect(resolve({ existingSlots, newVariantSlots }, 'gone').slotId).toBe('main');
  });

  it('未指定なら先頭の既存スロット', () => {
    expect(resolve({ existingSlots, newVariantSlots }).slotId).toBe('main');
  });
});

describe('resolveFileListTarget: canOpen', () => {
  it('既存スロットに追加した新規ファイルがあれば true', () => {
    const r = resolve({ newFilesPerSlot: { main: [new File(['a'], 'a.jpg')] } }, 'main');
    expect(r.canOpen).toBe(true);
  });

  it('新規バリアントに手元ファイルがあれば true', () => {
    const r = resolve(
      { newVariantSlots: [newVariant({ files: [new File(['a'], 'a.jpg')] })] },
      'new-variant-1'
    );
    expect(r.canOpen).toBe(true);
  });

  it('既存にアーカイブ（cbz / zip）があれば true', () => {
    const r = resolve({ existingSlots: [existing({ id: 'v1', files: [file('a.cbz')] })] }, 'v1');
    expect(r.canOpen).toBe(true);
  });

  it('image タイプで画像ファイルがあれば true', () => {
    const slot = existing({ id: 'v1', contentTypeId: 'image', files: [file('a.jpg')] });
    expect(resolve({ existingSlots: [slot] }, 'v1').canOpen).toBe(true);
  });

  it('既存が PDF なら true', () => {
    const slot = existing({ id: 'v1', files: [file('a.pdf')] });
    expect(resolve({ existingSlots: [slot] }, 'v1').canOpen).toBe(true);
  });

  it('video タイプでサーバ側ファイルがあれば true', () => {
    const slot = existing({ id: 'v1', contentTypeId: 'video', files: [file('a.mp4')] });
    expect(resolve({ existingSlots: [slot] }, 'v1').canOpen).toBe(true);
  });

  it('どの条件も満たさなければ false', () => {
    const slot = existing({ id: 'v1', contentTypeId: 'manga', files: [file('a.jpg')] });
    expect(resolve({ existingSlots: [slot], newVariantSlots: [newVariant()] }, 'v1').canOpen).toBe(
      false
    );
    expect(resolve({ newVariantSlots: [newVariant()] }, 'new-variant-1').canOpen).toBe(false);
  });
});
