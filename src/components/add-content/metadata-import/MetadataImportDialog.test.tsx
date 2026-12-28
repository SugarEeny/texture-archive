import { describe, expect, it, vi } from 'vitest';
import { render, screen, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MetadataImportDialog } from './MetadataImportDialog';
import {
  EntitySuggestionsTestProvider,
  makeEntitySuggestion
} from '../../../test-utils/entitySuggestions';
import type { ExtractedMetadata } from '../../../utils/fileMetadata/types';
import type { TagSuggestion } from '../../../services/api';
import { MemoryRouter } from 'react-router-dom';
import type { CollectedDialogContext } from '../../../utils/collected/collectedTypes';

const METADATA: ExtractedMetadata = {
  source: 'comicinfo',
  title: '魔女の旅',
  creators: [
    { name: '山田太郎', sourceRole: 'Writer' },
    { name: '鈴木花子', sourceRole: 'Penciller' }
  ],
  tagNames: ['ファンタジー', '冒険'],
  publisher: 'さんぷる社',
  seriesName: '魔女の旅',
  volNumber: 3,
  releaseDate: '2020-05-03'
};

const CREATOR_TYPES = [
  { id: 'author', name: '作者' },
  { id: 'illust', name: 'イラスト' },
  { id: 'voice', name: '声優' },
  { id: 'music', name: '音楽' }
];

const KNOWN_TAGS: TagSuggestion[] = [
  {
    id: 10,
    name: 'ファンタジー',
    categoryId: 1,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 5,
    aliases: []
  }
];

/** 音声の代表アーティスト。反映先は購入 = サークル / 定期購読 = 作者 */
const AUDIO_METADATA: ExtractedMetadata = {
  source: 'audio',
  title: '魔女の旅',
  primaryCreator: 'サークルA',
  creators: [],
  tagNames: []
};

/** 演者ロールが作品形式で変わるケース */
const AUDIO_WITH_CREDITS: ExtractedMetadata = {
  source: 'audio',
  creators: [{ name: '花子', sourceRole: 'artist' }],
  tagNames: []
};

const EMPTY_CURRENT = {
  title: '',
  primaryCreatorName: '',
  publisherName: '',
  seriesName: '',
  volNumber: '',
  releaseDate: '',
  creators: [],
  tags: []
};

async function renderDialog(overrides: Partial<Parameters<typeof MetadataImportDialog>[0]> = {}) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const onOpenNewTag = vi.fn();
  await act(async () => {
    render(
      <EntitySuggestionsTestProvider
        publishers={[makeEntitySuggestion(7, 'さんぷる社', { totalCount: 3 })]}
      >
        <MetadataImportDialog
          open
          metadata={METADATA}
          target='main'
          current={EMPTY_CURRENT}
          autoTitle=''
          primaryCreatorLabel='サークル'
          releaseDateLabel='発売日'
          showPublisher
          contentTypeId='manga'
          creatorTypes={CREATOR_TYPES}
          knownTags={KNOWN_TAGS}
          onOpenNewTag={onOpenNewTag}
          onCancel={onCancel}
          onConfirm={onConfirm}
          {...overrides}
        />
      </EntitySuggestionsTestProvider>
    );
  });
  return { onConfirm, onCancel, onOpenNewTag, user: userEvent.setup() };
}

