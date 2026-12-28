/**
 * 責務: エンティティ選択モーダルの状態（検索 / 並べ替え / 選択 / 画面遷移 / サムネの遅延取得）
 * 利用元: エンティティ選択モーダル（src/components/entity-picker/）
 * 依存: useEntitySuggestions（候補と件数の正）/ entityPickerOverviewCache（サムネの供給源）/
 *       entityPickerViewStore（表示形式）
 *
 * 並び順と「誰が居るか」の正は **常にランキング側**（useEntitySuggestions + rankEntitySuggestions）。
 * overview は作品0件の人を落とす契約なので、overview を起点に一覧を組むと登録直後の人が
 * 候補から消える。ここでは overview を id → サムネ の辞書としてだけ使い、居ない人は空配列にする。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEntitySuggestions } from '../contexts/useEntitySuggestions';
import { useEntityPickerViewMode } from './useEntityPickerViewMode';
import { setEntityPickerViewMode, type EntityPickerViewMode } from '../utils/entityPickerViewStore';
import {
  isUsageBoundary,
  rankEntitySuggestions,
  type RankedSuggestion
} from '../utils/entitySuggestions';
import {
  fetchPickerOverview,
  type EntityOverviewItem,
  type EntityPickerKind
} from '../utils/entityPickerOverviewCache';
import { logger } from '../utils/logger';
import type { PeopleCardPerson, PeopleCardThumbnail } from '../components/people/PeopleCard';
import type { EntitySuggestionItem } from '../services/api';

export interface UseEntityPickerOptions {
  kind: EntityPickerKind;
  /** モーダルが開いているか。開いた瞬間に初めて overview を取りに行く */
  open: boolean;
  /** 選択中の作品形式。'' なら総件数で並ぶ */
  contentTypeId: string;
  /** 候補から外す id（既に選択済みの人物など）。呼び出し側で参照を安定させること */
  excludeIds?: ReadonlySet<number>;
}

export interface UseEntityPickerReturn {
  screen: 'list' | 'create';
  query: string;
  setQuery: (q: string) => void;
  viewMode: EntityPickerViewMode;
  setViewMode: (m: EntityPickerViewMode) => void;
  /** 並べ替え済みの候補（コンパクト行はこれをそのまま描く） */
  items: RankedSuggestion[];
  /** カード表示用。items と同じ順序で、overview のサムネをマージ済み */
  cards: PeopleCardPerson[];
  /** 実績あり／なしの境界。カード表示の区切り挿入位置に使う。境界が無ければ null */
  boundaryAfterId: number | null;
  selectedIds: ReadonlySet<number>;
  /** 選択された人物（フッターのチップ用。選んだ順） */
  selected: EntitySuggestionItem[];
  toggle: (id: number) => void;
  clearSelection: () => void;
  openCreate: () => void;
  backToList: () => void;
  /** 新規作成が済んだとき。選択済みへ入れて一覧へ戻し、ランキングを取り直す */
  acceptCreated: (person: { id: number; name: string; distinguishingText: string | null }) => void;
}

// 「サムネ未取得」「サムネ0枚」で新しい配列を作らないための共有定数（cards の再生成を抑える）
const EMPTY_THUMBNAILS: PeopleCardThumbnail[] = [];
// 閉じている間に返す共有の空配列（毎レンダー新しい配列を作って再レンダーを誘発しない）
const EMPTY_ITEMS: RankedSuggestion[] = [];
const EMPTY_SELECTED: EntitySuggestionItem[] = [];
const EMPTY_THUMBNAILS_BY_ID: ReadonlyMap<number, PeopleCardThumbnail[]> = new Map();

