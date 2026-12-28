import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BasicInfoSection } from './BasicInfoSection';
import type { MasterData } from '../../services/api';

const masterData: MasterData = {
  contentTypes: [{ id: 'manga', name: '漫画' }],
  archiveTypes: [],
  archiveTypeAssignments: [],
  maturityRatings: [{ id: 'all', name: '全年齢' }],
  creatorTypes: [],
  platforms: [],
  creatorsWithId: []
};

const baseForm = {
  title: '',
  setTitle: vi.fn(),
  label: '',
  setLabel: vi.fn(),
  contentTypeId: 'manga',
  setContentTypeId: vi.fn(),
  maturityRatingId: 'all',
  setMaturityRatingId: vi.fn(),
  platformId: '' as const,
  setPlatformId: vi.fn(),
  releaseDate: '2024-01-01 12:00',
  setReleaseDate: vi.fn(),
  score: null,
  setScore: vi.fn(),
  formErrors: {},
  setFormErrors: vi.fn(),
  variantErrors: new Set<string>(),
  clearVariantError: vi.fn()
} as unknown as Parameters<typeof BasicInfoSection>[0]['form'];

describe('BasicInfoSection - DateTimeInput リリース日', () => {
  it('modifiedFields に releaseDate が含まれるとき date/time input が warning の枠を持つ', () => {
    render(
      <BasicInfoSection
        form={baseForm}
        masterData={masterData}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
        modifiedFields={new Set(['releaseDate'])}
        onResetField={vi.fn()}
      />
    );
    const dateInput = screen.getByDisplayValue('2024-01-01') as HTMLInputElement;
    expect(dateInput.className).toMatch(/border-warning/);
    const timeInput = screen.getByDisplayValue('12:00') as HTMLInputElement;
    expect(timeInput.className).toMatch(/border-warning/);
  });

  it('modifiedFields に releaseDate がないとき warning の枠を持たない', () => {
    render(
      <BasicInfoSection
        form={baseForm}
        masterData={masterData}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
        modifiedFields={new Set<string>()}
        onResetField={vi.fn()}
      />
    );
    const dateInput = screen.getByDisplayValue('2024-01-01') as HTMLInputElement;
    expect(dateInput.className).not.toMatch(/border-warning/);
  });
});

describe('BasicInfoSection - 日付 + 時刻の組み立て', () => {
  function renderWith(releaseDate: string) {
    const setReleaseDate = vi.fn();
    const form = { ...baseForm, releaseDate, setReleaseDate } as typeof baseForm;
    render(
      <BasicInfoSection
        form={form}
        masterData={masterData}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
      />
    );
    return setReleaseDate;
  }

  it('時刻が空のまま日付を選んでも 00:00 で埋めない', async () => {
    const set = renderWith('');
    const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: '2024-02-03' } });
    expect(set).toHaveBeenCalledWith('2024-02-03');
  });

  it('日付を消すと時刻も消える', () => {
    const set = renderWith('2024-01-01 12:00');
    const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: '' } });
    expect(set).toHaveBeenCalledWith('');
  });

  it('日付を変えても時刻は秒・ミリ秒まで保たれる', () => {
    const set = renderWith('2024-01-01 12:34:56.789');
    const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: '2024-01-02' } });
    expect(set).toHaveBeenCalledWith('2024-01-02 12:34:56.789');
  });

  it('時刻を消すと日付だけになる', () => {
    const set = renderWith('2024-01-01 12:00');
    const timeInput = document.querySelector('input[type="time"]') as HTMLInputElement;
    fireEvent.change(timeInput, { target: { value: '' } });
    expect(set).toHaveBeenCalledWith('2024-01-01');
  });
});