describe('MetadataImportDialog', () => {
  // 個別の役割 Select は解決済みのクレジットには出なくなった（そのまま入る側の
  // 「クレジット」カードへ集約される）ので、そちらのテキストで確認する
  it('作品形式に沿った役割を初期値にする', async () => {
    await renderDialog({
      metadata: AUDIO_WITH_CREDITS,
      contentTypeId: 'voice',
      creatorTypes: CREATOR_TYPES
    });

    expect(screen.getByText('花子〈声優〉')).toBeInTheDocument();
  });

  it('空欄の項目にチェックが入った状態で開き、取り込むとパッチを返す', async () => {
    const { onConfirm, user } = await renderDialog();

    expect(screen.getByRole('checkbox', { name: 'タイトル' })).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'この内容で進める' }));

    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '魔女の旅',
        publisherName: 'さんぷる社',
        seriesName: '魔女の旅',
        volNumber: '3',
        releaseDate: '2020-05-03'
      })
    );
  });

  it('ユーザーが入力済みの項目はチェックを外した状態で開き、現在値を併記する', async () => {
    await renderDialog({
      current: { ...EMPTY_CURRENT, title: '自分で決めたタイトル' }
    });

    expect(screen.getByRole('checkbox', { name: 'タイトル' })).not.toBeChecked();
    expect(screen.getByText('自分で決めたタイトル → 魔女の旅')).toBeInTheDocument();
  });

  it('未入力の必須項目をその場で埋められる', async () => {
    const { onConfirm, user } = await renderDialog({
      metadata: null,
      contentTypeId: 'manga',
      primaryEntityName: '',
      current: { ...EMPTY_CURRENT, title: '魔女の旅' }
    });

    await user.click(screen.getByLabelText(/サークル/));
    await user.click(await screen.findByText('さんぷる社'));
    await user.click(screen.getByRole('button', { name: 'この内容で進める' }));

    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ primaryEntity: { id: 7, name: 'さんぷる社' } })
    );
  });

  // 取り込みで埋まるなら要確認に出さない。外せばまた現れる
  it('取り込む代表者のチェックを外すと必須欄が現れる', async () => {
    const { user } = await renderDialog({
      metadata: AUDIO_METADATA,
      contentTypeId: 'manga',
      primaryEntityName: ''
    });

    expect(screen.queryByRole('textbox', { name: /サークル/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: /サークル/ }));

    expect(screen.getByRole('textbox', { name: /サークル/ })).toBeInTheDocument();
  });

  // 採録では publisher（サークル名）を取り込むので、それも「埋まる」側に数える
  it('publisher を取り込むなら必須欄を出さず、外すと現れる', async () => {
    const { user } = await renderDialog({
      metadata: {
        source: 'collected',
        title: 'サークル名だけ来る採録',
        publisher: 'サークルZ',
        creators: [],
        tagNames: []
      },
      contentTypeId: 'manga',
      primaryEntityName: ''
    });

    expect(screen.queryByRole('textbox', { name: /サークル/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: /サークル/ }));

    expect(screen.getByRole('textbox', { name: /サークル/ })).toBeInTheDocument();
  });

  // 採録でサークルが無く代表者だけ来たときは購入の作者へ入る。それも「埋まる」側に数える
  it('代表者だけの採録は purchaseAuthor で埋まるので必須欄を出さず、外すと現れる', async () => {
    const { onConfirm, user } = await renderDialog({
      metadata: {
        source: 'collected',
        title: '作者から買った',
        primaryCreator: '山田',
        primaryCreatorId: 21,
        creators: [],
        tagNames: []
      },
      contentTypeId: 'manga',
      primaryEntityName: ''
    });

    expect(screen.queryByRole('textbox', { name: /サークル/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'この内容で進める' }));
    expect(onConfirm.mock.calls[0][0].purchaseAuthor).toEqual({ id: 21, name: '山田' });
    expect(onConfirm.mock.calls[0][0]).not.toHaveProperty('publisherName');

    await user.click(screen.getByRole('checkbox', { name: /サークル/ }));
    expect(screen.getByRole('textbox', { name: /サークル/ })).toBeInTheDocument();
  });

  // 埋めた瞬間に欄ごと消えると、入れた値がどこへ行ったのか分からなくなる
  it('必須欄は埋めたあとも出したままにする', async () => {
    const { user } = await renderDialog({
      metadata: null,
      contentTypeId: 'manga',
      primaryEntityName: '',
      current: { ...EMPTY_CURRENT, title: '魔女の旅' }
    });

    await user.click(screen.getByRole('textbox', { name: /サークル/ }));
    await user.click(await screen.findByText('さんぷる社'));

    expect(screen.getByRole('textbox', { name: /サークル/ })).toHaveValue('さんぷる社');
  });

  // ここが機能の核心。形式を選び直すと、クレジットの役割がその場で変わる
  it('作品形式を選び直すとクレジットの役割が追従する', async () => {
    const { user } = await renderDialog({
      metadata: AUDIO_WITH_CREDITS,
      contentTypeId: 'audio',
      contentTypeChoices: [
        { id: 'audio', name: '音楽' },
        { id: 'voice', name: 'ボイス' }
      ]
    });

    expect(screen.getByText('花子〈音楽〉')).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: '作品形式を選ぶ' }));
    await user.click(await screen.findByText('ボイス'));

    expect(screen.getByText('花子〈声優〉')).toBeInTheDocument();
  });

  it('選び直した作品形式をパッチに載せる', async () => {
    const { onConfirm, user } = await renderDialog({
      metadata: AUDIO_WITH_CREDITS,
      contentTypeId: 'audio',
      contentTypeChoices: [
        { id: 'audio', name: '音楽' },
        { id: 'voice', name: 'ボイス' }
      ]
    });

    await user.click(screen.getByRole('combobox', { name: '作品形式を選ぶ' }));
    await user.click(await screen.findByText('ボイス'));
    await user.click(screen.getByRole('button', { name: 'この内容で進める' }));

    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        contentTypeId: 'voice',
        creators: [{ id: null, name: '花子', roleId: 'voice' }]
      })
    );
  });

  it('候補が1つしか無ければ作品形式は聞かない', async () => {
    await renderDialog({ contentTypeChoices: [{ id: 'manga', name: '漫画' }] });

    expect(screen.queryByText('作品形式')).not.toBeInTheDocument();
  });

  // ただの画像など、解析できないファイルでも作品形式は聞く必要がある
  it('解析結果が無くても作品形式を聞くダイアログとして開く', async () => {
    await renderDialog({
      metadata: null,
      contentTypeChoices: [
        { id: 'manga', name: '漫画' },
        { id: 'cg', name: 'CG' }
      ]
    });

    expect(screen.getByRole('combobox', { name: '作品形式を選ぶ' })).toHaveTextContent('漫画');
    expect(screen.queryByRole('checkbox', { name: 'タイトル' })).not.toBeInTheDocument();
  });

  it('チェックを外した項目はパッチに含まれない', async () => {
    const { onConfirm, user } = await renderDialog();

    await user.click(screen.getByRole('checkbox', { name: 'タイトル' }));
    await user.click(screen.getByRole('button', { name: 'この内容で進める' }));

    expect(onConfirm.mock.calls[0][0]).not.toHaveProperty('title');
  });

  it('キャンセルではパッチを返さない', async () => {
    const { onConfirm, onCancel, user } = await renderDialog();

    await user.click(screen.getByRole('button', { name: 'キャンセル' }));

    expect(onCancel).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('出版社を持たないページでは出版社行を出さない', async () => {
    await renderDialog({ showPublisher: false });

    expect(screen.queryByRole('checkbox', { name: '出版社' })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'タイトル' })).toBeInTheDocument();
  });

  it('variant スロットでは作品全体の項目を出さず、作者とタグだけを扱う', async () => {
    await renderDialog({ target: 'variant' });

    expect(screen.queryByRole('checkbox', { name: 'タイトル' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: '出版社' })).not.toBeInTheDocument();
    expect(screen.getByText(/山田太郎/)).toBeInTheDocument();
  });

  it('代表アーティストを必須欄の名前でラベルし、チェックしてパッチに載せる', async () => {
    const { onConfirm, user } = await renderDialog({ metadata: AUDIO_METADATA });

    const row = screen.getByRole('checkbox', { name: 'サークル' });
    expect(row).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'この内容で進める' }));

    // 購入ページではサークルの欄そのものへ名前で入る（クリエイターの id を持ち込まない）
    expect(onConfirm.mock.calls[0][0].publisherName).toBe('サークルA');
    expect(onConfirm.mock.calls[0][0]).not.toHaveProperty('primaryCreatorName');
  });

  it('作者欄しか無いページでは代表アーティストの行を作者とラベルする', async () => {
    await renderDialog({
      metadata: AUDIO_METADATA,
      primaryCreatorLabel: '作者',
      showPublisher: false
    });

    expect(screen.getByRole('checkbox', { name: '作者' })).toBeInTheDocument();
  });

  it('既存タグに一致した語は取り込む側に入り、未登録の語は要確認に残る', async () => {
    await renderDialog();

    // 「ファンタジー」は登録済みなのでそのまま入る側（タグカード）へ、
    // 「冒険」は未登録なので要確認に残り、作成するか外すかを選ばせる
    expect(screen.getByText('ファンタジー（1件）')).toBeInTheDocument();
    expect(screen.getByText('冒険')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '作成して取り込む' })).toBeInTheDocument();
  });

  // 新規タグ作成はフォームへ直接タグを足すので、要確認に残すと同じ語を二重に作らせてしまう
  it('既にフォームへ入っているタグは要確認に出さない', async () => {
    await renderDialog({
      current: { ...EMPTY_CURRENT, tags: [{ id: 33, name: '冒険' }] }
    });

    expect(screen.queryByText('冒険')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '作成して取り込む' })).not.toBeInTheDocument();
  });

  it('未登録の語を選ぶと新規タグ作成へ回す', async () => {
    const { onOpenNewTag, user } = await renderDialog();

    await user.click(screen.getByRole('button', { name: '作成して取り込む' }));

    expect(onOpenNewTag).toHaveBeenCalledWith('冒険');
  });

  it('「外す」を押すと未登録タグの行が要確認から消える', async () => {
    await renderDialog();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '外す' }));

    expect(screen.queryByText('冒険')).not.toBeInTheDocument();
  });

  it('選択済みタグは取り込みパッチに含まれる', async () => {
    const { onConfirm, user } = await renderDialog();

    await user.click(screen.getByRole('button', { name: 'この内容で進める' }));

    expect(onConfirm.mock.calls[0][0].tags).toEqual([
      { id: 10, name: 'ファンタジー', primaryParentTitle: null }
    ]);
  });

  // releaseDateLabel は呼び出し側（プラットフォーム種別を持つ Shell）が求めてダイアログへ渡す。
  // ここではダイアログがその文字列をそのまま項目名に使うことだけを検算する
  it('買い切りページでは日付欄を「発売日」と表示する', async () => {
    await renderDialog({ releaseDateLabel: '発売日' });

    expect(screen.getByRole('checkbox', { name: '発売日' })).toBeInTheDocument();
  });

  it('SNS のページでは日付欄を「投稿日」と表示する', async () => {
    await renderDialog({ releaseDateLabel: '投稿日', primaryCreatorLabel: '作者' });

    expect(screen.getByRole('checkbox', { name: '投稿日' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: '発売日' })).not.toBeInTheDocument();
  });

  it('検出元と打ち切りの断り書きを表示する', async () => {
    await renderDialog({ metadata: { ...METADATA, source: 'audio', truncated: true } });

    expect(screen.getByText(/音声ファイルのタグ/)).toBeInTheDocument();
    expect(screen.getByText(/先頭 200 ファイル/)).toBeInTheDocument();
  });
});