export function useEntityPicker(options: UseEntityPickerOptions): UseEntityPickerReturn {
  const { kind, open, contentTypeId, excludeIds } = options;
  const { creators, publishers, series, refresh } = useEntitySuggestions();

  const [screen, setScreen] = useState<'list' | 'create'>('list');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<EntitySuggestionItem[]>(EMPTY_SELECTED);
  const [thumbnailsById, setThumbnailsById] = useState(EMPTY_THUMBNAILS_BY_ID);

  const viewMode = useEntityPickerViewMode();
  // 「誰が / どのシリーズが居るか」の正は常にランキング側（overview は0件を落とすため）
  const people = kind === 'creator' ? creators : kind === 'publisher' ? publishers : series;

  useOverviewThumbnails(kind, open, setThumbnailsById);

  // 閉じている間は組み立てない。EntityPickerModal は5箇所で**常時マウント**されており、
  // 作品形式を切り替えるだけで全インスタンスのランキングが走ってしまう。
  // 開いた瞬間に依存が変わって計算されるので、初回表示が遅れることはない
  const items = useMemo(
    () =>
      open ? rankEntitySuggestions(people, { query, contentTypeId, excludeIds }) : EMPTY_ITEMS,
    [open, people, query, contentTypeId, excludeIds]
  );

  const cards = useMemo<PeopleCardPerson[]>(
    () =>
      items.map((item) => ({
        id: item.person.id,
        name: item.person.name,
        distinguishingText: item.person.distinguishingText,
        iconPath: item.person.iconPath,
        // シリーズは iconPath を持たない代わりに代表作品のサムネ URL が入る
        imageUrl: item.person.imageUrl,
        // 件数バッジと同じ母数にする（作品形式を選んでいればその形式の件数）
        contentCount: item.count,
        // overview に居ない = 作品0件。人は落とさず、サムネだけ空にする
        thumbnails: thumbnailsById.get(item.person.id) ?? EMPTY_THUMBNAILS
      })),
    [items, thumbnailsById]
  );

  const boundaryAfterId = useMemo(() => {
    // 件数降順なので境目は高々1箇所。見つけたらその直前の id を返す
    for (let i = 1; i < items.length; i += 1) {
      if (isUsageBoundary(items[i - 1], items[i])) return items[i - 1].person.id;
    }
    return null;
  }, [items]);

  const selectedIds = useMemo(() => new Set(selected.map((p) => p.id)), [selected]);
  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  // 新規作成した人は refresh が返るまでランキングに現れない。外して選び直せるよう控えておく
  const createdByIdRef = useRef(new Map<number, EntitySuggestionItem>());

  const toggle = useCallback(
    (id: number) => {
      setSelected((prev) => {
        if (prev.some((p) => p.id === id)) return prev.filter((p) => p.id !== id);
        const person = peopleById.get(id) ?? createdByIdRef.current.get(id);
        // Set ではなく配列に push することで「選んだ順」を保つ
        return person === undefined ? prev : [...prev, person];
      });
    },
    [peopleById]
  );

  const clearSelection = useCallback(() => setSelected(EMPTY_SELECTED), []);
  const openCreate = useCallback(() => setScreen('create'), []);
  const backToList = useCallback(() => setScreen('list'), []);

  const acceptCreated = useCallback<UseEntityPickerReturn['acceptCreated']>(
    (person) => {
      const item: EntitySuggestionItem = {
        ...person,
        iconPath: null,
        imageUrl: null,
        totalCount: 0,
        countsByContentType: {},
        // 作成直後なので別名は無い
        aliases: []
      };
      createdByIdRef.current.set(item.id, item);
      setSelected((prev) => (prev.some((p) => p.id === item.id) ? prev : [...prev, item]));
      setScreen('list');
      // 作った人を候補一覧にも出すためランキングを取り直す。
      // 失敗しても Provider 側で握り潰され、選択済みには既に入っているので待たない
      void refresh();
    },
    [refresh]
  );

  return useMemo(
    () => ({
      screen,
      query,
      setQuery,
      viewMode,
      setViewMode: setEntityPickerViewMode,
      items,
      cards,
      boundaryAfterId,
      selectedIds,
      selected,
      toggle,
      clearSelection,
      openCreate,
      backToList,
      acceptCreated
    }),
    [
      screen,
      query,
      viewMode,
      items,
      cards,
      boundaryAfterId,
      selectedIds,
      selected,
      toggle,
      clearSelection,
      openCreate,
      backToList,
      acceptCreated
    ]
  );
}

/**
 * サムネ入り overview を「モーダルを開いた瞬間に1回だけ」取る。
 * 閉じて開き直しても取り直さない: サムネは作品の追加でしか変わらない一方、
 * 全人物ぶんのサムネ配列は重く、開閉のたびに取り直す価値が無いため。
 * 鮮度が要る「誰が居るか / 何件か」は useEntitySuggestions 側が持ち、acceptCreated の refresh で更新される。
 *
 * 「1回だけ」の判定はモジュールレベルの entityPickerOverviewCache が持つ。
 * 作品追加ページは EntityPickerModal を同時に複数マウントするので、
 * フックのインスタンスローカルな ref では本体フォームとバリアントフォームで二重に取ってしまう。
 * 失敗時の再挑戦もキャッシュ側の破棄で担保される。
 */
function useOverviewThumbnails(
  kind: EntityPickerKind,
  open: boolean,
  setThumbnailsById: (next: ReadonlyMap<number, PeopleCardThumbnail[]>) => void
): void {
  // 同じ overview を再適用して無駄に再レンダーしないための目印（取得可否の判定には使わない）
  const appliedRef = useRef<EntityOverviewItem[] | null>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    void (async () => {
      try {
        const overview = await fetchPickerOverview(kind);
        if (cancelled || appliedRef.current === overview) return;
        appliedRef.current = overview;
        setThumbnailsById(new Map(overview.map((o) => [o.id, o.thumbnails])));
      } catch (err) {
        // サムネが無くても候補一覧は出せる。ここで throw するとモーダルごと使えなくなる
        logger.warn('useEntityPicker', 'サムネの取得に失敗しました（サムネ無しで続行）', {
          kind,
          err
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [kind, open, setThumbnailsById]);
}