describe('BasicInfoSection - 時刻の細かさ', () => {
  function renderWith(releaseDate: string) {
    const setReleaseDate = vi.fn();
    const form = { ...baseForm, releaseDate, setReleaseDate } as typeof baseForm;
    render(
      <BasicInfoSection
        form={form}
        masterData={masterData}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
      />
    );
    const timeInput = document.querySelector('input[type="time"]') as HTMLInputElement;
    const precision = screen.getByRole('combobox', { name: '時刻の細かさ' });
    return { setReleaseDate, timeInput, precision };
  }

  it('既定は分（step 60）', () => {
    const { timeInput, precision } = renderWith('2024-01-01 12:34');
    expect(precision).toHaveTextContent('分');
    expect(timeInput.step).toBe('60');
    expect(timeInput.value).toBe('12:34');
  });

  it('値が秒・ミリ秒を持てばその桁まで出す', () => {
    const sec = renderWith('2024-01-01 12:34:56');
    expect(sec.precision).toHaveTextContent('秒');
    expect(sec.timeInput.step).toBe('1');
    expect(sec.timeInput.value).toBe('12:34:56');
  });

  it('ミリ秒を持つ値はミリ秒の欄（step 0.001）で出す', () => {
    const { timeInput, precision } = renderWith('2024-01-01 12:34:56.789');
    expect(precision).toHaveTextContent('ミリ秒');
    expect(timeInput.step).toBe('0.001');
    expect(timeInput.value).toBe('12:34:56.789');
  });

  // 切り替えただけで値が変わると「変更あり」になり、触っていない日時を送ってしまう
  it('細かくしても値は変えない（step だけ変わる）', async () => {
    const { setReleaseDate, timeInput, precision } = renderWith('2024-01-01 12:34');
    await userEvent.click(precision);
    await userEvent.click(screen.getByRole('option', { name: 'ミリ秒' }));
    expect(setReleaseDate).not.toHaveBeenCalled();
    expect(timeInput.step).toBe('0.001');
  });

  // 見えない秒が裏で残らないように、粗くしたら下の桁を捨てる
  it('粗くすると下の桁を切り捨てる', async () => {
    const { setReleaseDate, precision } = renderWith('2024-01-01 12:34:56.789');
    await userEvent.click(precision);
    await userEvent.click(screen.getByRole('option', { name: '分' }));
    expect(setReleaseDate).toHaveBeenCalledWith('2024-01-01 12:34');
  });

  // iOS で空の時刻欄に重ねる文字。細かさに合わせて桁を見せる
  it('空の時刻欄の文字は細かさに合わせる', async () => {
    const { precision } = renderWith('2024-01-01');
    expect(screen.getByText('--:--')).toBeInTheDocument();
    await userEvent.click(precision);
    await userEvent.click(screen.getByRole('option', { name: 'ミリ秒' }));
    expect(screen.getByText('--:--:--.---')).toBeInTheDocument();
  });

  it('時刻が空なら粗くしても値を書かない', async () => {
    const { setReleaseDate, timeInput, precision } = renderWith('2024-01-01');
    await userEvent.click(precision);
    await userEvent.click(screen.getByRole('option', { name: '秒' }));
    expect(timeInput.step).toBe('1');
    await userEvent.click(precision);
    await userEvent.click(screen.getByRole('option', { name: '分' }));
    expect(setReleaseDate).not.toHaveBeenCalled();
  });
});

describe('BasicInfoSection - 日付欄の呼び名', () => {
  // platformTypeFilter は各追加フォームが渡す固定値。SNS 追加フォーム（MainSocialMediaForm）を想定
  it('SNS（social_media）では日付欄のラベルが「投稿日」になる', () => {
    render(
      <BasicInfoSection
        form={baseForm}
        masterData={masterData}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
        platformTypeFilter='social_media'
      />
    );
    expect(screen.getByText('投稿日')).toBeInTheDocument();
    expect(screen.queryByText('リリース日')).not.toBeInTheDocument();
  });

  // platformTypeFilter 省略時は種別不明として中立語へ倒す（releaseDateLabelOf の既定挙動）
  it('platformTypeFilter を渡さなければ中立語「リリース日」のままになる', () => {
    render(
      <BasicInfoSection
        form={baseForm}
        masterData={masterData}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
      />
    );
    expect(screen.getByText('リリース日')).toBeInTheDocument();
  });
});