/** 採録由来。2 行目は対応表に無い表記（未割当） */
const COLLECTED_METADATA: ExtractedMetadata = {
  source: 'collected',
  title: '魔女の旅',
  creators: [
    { name: '山田太郎', sourceRole: '原作', roleId: 'author', creatorId: null },
    { name: '謎の人', sourceRole: '謎の表記', roleId: null, creatorId: null }
  ],
  tagNames: [],
  url: 'https://example.test/item/RJ01',
  platformId: 3,
  externalId: 'RJ01'
};

const COLLECTED_CONTEXT: CollectedDialogContext = {
  collectedId: 12,
  platformId: 3,
  platformName: 'サイトA',
  externalId: 'RJ01',
  linkedContent: null,
  purchase: null,
  hasDescription: false,
  hasListPrice: false,
  hasPaidPrice: false,
  existingKey: null
};

/** 採録由来のダイアログ。フッターが作品へのリンクを持つので Router が要る */
async function renderCollectedDialog(
  overrides: Partial<Parameters<typeof MetadataImportDialog>[0]> = {}
) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  await act(async () => {
    render(
      <MemoryRouter>
        <EntitySuggestionsTestProvider publishers={[]}>
          <MetadataImportDialog
            open
            metadata={COLLECTED_METADATA}
            collected={COLLECTED_CONTEXT}
            target='main'
            current={EMPTY_CURRENT}
            autoTitle=''
            primaryCreatorLabel='サークル'
            releaseDateLabel='発売日'
            showPublisher
            contentTypeId='manga'
            creatorTypes={CREATOR_TYPES}
            knownTags={KNOWN_TAGS}
            onOpenNewTag={vi.fn()}
            onCancel={onCancel}
            onConfirm={onConfirm}
            {...overrides}
          />
        </EntitySuggestionsTestProvider>
      </MemoryRouter>
    );
  });
  return { onConfirm, onCancel, user: userEvent.setup() };
}

