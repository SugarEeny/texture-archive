import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VariantBasicFields } from './VariantBasicFields';
import type { FileSlot } from '../../utils/fileUtils';
import type { MasterData } from '../../services/api';

const masterData = {
  contentTypes: [
    { id: 'manga', name: '漫画' },
    { id: 'audio', name: '音声' },
    { id: 'video', name: '動画' }
  ],
  maturityRatings: [
    { id: 'all', name: '全年齢' },
    { id: 'r18', name: 'R18' }
  ],
  archiveTypeAssignments: []
} as unknown as MasterData;

const baseSlot: FileSlot = {
  id: 'variant_1',
  type: 'variant',
  files: [],
  label: 'DLC1',
  contentTypeId: 'manga',
  maturityRatingId: 'all'
};

describe('VariantBasicFields - compatibleContentTypes 外部注入', () => {
  it('compatibleContentTypes が渡されると、その選択肢のみ表示される', async () => {
    const onUpdate = vi.fn();
    render(
      <VariantBasicFields
        slot={baseSlot}
        masterData={masterData}
        onUpdate={onUpdate}
        maturityRatings={masterData.maturityRatings}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
      />
    );
    await userEvent.click(screen.getAllByRole('combobox')[0]);
    // ドロップダウンが開いた状態で「漫画」が選択肢に表示され、「音声」は表示されない
    expect(screen.getAllByText('漫画').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('音声')).not.toBeInTheDocument();
  });
});

describe('VariantBasicFields - modifiedFields オレンジ枠', () => {
  it('contentTypeId が modifiedFields に含まれるとオレンジクラスが付く', () => {
    render(
      <VariantBasicFields
        slot={baseSlot}
        masterData={masterData}
        onUpdate={vi.fn()}
        maturityRatings={masterData.maturityRatings}
        modifiedFields={new Set(['contentTypeId'])}
      />
    );
    const triggers = document.querySelectorAll('[data-slot="select-trigger"]');
    expect(triggers[0].className).toMatch(/warning/);
  });

  it('contentTypeId が modifiedFields に含まれないとオレンジクラスなし', () => {
    render(
      <VariantBasicFields
        slot={baseSlot}
        masterData={masterData}
        onUpdate={vi.fn()}
        maturityRatings={masterData.maturityRatings}
        modifiedFields={new Set()}
      />
    );
    const triggers = document.querySelectorAll('[data-slot="select-trigger"]');
    expect(triggers[0].className).not.toMatch(/warning/);
  });

  it('maturityRatingId が modifiedFields に含まれるとオレンジクラスが付く', () => {
    render(
      <VariantBasicFields
        slot={baseSlot}
        masterData={masterData}
        onUpdate={vi.fn()}
        maturityRatings={masterData.maturityRatings}
        modifiedFields={new Set(['maturityRatingId'])}
      />
    );
    const triggers = document.querySelectorAll('[data-slot="select-trigger"]');
    expect(triggers[1].className).toMatch(/warning/);
  });
});

describe('VariantBasicFields - onResetField コールバック', () => {
  it('contentTypeId が modified のとき RotateCcw ボタンが表示される', () => {
    render(
      <VariantBasicFields
        slot={baseSlot}
        masterData={masterData}
        onUpdate={vi.fn()}
        maturityRatings={masterData.maturityRatings}
        modifiedFields={new Set(['contentTypeId'])}
        onResetField={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: '作品形式をリセット' })).toBeInTheDocument();
  });

  it('contentTypeId が modified でないとき RotateCcw ボタンは表示されない', () => {
    render(
      <VariantBasicFields
        slot={baseSlot}
        masterData={masterData}
        onUpdate={vi.fn()}
        maturityRatings={masterData.maturityRatings}
        modifiedFields={new Set()}
        onResetField={vi.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: '作品形式をリセット' })).not.toBeInTheDocument();
  });

  it('RotateCcw クリックで onResetField("contentTypeId") が呼ばれる', async () => {
    const onResetField = vi.fn();
    render(
      <VariantBasicFields
        slot={baseSlot}
        masterData={masterData}
        onUpdate={vi.fn()}
        maturityRatings={masterData.maturityRatings}
        modifiedFields={new Set(['contentTypeId'])}
        onResetField={onResetField}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: '作品形式をリセット' }));
    expect(onResetField).toHaveBeenCalledWith('contentTypeId');
  });
});

