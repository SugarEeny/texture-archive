import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { EntityPickerCreateForm } from './EntityPickerCreateForm';
import type { EntityPickerCreateFormProps } from './EntityPickerCreateForm';
import { api } from '@/services/api';
import { ApiError } from '@/services/apiFetch';

const mockMasterRefresh = vi.fn(async () => {});
vi.mock('@/contexts/useMasterData', () => ({
  useMasterData: () => ({ refresh: mockMasterRefresh })
}));

vi.mock('@/services/api', () => ({
  api: {
    createCreator: vi.fn(),
    createPublisher: vi.fn(),
    uploadCreatorIcon: vi.fn(),
    uploadPublisherIcon: vi.fn()
  }
}));

const CREATED_CREATOR = {
  id: 7,
  name: 'ろすと',
  distinguishingText: '漫画家',
  iconPath: null,
  coverPath: null,
  usageCount: 0,
  links: [],
  aliases: [],
  adult: null,
  roleIds: []
};

const CREATED_PUBLISHER = {
  id: 3,
  name: 'すたじお',
  nameReading: null,
  iconPath: null,
  usageCount: 0,
  links: [],
  aliases: []
};

function renderForm(over: Partial<EntityPickerCreateFormProps> = {}) {
  const props: EntityPickerCreateFormProps = {
    kind: 'creator',
    initialName: 'ろすと',
    onBack: vi.fn(),
    onCreated: vi.fn(),
    ...over
  };
  render(<EntityPickerCreateForm {...props} />);
  return props;
}

/** ピッカーの隠し file input へ直接ファイルを流す（PublisherIconPicker のテストと同じ手） */
function selectIcon(): File {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  const file = new File(['dummy'], 'icon.png', { type: 'image/png' });
  fireEvent.change(input, { target: { files: [file] } });
  return file;
}

const submitButton = () => screen.getByRole('button', { name: '作成して選択' });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.createCreator).mockResolvedValue(CREATED_CREATOR);
  vi.mocked(api.createPublisher).mockResolvedValue(CREATED_PUBLISHER);
  vi.mocked(api.uploadCreatorIcon).mockResolvedValue(undefined);
  vi.mocked(api.uploadPublisherIcon).mockResolvedValue(undefined);
});