describe('MetadataImportDialog - 採録由来', () => {
  it('見出しに採録元と鍵を出す', async () => {
    await renderCollectedDialog();
    expect(screen.getByText('採録（サイトA）· RJ01')).toBeInTheDocument();
  });

  // 役割を人が選んでいない行は、対応表に無い表記としてバッジ付きで要確認に残る
  it('対応表で引けた行はクレジットへ、対応表に無い行は未割当バッジと空の役割 Select で残る', async () => {
    await renderCollectedDialog();
    expect(screen.getByText(/山田太郎/)).toBeInTheDocument();
    expect(screen.getByText('未割当')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: '謎の人 の役割' })).toHaveTextContent('役割を選ぶ');
  });

  it('未割当のままなら確定してもパッチに入らない', async () => {
    const { onConfirm, user } = await renderCollectedDialog();
    await user.click(screen.getByRole('button', { name: 'この内容で進める' }));
    expect(onConfirm.mock.calls[0][0].creators).toEqual([
      { id: null, name: '山田太郎', roleId: 'author' }
    ]);
  });

  // 役割を選んだ行は、その場で取り込み対象になる（未割当のままではチェックする意味が無い）
  it('役割を選ぶと自動で取り込め、覚える対応の一覧に載る', async () => {
    const { onConfirm, user } = await renderCollectedDialog();

    await user.click(screen.getByRole('combobox', { name: '謎の人 の役割' }));
    await user.click(await screen.findByRole('option', { name: 'イラスト' }));

    expect(screen.getByText('新しく覚える対応: 謎の表記 → イラスト')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'この内容で進める' }));
    expect(onConfirm.mock.calls[0][0].creators).toEqual([
      { id: null, name: '山田太郎', roleId: 'author' },
      { id: null, name: '謎の人', roleId: 'illust' }
    ]);
    // 覚える差分は確定時の役割からダイアログが計算し、配線フックへ渡す
    expect(onConfirm.mock.calls[0][1].aliasChanges).toEqual([
      { sourceRole: '謎の表記', from: null, to: 'illust' }
    ]);
  });

  it('確定で鍵入りのパッチと extras（覚える = 既定 ON / 引き取り = 既定 OFF）を返す', async () => {
    const { onConfirm, user } = await renderCollectedDialog();
    await user.click(screen.getByRole('button', { name: 'この内容で進める' }));
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ platformId: 3, externalId: 'RJ01' }),
      { rememberAliases: true, aliasChanges: [], termAliasChanges: [] }
    );
  });

  // 買った事実は他のレーンと同じ扱い（既定 ON・外せば記録されない）
  it('買った事実があれば購入価格の行を出し、確定でパッチに載る', async () => {
    const { onConfirm, user } = await renderCollectedDialog({
      metadata: {
        ...COLLECTED_METADATA,
        purchase: { purchasedAt: '2026-01-25T15:06:00+09:00', price: 1188, currency: 'JPY' }
      }
    });
    expect(screen.getByRole('checkbox', { name: '購入価格' })).toBeChecked();
    expect(screen.getByText(/1,188 JPY/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'この内容で進める' }));
    expect(onConfirm.mock.calls[0][0]).toMatchObject({
      purchase: { price: 1188, currency: 'JPY' }
    });
  });

  it('チェックを外すとパッチに載らない（購入価格はどこにも記録されない）', async () => {
    const { onConfirm, user } = await renderCollectedDialog({
      metadata: {
        ...COLLECTED_METADATA,
        purchase: { purchasedAt: '2026-01-25T15:06:00+09:00', price: 1188, currency: 'JPY' }
      }
    });
    await user.click(screen.getByRole('checkbox', { name: '購入価格' }));
    await user.click(screen.getByRole('button', { name: 'この内容で進める' }));
    expect(onConfirm.mock.calls[0][0].purchase).toBeUndefined();
  });

  it('買った事実が無ければ購入価格の行を出さない', async () => {
    await renderCollectedDialog();
    expect(screen.queryByText('購入価格')).not.toBeInTheDocument();
  });

  it('採録レーンの行と紐付けの案内を出す', async () => {
    await renderCollectedDialog();
    expect(screen.getByRole('checkbox', { name: '商品ページ' })).toBeInTheDocument();
    expect(screen.getByText(/保存後に紐付けます/)).toBeInTheDocument();
  });

  it('ファイル由来（collected 無し）では採録の案内も extras も出さない', async () => {
    const { onConfirm, user } = await renderDialog();
    expect(screen.queryByText(/保存後に紐付けます/)).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: '選んだ対応を覚える' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'この内容で進める' }));
    expect(onConfirm.mock.calls[0]).toHaveLength(1);
  });
});

