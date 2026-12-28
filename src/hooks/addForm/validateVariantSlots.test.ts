import { describe, it, expect } from 'vitest';
import { validateVariantSlots } from './validateVariantSlots';
import type { MasterData } from '../../services/api';
import { createMockCollectedSlotFiles, createMockFileSlot } from '../../test-utils/mockFileSlot';

const main = createMockFileSlot({
  id: 'main',
  files: [new File(['x'], 'a.png')]
});

// 対応表: image は psd / png、cg は png だけ（実マスタの縮約）
const masterData = {
  contentTypes: [
    { id: 'image', name: '画像' },
    { id: 'cg', name: 'CG集' }
  ],
  archiveTypeAssignments: [
    { archiveTypeId: 'psd', contentTypeId: 'image' },
    { archiveTypeId: 'png', contentTypeId: 'image' },
    { archiveTypeId: 'png', contentTypeId: 'cg' }
  ]
} as unknown as MasterData;

const collectedVariant = (contentTypeId: string, exts: string[]) =>
  createMockFileSlot({
    id: 'v1',
    type: 'variant',
    contentTypeId,
    collectedFiles: createMockCollectedSlotFiles({ exts })
  });

describe('validateVariantSlots: 束を載せた差分の作品形式', () => {
  it('作品形式が束の拡張子を受けられないとエラー（取り込み前に止める）', () => {
    const result = validateVariantSlots([main, collectedVariant('cg', ['psd'])], { masterData });
    expect(result).toMatchObject({
      ok: false,
      slotId: 'v1',
      invalidVariantIds: ['v1']
    });
  });

  it('受けられる作品形式なら通る', () => {
    expect(
      validateVariantSlots([main, collectedVariant('image', ['psd', 'png'])], { masterData })
    ).toEqual({ ok: true });
  });

  it('masterData を渡さなければ従来どおり検証しない', () => {
    expect(validateVariantSlots([main, collectedVariant('cg', ['psd'])])).toEqual({ ok: true });
  });
});