describe('EntityPickerCreateForm', () => {
  it('検索欄の文字列が名前の初期値として入っている', () => {
    renderForm({ initialName: 'ろすと' });
    expect(screen.getByLabelText('名前')).toHaveValue('ろすと');
  });

  it('名前が空だと作成ボタンが無効', () => {
    renderForm({ initialName: '' });
    expect(submitButton()).toBeDisabled();
  });

  it('名前を入力すると作成ボタンが有効になる', () => {
    renderForm({ initialName: '' });
    fireEvent.change(screen.getByLabelText('名前'), { target: { value: 'ろすと' } });
    expect(submitButton()).toBeEnabled();
  });

  it('creator では識別テキスト欄が出る', () => {
    renderForm({ kind: 'creator' });
    expect(screen.getByLabelText('識別テキスト')).toBeInTheDocument();
  });

  it('publisher では識別テキスト欄が出ない', () => {
    renderForm({ kind: 'publisher', initialName: 'すたじお' });
    expect(screen.queryByLabelText('識別テキスト')).not.toBeInTheDocument();
  });

  it('creator の作成に成功すると onCreated が id・名前・識別テキストで呼ばれる', async () => {
    const { onCreated } = renderForm({ kind: 'creator', initialName: 'ろすと' });
    fireEvent.change(screen.getByLabelText('識別テキスト'), { target: { value: '漫画家' } });
    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(onCreated).toHaveBeenCalledWith({
        id: 7,
        name: 'ろすと',
        distinguishingText: '漫画家'
      })
    );
    expect(api.createCreator).toHaveBeenCalledWith({
      name: 'ろすと',
      distinguishingText: '漫画家'
    });
  });

  it('creator を作ったら、プランなどの作者の選択肢も取り直す', async () => {
    const { onCreated } = renderForm({ kind: 'creator' });
    fireEvent.click(submitButton());
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(mockMasterRefresh).toHaveBeenCalledTimes(1);
  });

  it('publisher の作成では識別テキストなしで onCreated が呼ばれる', async () => {
    const { onCreated } = renderForm({ kind: 'publisher', initialName: 'すたじお' });
    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(onCreated).toHaveBeenCalledWith({ id: 3, name: 'すたじお', distinguishingText: null })
    );
    expect(api.createPublisher).toHaveBeenCalledWith({ name: 'すたじお' });
  });

  it('アイコンを選んでいれば作成後に返ってきた id でアップロードする', async () => {
    renderForm({ kind: 'creator', initialName: 'ろすと' });
    const file = selectIcon();
    fireEvent.click(submitButton());

    await waitFor(() => expect(api.uploadCreatorIcon).toHaveBeenCalledWith(7, file));
    // id は作成の返り値からしか得られないので、呼び出し順は create が先である必要がある
    const createOrder = vi.mocked(api.createCreator).mock.invocationCallOrder[0];
    const uploadOrder = vi.mocked(api.uploadCreatorIcon).mock.invocationCallOrder[0];
    expect(createOrder).toBeLessThan(uploadOrder);
  });

  it('publisher でもアイコンを選んでいればアップロードする', async () => {
    renderForm({ kind: 'publisher', initialName: 'すたじお' });
    const file = selectIcon();
    fireEvent.click(submitButton());

    await waitFor(() => expect(api.uploadPublisherIcon).toHaveBeenCalledWith(3, file));
  });

  it('アイコン未選択ならアップロードを呼ばない', async () => {
    const { onCreated } = renderForm({ kind: 'creator', initialName: 'ろすと' });
    fireEvent.click(submitButton());

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(api.uploadCreatorIcon).not.toHaveBeenCalled();
  });

  it('同名で 409 になったら画面内にエラーを出し onCreated を呼ばない', async () => {
    vi.mocked(api.createPublisher).mockRejectedValue(
      new ApiError(409, '同名のパブリッシャーが既に存在します')
    );
    const { onCreated } = renderForm({ kind: 'publisher', initialName: 'すたじお' });
    fireEvent.click(submitButton());

    expect(await screen.findByText(/同じ名前が既に登録されています/)).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('creator の重複エラーには識別テキストで区別できる旨を添える', async () => {
    vi.mocked(api.createCreator).mockRejectedValue(
      new ApiError(409, '同名・同識別テキストのクリエイターが既に存在します')
    );
    renderForm({ kind: 'creator', initialName: 'ろすと' });
    fireEvent.click(submitButton());

    expect(await screen.findByText(/識別テキストを変えて区別できます/)).toBeInTheDocument();
  });

  // 判定はサーバーの文言ではなく status で行う。サーバーが文言を変えても壊れてはいけない
  it('サーバーの文言が変わっても 409 なら重複として扱う', async () => {
    vi.mocked(api.createCreator).mockRejectedValue(new ApiError(409, '重複しています'));
    renderForm({ kind: 'creator', initialName: 'ろすと' });
    fireEvent.click(submitButton());

    expect(await screen.findByText(/識別テキストを変えて区別できます/)).toBeInTheDocument();
  });

  it('重複以外の失敗はサーバーの理由をそのまま出す', async () => {
    vi.mocked(api.createCreator).mockRejectedValue(new ApiError(400, 'name は必須です'));
    const { onCreated } = renderForm({ kind: 'creator', initialName: 'ろすと' });
    fireEvent.click(submitButton());

    expect(await screen.findByText('name は必須です')).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
  });

  // 「既に存在」を含む文言でも 409 でなければ重複扱いにしない（文言マッチへの逆戻り防止）
  it('409 以外はサーバーの理由をそのまま出す', async () => {
    vi.mocked(api.createCreator).mockRejectedValue(
      new ApiError(500, 'クリエイターの作成に失敗しました')
    );
    renderForm({ kind: 'creator', initialName: 'ろすと' });
    fireEvent.click(submitButton());

    expect(await screen.findByText('クリエイターの作成に失敗しました')).toBeInTheDocument();
    expect(screen.queryByText(/同じ名前が既に登録されています/)).not.toBeInTheDocument();
  });

  it('アイコンのアップロードだけ失敗しても人物の作成は成功として扱う', async () => {
    vi.mocked(api.uploadCreatorIcon).mockRejectedValue(new Error('アイコンのアップロードに失敗'));
    const { onCreated } = renderForm({ kind: 'creator', initialName: 'ろすと' });
    selectIcon();
    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(onCreated).toHaveBeenCalledWith({
        id: 7,
        name: 'ろすと',
        distinguishingText: '漫画家'
      })
    );
    expect(screen.queryByText(/失敗/)).not.toBeInTheDocument();
  });

  it('フッターの戻るで onBack が呼ばれる', () => {
    const { onBack } = renderForm();
    fireEvent.click(screen.getByRole('button', { name: '戻る' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('見出しの戻る導線でも onBack が呼ばれる', () => {
    const { onBack } = renderForm();
    fireEvent.click(screen.getByRole('button', { name: '一覧へ戻る' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('作成中は二重送信できない', async () => {
    vi.mocked(api.createCreator).mockReturnValue(new Promise<never>(() => {}));
    renderForm({ kind: 'creator', initialName: 'ろすと' });
    fireEvent.click(submitButton());

    await waitFor(() => expect(submitButton()).toBeDisabled());
    fireEvent.click(submitButton());
    expect(api.createCreator).toHaveBeenCalledTimes(1);
  });
});