describe('MetadataImportDialog - 採録の作品ファイル', () => {
  const set = (
    setId: number,
    kind: 'images' | 'audio' | 'video',
    status: 'ready' | 'receiving' | 'imported' = 'ready'
  ) => ({ collectedId: 12, setId, kind, fileCount: 3, totalBytes: 300, status });
  const withSets = (sets = [set(7, 'images'), set(8, 'audio')]) => ({
    ...COLLECTED_CONTEXT,
    fileSets: sets
  });
  const confirm = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: 'この内容で進める' }));
  };

  it('束ごとの行を既定 ON で出し、本体は優先順の先頭。確定に計画が載る', async () => {
    const { onConfirm, user } = await renderCollectedDialog({ collected: withSets() });
    expect(screen.getByText('作品ファイル')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '画像を本体にする' })).toBeChecked();
    await confirm(user);
    expect(onConfirm.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        importPlan: {
          main: 7,
          variants: [{ setId: 8, kind: 'audio', contentTypeId: 'voice' }]
        },
        thumbnailSource: 'files'
      })
    );
  });

  it('本体のラジオを変えると計画も変わる（チェックは反転しない）', async () => {
    const { onConfirm, user } = await renderCollectedDialog({ collected: withSets() });
    await user.click(screen.getByRole('radio', { name: '音声を本体にする' }));
    expect(screen.getByRole('checkbox', { name: '音声を取り込む' })).toBeChecked();
    await confirm(user);
    expect(onConfirm.mock.calls[0][1].importPlan.main).toBe(8);
  });

  it('差分の作品形式のセレクトを変えると計画に載る', async () => {
    const { onConfirm, user } = await renderCollectedDialog({ collected: withSets() });
    await user.click(screen.getByRole('combobox', { name: '音声の作品形式' }));
    await user.click(screen.getByRole('option', { name: 'オーディオ' }));
    await confirm(user);
    expect(onConfirm.mock.calls[0][1].importPlan.variants[0].contentTypeId).toBe('audio');
  });

  it('行を全部外すと計画なし。件数バッジも追従する', async () => {
    const { onConfirm, user } = await renderCollectedDialog({ collected: withSets() });
    await user.click(screen.getByRole('checkbox', { name: '画像を取り込む' }));
    await user.click(screen.getByRole('checkbox', { name: '音声を取り込む' }));
    await confirm(user);
    expect(onConfirm.mock.calls[0][1].importPlan).toBeUndefined();
  });

  it('「すべて外す」で束のチェックも外れる', async () => {
    const { onConfirm, user } = await renderCollectedDialog({ collected: withSets() });
    await user.click(screen.getByRole('button', { name: 'すべて外す' }));
    await confirm(user);
    expect(onConfirm.mock.calls[0][1].importPlan).toBeUndefined();
  });

  // 採録そのものは手元ファイルと混ぜない。既にファイルを落としていれば既定では取り込まない
  it('メインに手元ファイルがあれば既定は全部 OFF', async () => {
    const { onConfirm, user } = await renderCollectedDialog({
      collected: withSets(),
      hasMainFiles: true
    });
    await confirm(user);
    expect(onConfirm.mock.calls[0][1].importPlan).toBeUndefined();
  });

  it('受信中の束はチェックもラジオも無効で注記を出す', async () => {
    await renderCollectedDialog({
      collected: withSets([set(7, 'images'), set(8, 'audio', 'receiving')])
    });
    expect(screen.getByRole('checkbox', { name: '音声を取り込む' })).toBeDisabled();
    expect(screen.getByText('受信中は取り込めません。揃うと選べます')).toBeInTheDocument();
  });

  it('作品形式の行で選んだ値（patch）に合う束が本体になる', async () => {
    const { onConfirm, user } = await renderCollectedDialog({
      collected: withSets(),
      metadata: { ...COLLECTED_METADATA, workFormat: { name: '音声', contentTypeId: 'voice' } }
    });
    await confirm(user);
    expect(onConfirm.mock.calls[0][1].importPlan.main).toBe(8);
  });

  it('拡張のサムネイルがあれば既定はそちら。1 枚目を選ぶと確定にも載る', async () => {
    const { onConfirm, user } = await renderCollectedDialog({
      collected: withSets(),
      metadata: { ...COLLECTED_METADATA, thumbnailUrl: '/api/inbox/collected/12/thumbnail' }
    });
    await user.click(screen.getByRole('radio', { name: /作品ファイル 1枚目/ }));
    await confirm(user);
    expect(onConfirm.mock.calls[0][1]).toEqual(
      expect.objectContaining({ thumbnailSource: 'files' })
    );
  });

  it('記事本文の「N 件を参照」は束の枚数の範囲内の参照だけを数える', async () => {
    const body = '![](ta:images/1)\n![](ta:images/3)\n![](ta:images/9)\n![](ta:video/1)';
    await renderCollectedDialog({
      collected: withSets([set(7, 'images')]),
      metadata: { ...COLLECTED_METADATA, articleBody: body }
    });
    // 画像の束は 3 枚（set の fileCount）。9 番は範囲外、動画の束は無い
    // 記事本文のカードと、本体の選択肢の「記事本文」の行の 2 か所に出る
    expect(screen.getAllByText(/画像 2 件を参照/)).toHaveLength(2);
    expect(screen.queryByText(/動画/)).not.toBeInTheDocument();
  });

  // 編集ページは束を扱わない（fileSets を持たない）。範囲が分からないので絞らずに数える。
  // 追加ページで束が無い採録は fileSets = [] で、指す先が無いので 0 件のまま
  it('fileSets を持たない（編集ページ）なら記事本文の参照を範囲で絞らず全部数える', async () => {
    const body = '![](ta:images/1)\n![](ta:images/9)\n![](ta:audio/2)';
    await renderCollectedDialog({ metadata: { ...COLLECTED_METADATA, articleBody: body } });
    expect(screen.getByText(/画像 2 件・音声 1 件を参照/)).toBeInTheDocument();
  });

  it('束が 0 件（追加ページ）なら記事本文の参照は数えない', async () => {
    const body = '![](ta:images/1)';
    await renderCollectedDialog({
      collected: withSets([]),
      metadata: { ...COLLECTED_METADATA, articleBody: body }
    });
    expect(screen.queryByText(/を参照/)).not.toBeInTheDocument();
  });

  it('作品ファイルの無い採録では行も候補カードも出さない（従来どおり）', async () => {
    const { onConfirm, user } = await renderCollectedDialog();
    expect(screen.queryByText('作品ファイル')).not.toBeInTheDocument();
    await confirm(user);
    expect(onConfirm.mock.calls[0][1]).not.toHaveProperty('importPlan');
  });
});