describe('VariantBasicFields - contentTypeLocked', () => {
  it('contentTypeLocked のとき作品形式セレクタが無効になり補足文を出す', () => {
    render(
      <VariantBasicFields
        slot={baseSlot}
        masterData={masterData}
        onUpdate={vi.fn()}
        maturityRatings={masterData.maturityRatings}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
        contentTypeLocked
      />
    );
    expect(screen.getByRole('combobox', { name: '作品形式' })).toBeDisabled();
    expect(screen.getByText(/アップロード済みのため変更できません/)).toBeInTheDocument();
  });

  it('contentTypeLocked 未指定なら無効化しない', () => {
    render(
      <VariantBasicFields
        slot={baseSlot}
        masterData={masterData}
        onUpdate={vi.fn()}
        maturityRatings={masterData.maturityRatings}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
      />
    );
    expect(screen.getByRole('combobox', { name: '作品形式' })).not.toBeDisabled();
  });
});

describe('VariantBasicFields - 採録の束を載せた差分は作品形式を束の種類に絞る', () => {
  const allTypes = {
    contentTypes: [
      { id: 'manga', name: '漫画' },
      { id: 'cg', name: 'CG集' },
      { id: 'image', name: '画像' },
      { id: 'voice', name: '音声作品' },
      { id: 'audio', name: 'オーディオ' },
      { id: 'video', name: '動画' },
      { id: 'novel', name: '小説' },
      { id: 'files', name: 'ファイル' }
    ],
    maturityRatings: [],
    archiveTypeAssignments: []
  } as unknown as MasterData;

  const collectedSlot = (kind: 'audio' | 'images', contentTypeId: string): FileSlot => ({
    ...baseSlot,
    contentTypeId,
    collectedFiles: {
      collectedId: 1,
      setId: 5,
      kind,
      fileCount: 2,
      totalBytes: 10,
      exts: [],
      platformName: 'サイトA',
      externalId: 'RJ1'
    }
  });

  async function optionsOf(slot: FileSlot): Promise<string[]> {
    render(
      <VariantBasicFields
        slot={slot}
        masterData={allTypes}
        onUpdate={vi.fn()}
        maturityRatings={allTypes.maturityRatings}
      />
    );
    await userEvent.click(screen.getAllByRole('combobox')[0]);
    return screen.getAllByRole('option').map((o) => o.textContent ?? '');
  }

  it('audio の束は 音声作品 / オーディオ だけ', async () => {
    expect(await optionsOf(collectedSlot('audio', 'voice'))).toEqual(['音声作品', 'オーディオ']);
  });

  it('images の束は 漫画 / CG集 / 画像 だけ', async () => {
    expect(await optionsOf(collectedSlot('images', 'cg'))).toEqual(['漫画', 'CG集', '画像']);
  });

  it('手元のファイルの差分（束なし）は全部の作品形式が出る', async () => {
    expect(await optionsOf({ ...baseSlot, contentTypeId: 'manga' })).toHaveLength(8);
  });

  it('束の種類に合わない作品形式が入っていたら空に戻す', () => {
    const onUpdate = vi.fn();
    render(
      <VariantBasicFields
        slot={collectedSlot('audio', 'manga')}
        masterData={allTypes}
        onUpdate={onUpdate}
        maturityRatings={allTypes.maturityRatings}
      />
    );
    expect(onUpdate).toHaveBeenCalledWith('variant_1', { contentTypeId: '' });
  });
});