describe('BasicInfoSection - プラットフォームの選択肢', () => {
  const platforms = [
    { id: 1, name: 'DLsite', type: 'purchase' as const },
    { id: 2, name: 'Patreon', type: 'subscription' as const },
    { id: 3, name: 'X', type: 'social_media' as const }
  ];
  const md = { ...masterData, platforms } as unknown as MasterData;

  async function openPlatformOptions(filter: 'purchase' | 'subscription') {
    render(
      <BasicInfoSection
        form={baseForm}
        masterData={md}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
        platformTypeFilter={filter}
      />
    );
    // 作品形式・レーティングは値入りなので、プレースホルダー表示のものがプラットフォーム
    await userEvent.click(screen.getByText('選択してください').closest('button')!);
  }

  it('purchase ならサブスク種別のプラットフォームも選択肢に出る', async () => {
    await openPlatformOptions('purchase');
    expect(screen.getByRole('option', { name: 'DLsite' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Patreon' })).toBeInTheDocument();
  });

  it('subscription なら購入種別のプラットフォームは出ない', async () => {
    await openPlatformOptions('subscription');
    expect(screen.getByRole('option', { name: 'Patreon' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'DLsite' })).not.toBeInTheDocument();
  });

  it('purchase でも日付欄の呼び名は「発売日」のまま', () => {
    render(
      <BasicInfoSection
        form={baseForm}
        masterData={md}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
        platformTypeFilter='purchase'
      />
    );
    expect(screen.getByText('発売日')).toBeInTheDocument();
  });
});

describe('BasicInfoSection - 評価フィールド', () => {
  it('modifiedFields に score が含まれるときリセットボタンが表示される', () => {
    render(
      <BasicInfoSection
        form={baseForm}
        masterData={masterData}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
        modifiedFields={new Set(['score'])}
        onResetField={vi.fn()}
      />
    );
    // 評価ラベルの隣にリセットボタンが表示される
    const label = screen.getByText('評価');
    const resetBtn = label.parentElement?.querySelector('button');
    expect(resetBtn).toBeTruthy();
  });

  it('modifiedFields に score がないときリセットボタンが表示されない', () => {
    render(
      <BasicInfoSection
        form={baseForm}
        masterData={masterData}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
        modifiedFields={new Set<string>()}
        onResetField={vi.fn()}
      />
    );
    const label = screen.getByText('評価');
    const resetBtn = label.parentElement?.querySelector('button');
    expect(resetBtn).toBeFalsy();
  });

  it('リセットボタンクリックで onResetField("score") が呼ばれる', async () => {
    const onResetField = vi.fn();
    render(
      <BasicInfoSection
        form={baseForm}
        masterData={masterData}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
        modifiedFields={new Set(['score'])}
        onResetField={onResetField}
      />
    );
    const label = screen.getByText('評価');
    const resetBtn = label.parentElement?.querySelector('button') as HTMLButtonElement;
    await userEvent.click(resetBtn);
    expect(onResetField).toHaveBeenCalledWith('score');
  });
});

describe('BasicInfoSection - mainFileName ボタン', () => {
  it('mainFileName を渡すとファイル名コピーボタンが表示される', () => {
    render(
      <BasicInfoSection
        form={baseForm}
        masterData={masterData}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
        mainFileName='作品タイトル.zip'
      />
    );
    expect(screen.getByRole('button', { name: 'ファイル名をタイトルに使用' })).toBeTruthy();
  });

  it('mainFileName なしのときボタンが表示されない', () => {
    render(
      <BasicInfoSection
        form={baseForm}
        masterData={masterData}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
      />
    );
    expect(screen.queryByRole('button', { name: 'ファイル名をタイトルに使用' })).toBeNull();
  });

  it('ボタンクリックで setTitle が拡張子除去名で呼ばれる', async () => {
    const setTitle = vi.fn();
    const form = { ...baseForm, setTitle };
    render(
      <BasicInfoSection
        form={form}
        masterData={masterData}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
        mainFileName='作品タイトル.zip'
      />
    );
    const btn = screen.getByRole('button', { name: 'ファイル名をタイトルに使用' });
    await userEvent.click(btn);
    expect(setTitle).toHaveBeenCalledWith('作品タイトル');
  });
});

describe('BasicInfoSection - contentTypeLocked', () => {
  const renderSection = (contentTypeLocked?: boolean) =>
    render(
      <BasicInfoSection
        form={baseForm}
        masterData={masterData}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
        contentTypeLocked={contentTypeLocked}
      />
    );

  it('contentTypeLocked のとき作品形式セレクタが無効になる', () => {
    renderSection(true);
    expect(screen.getByRole('combobox', { name: '作品形式' })).toBeDisabled();
  });

  it('contentTypeLocked のとき理由の補足文を表示する', () => {
    renderSection(true);
    expect(screen.getByText(/アップロード済みのため変更できません/)).toBeInTheDocument();
  });

  it('contentTypeLocked 未指定なら無効化も補足文もしない（追加ページの既存動作）', () => {
    renderSection();
    expect(screen.getByRole('combobox', { name: '作品形式' })).not.toBeDisabled();
    expect(screen.queryByText(/アップロード済みのため変更できません/)).not.toBeInTheDocument();
  });
});

describe('BasicInfoSection - 引き継ぎ候補スロット', () => {
  it('carryoverSlot を渡すとタイトル欄の下に描画される', () => {
    render(
      <BasicInfoSection
        form={baseForm}
        masterData={masterData}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
        carryoverSlot={<div data-testid='carryover-slot' />}
      />
    );

    expect(screen.getByTestId('carryover-slot')).toBeInTheDocument();
  });

  it('carryoverSlot を渡さなければ何も出ない（編集画面では非表示のまま）', () => {
    render(
      <BasicInfoSection
        form={baseForm}
        masterData={masterData}
        compatibleContentTypes={[{ id: 'manga', name: '漫画' }]}
      />
    );

    expect(screen.queryByTestId('carryover-slot')).not.toBeInTheDocument();
  });
});