describe('MetadataImportDialog - 本文レイアウト（左右2列 / デザイン案B）', () => {
  it('要確認は左列、そのまま入るは右列に出る', async () => {
    await renderDialog();

    expect(
      within(screen.getByTestId('import-dialog-left')).getByText('要確認')
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('import-dialog-right')).getByText('そのまま入る')
    ).toBeInTheDocument();
  });

  it('解析できないファイル（metadata null）では右列に「そのまま入る項目はありません」を出す', async () => {
    await renderDialog({
      metadata: null,
      contentTypeChoices: [
        { id: 'manga', name: '漫画' },
        { id: 'cg', name: 'CG' }
      ]
    });

    expect(
      within(screen.getByTestId('import-dialog-right')).getByText('そのまま入る項目はありません')
    ).toBeInTheDocument();
  });

  // 81889ba2 で max-h → h に固定した回帰ガード。max-h だと要確認が少ない時に本文が
  // 縮み、作者欄の候補リスト（absolute）がスクロール領域に隠れて見切れる
  it('外枠は高さを固定する（max-h ではない）', async () => {
    await renderDialog();

    const outer = screen.getByTestId('unified-modal-content').firstElementChild;
    expect(outer?.className).toContain('h-[85vh]');
    expect(outer?.className).not.toContain('max-h-');
  });
});
