import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createMockCollectedSlotFiles, createMockFileSlot } from '../../test-utils/mockFileSlot';
import { describeEditSlots, describeSlotFiles } from '../../utils/articleDrafts/describeSlotFiles';
import { CompactContentCard } from './CompactContentCard';

const f = (name: string) => new File(['x'], name);

describe('describeSlotFiles', () => {
  it('種類ごとに数え、無い種類は出さない。何も無ければ空', () => {
    const slots = [
      createMockFileSlot({ files: [f('a.png'), f('b.jpg'), f('c.mp3'), f('d.mp4'), f('e.zip')] })
    ];
    expect(describeSlotFiles(slots)).toBe('画像 2 枚 · 音声 1 本 · 動画 1 本 · ファイル 1 件');
    expect(describeSlotFiles([createMockFileSlot({ files: [f('a.png')] })])).toBe('画像 1 枚');
    expect(describeSlotFiles([createMockFileSlot()])).toBe('');
  });

  it('スロットをまたいで合算する。束（collectedFiles）は数えない', () => {
    const slots = [
      createMockFileSlot({ files: [f('a.png')] }),
      createMockFileSlot({ id: 'v', type: 'variant', files: [f('b.png')] }),
      createMockFileSlot({ id: 'c', collectedFiles: createMockCollectedSlotFiles() })
    ];
    expect(describeSlotFiles(slots)).toBe('画像 2 枚');
  });
});

describe('describeEditSlots', () => {
  const existing = (id: string, kind: string, names: string[], markedForDeletion = false) => ({
    id,
    kind,
    markedForDeletion,
    files: names.map((fileName) => ({ fileName }))
  });

  it('保存済みのファイルとこれから足すファイルを合算し、差分の数を数える', () => {
    const r = describeEditSlots({
      existingSlots: [
        existing('main', 'existing-main', ['a.cbz']),
        existing('v1', 'existing-variant', ['t.mp3'])
      ],
      newFileSlots: [
        createMockFileSlot({ files: [f('b.png')] }),
        createMockFileSlot({ files: [f('c.png')] })
      ],
      newVariantCount: 1
    });
    expect(r).toEqual({ breakdown: '画像 2 枚 · 音声 1 本 · ファイル 1 件', variantCount: 2 });
  });

  it('削除予約のスロットは数えず、名前の無いファイルは無視する', () => {
    const r = describeEditSlots({
      existingSlots: [
        existing('main', 'existing-main', []),
        existing('v1', 'existing-variant', ['x.mp3'], true)
      ],
      newFileSlots: [],
      newVariantCount: 0
    });
    expect(r).toEqual({ breakdown: '', variantCount: 0 });
  });
});

describe('CompactContentCard', () => {
  it('題・内訳・本体 + 差分の数を 1 行で出す', () => {
    render(
      <CompactContentCard
        title='夏の終わり'
        thumbnailPreview='blob:thumb'
        breakdown='画像 1 枚'
        variantCount={1}
      />
    );
    expect(screen.getByText('夏の終わり')).toBeInTheDocument();
    expect(screen.getByText('画像 1 枚')).toBeInTheDocument();
    expect(screen.getByText('本体 + 差分 1')).toBeInTheDocument();
  });

  it('題が空なら「タイトル未入力」、ファイルが無ければ内訳を省き、差分が無ければ「本体」', () => {
    render(<CompactContentCard title='  ' thumbnailPreview='' breakdown='' variantCount={0} />);
    expect(screen.getByText('タイトル未入力')).toBeInTheDocument();
    expect(screen.getByText('本体')).toBeInTheDocument();
    expect(screen.queryByText(/枚|本 |件/)).toBeNull();
  });
});
