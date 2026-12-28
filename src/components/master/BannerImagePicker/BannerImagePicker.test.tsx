import { describe, it, expect, vi, afterEach, type Mock } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BannerImagePicker } from './BannerImagePicker';
import type { BannerImagePickApi } from '@/hooks/useBannerImagePick';

/** 呼び出しを検査したいので、操作の 3 つは Mock 型のまま持つ */
interface MockedPick extends Omit<
  BannerImagePickApi,
  'submitBanner' | 'select' | 'clear' | 'reset'
> {
  select: Mock<(file: File) => void>;
  clear: Mock<() => void>;
  reset: Mock<() => void>;
}

function makePick(
  overrides: Partial<Omit<MockedPick, 'select' | 'clear' | 'reset'>> = {}
): MockedPick {
  return {
    displayUrl: null,
    fileName: null,
    isDirty: false,
    error: null,
    select: vi.fn<(file: File) => void>(),
    clear: vi.fn<() => void>(),
    reset: vi.fn<() => void>(),
    ...overrides
  };
}

const REGISTERED_URL = '/api/media/subscription-plans/3/banner?v=banner-0123456789ab.png';

function fileInput(): HTMLInputElement {
  return screen.getByTestId('banner-file-input') as HTMLInputElement;
}

function png(name = 'banner.png') {
  return new File(['dummy'], name, { type: 'image/png' });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('BannerImagePicker（未設定）', () => {
  it('ラベル・破線の帯・補足文を出す', () => {
    render(<BannerImagePicker pick={makePick()} />);
    expect(screen.getByText('バナー画像')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /画像を選択、またはドロップ/ })).toBeInTheDocument();
    expect(screen.getByText('横長（16:9〜3:1 程度）・png / webp / jpeg / gif')).toBeInTheDocument();
    // 未設定ではプレビューも、差し替え / クリアも出さない
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '差し替える' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'クリア' })).not.toBeInTheDocument();
  });

  it('帯は破線・高さ 40px の button で、ファイル input は対応形式だけを受ける', () => {
    render(<BannerImagePicker pick={makePick()} />);
    const band = screen.getByRole('button', { name: /画像を選択、またはドロップ/ });
    expect(band).toHaveAttribute('type', 'button');
    expect(band).toHaveClass('h-10', 'border-dashed', 'border-border-strong');
    expect(fileInput()).toHaveAttribute('accept', 'image/png,image/webp,image/jpeg,image/gif');
  });

  it('帯のクリックでファイル選択を開く', async () => {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    render(<BannerImagePicker pick={makePick()} />);
    await userEvent.click(screen.getByRole('button', { name: /画像を選択、またはドロップ/ }));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('キーボード（Tab → Enter）でも選べる', async () => {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    const user = userEvent.setup();
    render(<BannerImagePicker pick={makePick()} />);
    await user.tab();
    expect(screen.getByRole('button', { name: /画像を選択、またはドロップ/ })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('ファイルを選ぶ（input change）と select が呼ばれる', () => {
    const pick = makePick();
    render(<BannerImagePicker pick={pick} />);
    const file = png();
    fireEvent.change(fileInput(), { target: { files: [file] } });
    expect(pick.select).toHaveBeenCalledExactlyOnceWith(file);
  });

  it('ファイルを帯へドロップすると select が呼ばれる', () => {
    const pick = makePick();
    render(<BannerImagePicker pick={pick} />);
    const file = png();
    fireEvent.drop(screen.getByRole('button', { name: /画像を選択、またはドロップ/ }), {
      dataTransfer: { files: [file] }
    });
    expect(pick.select).toHaveBeenCalledExactlyOnceWith(file);
  });

  it('ファイルを含まないドロップ（文字列のドラッグ等）は何もしない', () => {
    const pick = makePick();
    render(<BannerImagePicker pick={pick} />);
    fireEvent.drop(screen.getByRole('button', { name: /画像を選択、またはドロップ/ }), {
      dataTransfer: { files: [] }
    });
    expect(pick.select).not.toHaveBeenCalled();
  });

  it('ドラッグ中は枠が primary になり、外れたら戻る', () => {
    render(<BannerImagePicker pick={makePick()} />);
    const band = screen.getByRole('button', { name: /画像を選択、またはドロップ/ });
    fireEvent.dragOver(band);
    expect(band).toHaveClass('border-primary');
    fireEvent.dragLeave(band);
    expect(band).not.toHaveClass('border-primary');
    expect(band).toHaveClass('border-border-strong');
  });
});

describe('BannerImagePicker（設定済み）', () => {
  it('プレビューを全幅・2:1 の枠に収める（切らずに object-contain）', () => {
    render(<BannerImagePicker pick={makePick({ displayUrl: REGISTERED_URL })} />);
    const img = screen.getByRole('img');
    expect(img).toHaveAttribute('src', REGISTERED_URL);
    expect(img).toHaveClass('object-contain');
    expect(img.parentElement).toHaveClass('aspect-[2/1]', 'w-full', 'bg-muted', 'overflow-hidden');
    // 設定済みでは帯と補足文は出さない
    expect(screen.queryByRole('button', { name: /画像を選択、またはドロップ/ })).toBeNull();
  });

  it('登録済みの画像（実名を保存していない）は「登録済みの画像」と出す', () => {
    render(<BannerImagePicker pick={makePick({ displayUrl: REGISTERED_URL, fileName: null })} />);
    expect(screen.getByText('登録済みの画像')).toBeInTheDocument();
  });

  it('新しく選んだ直後は実ファイル名を出す', () => {
    render(
      <BannerImagePicker
        pick={makePick({ displayUrl: 'blob:preview-1', fileName: 'my-banner.png', isDirty: true })}
      />
    );
    expect(screen.getByText('my-banner.png')).toBeInTheDocument();
    expect(screen.queryByText('登録済みの画像')).not.toBeInTheDocument();
  });

  it('画像を読み込んだら「W × H px」を出す', () => {
    render(<BannerImagePicker pick={makePick({ displayUrl: REGISTERED_URL })} />);
    const img = screen.getByRole('img');
    expect(screen.queryByText(/px$/)).not.toBeInTheDocument();
    Object.defineProperty(img, 'naturalWidth', { value: 1600 });
    Object.defineProperty(img, 'naturalHeight', { value: 800 });
    fireEvent.load(img);
    expect(screen.getByText('1600 × 800 px')).toBeInTheDocument();
  });

  it('寸法は今表示している画像のものだけ出す（差し替えた直後に古い寸法を見せない）', () => {
    const { rerender } = render(
      <BannerImagePicker pick={makePick({ displayUrl: REGISTERED_URL })} />
    );
    const img = screen.getByRole('img');
    Object.defineProperty(img, 'naturalWidth', { value: 1600 });
    Object.defineProperty(img, 'naturalHeight', { value: 800 });
    fireEvent.load(img);
    expect(screen.getByText('1600 × 800 px')).toBeInTheDocument();

    rerender(
      <BannerImagePicker
        pick={makePick({ displayUrl: 'blob:preview-2', fileName: 'b.png', isDirty: true })}
      />
    );
    expect(screen.queryByText('1600 × 800 px')).not.toBeInTheDocument();
  });

  it('「差し替える」でファイル選択を開き、選んだファイルで select が呼ばれる', async () => {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    const pick = makePick({ displayUrl: REGISTERED_URL });
    render(<BannerImagePicker pick={pick} />);
    await userEvent.click(screen.getByRole('button', { name: '差し替える' }));
    expect(click).toHaveBeenCalledTimes(1);

    const file = png('next.png');
    fireEvent.change(fileInput(), { target: { files: [file] } });
    expect(pick.select).toHaveBeenCalledExactlyOnceWith(file);
  });

  it('プレビューへのドロップでも差し替えられ、ドラッグ中は枠が primary になる', () => {
    const pick = makePick({ displayUrl: REGISTERED_URL });
    render(<BannerImagePicker pick={pick} />);
    const frame = screen.getByRole('img').parentElement as HTMLElement;
    fireEvent.dragOver(frame);
    expect(frame).toHaveClass('border-primary');

    const file = png('dropped.png');
    fireEvent.drop(frame, { dataTransfer: { files: [file] } });
    expect(pick.select).toHaveBeenCalledExactlyOnceWith(file);
    expect(frame).not.toHaveClass('border-primary');
  });

  it('「クリア」で clear が呼ばれる', async () => {
    const pick = makePick({ displayUrl: REGISTERED_URL });
    render(<BannerImagePicker pick={pick} />);
    await userEvent.click(screen.getByRole('button', { name: 'クリア' }));
    expect(pick.clear).toHaveBeenCalledOnce();
  });
});

describe('BannerImagePicker（エラー）', () => {
  it('文言を role=alert で出し、帯の破線を destructive にする', () => {
    render(
      <BannerImagePicker
        pick={makePick({ error: 'SVG は使えません（png / webp / jpeg / gif）' })}
      />
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'SVG は使えません（png / webp / jpeg / gif）'
    );
    expect(screen.getByRole('alert')).toHaveClass('text-xs', 'text-destructive');
    const band = screen.getByRole('button', { name: /画像を選択、またはドロップ/ });
    expect(band).toHaveClass('border-destructive');
    expect(band).toHaveClass('border-dashed');
    // 既定の枠色が残ると、CSS の記述順しだいで destructive が負ける
    expect(band).not.toHaveClass('border-border-strong');
  });

  it('設定済みでも文言を出し、プレビューの枠を destructive にする', () => {
    render(
      <BannerImagePicker
        pick={makePick({
          displayUrl: REGISTERED_URL,
          error: 'ファイルが大きすぎます（上限 50MB）'
        })}
      />
    );
    expect(screen.getByRole('alert')).toHaveTextContent('ファイルが大きすぎます（上限 50MB）');
    expect(screen.getByRole('img').parentElement).toHaveClass('border-destructive');
  });

  it('エラーが無ければ alert を出さない', () => {
    render(<BannerImagePicker pick={makePick()} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('BannerImagePicker（変更の印）', () => {
  it('未変更ならリセットも警告色の枠も出さない', () => {
    render(<BannerImagePicker pick={makePick({ displayUrl: REGISTERED_URL })} />);
    expect(screen.queryByRole('button', { name: 'リセット' })).not.toBeInTheDocument();
    expect(screen.getByRole('img').parentElement).not.toHaveClass('border-warning');
  });

  it('dirty なら警告色の枠とリセットを出し、リセットで reset が呼ばれる', async () => {
    const pick = makePick({ displayUrl: 'blob:preview-1', fileName: 'a.png', isDirty: true });
    render(<BannerImagePicker pick={pick} />);
    expect(screen.getByRole('img').parentElement).toHaveClass('border-warning');
    await userEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(pick.reset).toHaveBeenCalledOnce();
  });

  it('既存をクリアして空になった帯（dirty）にも警告色の枠とリセットを出す', () => {
    render(<BannerImagePicker pick={makePick({ displayUrl: null, isDirty: true })} />);
    expect(screen.getByRole('button', { name: /画像を選択、またはドロップ/ })).toHaveClass(
      'border-warning'
    );
    expect(screen.getByRole('button', { name: 'リセット' })).toBeInTheDocument();
  });

  it('エラーは警告色より優先して見せる', () => {
    render(<BannerImagePicker pick={makePick({ displayUrl: null, isDirty: true, error: 'NG' })} />);
    const band = screen.getByRole('button', { name: /画像を選択、またはドロップ/ });
    expect(band).toHaveClass('border-destructive');
    expect(band).not.toHaveClass('border-warning');
  });

  it('リセットは他の欄と同じく label の横に置く', () => {
    render(<BannerImagePicker pick={makePick({ isDirty: true })} />);
    const group = screen.getByRole('group', { name: 'バナー画像' });
    expect(within(group).getByRole('button', { name: 'リセット' })).toBeInTheDocument();
  });
});

describe('BannerImagePicker（preset）', () => {
  it('既定（planBanner）は従来のラベル・補足文・2:1', () => {
    render(<BannerImagePicker pick={makePick({ displayUrl: REGISTERED_URL })} />);
    expect(screen.getByText('バナー画像')).toBeInTheDocument();
    expect(screen.getByRole('img').parentElement).toHaveClass('aspect-[2/1]');
  });

  it('creatorCover（未設定）はラベル・補足文・帯の高さが変わる', () => {
    render(<BannerImagePicker preset='creatorCover' pick={makePick()} />);
    expect(screen.getByText('カバー画像')).toBeInTheDocument();
    expect(screen.getByText('横長（3:1〜4:1 程度）・png / webp / jpeg / gif')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /画像を選択、またはドロップ/ })).toHaveClass(
      'h-10',
      '@lg:h-16'
    );
  });

  it('creatorCover（設定済み）はプレビューが 4:1 で alt も変わる', () => {
    render(
      <BannerImagePicker preset='creatorCover' pick={makePick({ displayUrl: REGISTERED_URL })} />
    );
    const img = screen.getByRole('img', { name: 'カバー画像のプレビュー' });
    expect(img.parentElement).toHaveClass('aspect-[4/1]');
    expect(img.parentElement).not.toHaveClass('aspect-[2/1]');
  });

  it('planBanner（設定済み）は @lg で 240px | 残りの grid になり、ヒントを情報側に出す', () => {
    render(<BannerImagePicker pick={makePick({ displayUrl: REGISTERED_URL })} />);
    const wrap = screen.getByRole('img').parentElement?.parentElement;
    expect(wrap).toHaveClass('@lg:grid', '@lg:grid-cols-[240px_minmax(0,1fr)]', '@lg:gap-6');
    const hint = screen.getByText('横長（16:9〜3:1 程度）・png / webp / jpeg / gif');
    expect(hint).toHaveClass('hidden', '@lg:block');
    expect(wrap).toContainElement(hint);
    expect(hint.parentElement).toHaveClass('@lg:flex-col', '@lg:items-start');
  });

  it('creatorCover（設定済み）は grid クラスもヒントも出さない', () => {
    render(
      <BannerImagePicker preset='creatorCover' pick={makePick({ displayUrl: REGISTERED_URL })} />
    );
    const wrap = screen.getByRole('img').parentElement?.parentElement;
    expect(wrap?.className).not.toContain('grid');
    expect(screen.queryByText('横長（3:1〜4:1 程度）・png / webp / jpeg / gif')).toBeNull();
  });

  it('planBanner（未設定）の帯は従来どおり（grid なし）', () => {
    render(<BannerImagePicker pick={makePick()} />);
    expect(screen.getByRole('button', { name: /画像を選択、またはドロップ/ })).toHaveClass('h-10');
    expect(document.querySelector('[class*="grid-cols-[240px"]')).toBeNull();
  });
});
