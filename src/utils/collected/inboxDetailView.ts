// /inbox の SP 幅対応（デザイン案 A: マスター→ディテール）の状態計算。
//
// SP では一覧と詳細のどちらか一方だけを出す。詳細を開いているかどうかと、開いている行が
// どれかを `?id=<id>` に持たせる（詳細を閉じている PC では ?id を張らない = 常に剥がす）。
// キーは数値（/inbox の採録 id）でも文字列（/inbox/creators の支払先）でもよい。比較は === だけ。
// ここは URL / React state を一切知らない純関数だけを置き、配線は useInboxDetailView に任せる。

/** `?id=` の値を正の整数として読む。無い / 形が違えば null */
export function parseOpenId(raw: string | null): number | null {
  return raw !== null && /^[1-9]\d*$/.test(raw) ? Number(raw) : null;
}

export interface ResolveInboxDetailViewInput<K = number> {
  /** 一覧の現在の行（絞り込み後）。id（行のキー）だけ見る */
  items: readonly { id: K }[];
  /** これまでの選択（詳細を閉じている間の選択は React state 側の値をそのまま渡す） */
  selectedId: K | null;
  /** `?id=`（または呼び出し側が決めたパラメータ）を読んだ値 */
  openId: K | null;
  /** SP 幅かどうか */
  narrow: boolean;
  /** 一覧の初回読み込みが完了しているか（読み込み中は「無い」と決め切らない） */
  listReady: boolean;
}

export interface ResolveInboxDetailViewResult<K = number> {
  selectedId: K | null;
  detailOpen: boolean;
  /** `?id=` を剥がすべきか（effect 側で replace する目印。openId が無ければ常に false） */
  staleOpenId: boolean;
}

/**
 * 詳細を開いていない（できない）ときの選択規則:
 * items が空 → 据え置き / selectedId が items にある → 据え置き /
 * それ以外は PC が先頭 items[0].id、SP は null（SP は自動選択しない）
 */
function nextClosedSelectedId<K>(
  items: readonly { id: K }[],
  selectedId: K | null,
  narrow: boolean
): K | null {
  if (items.length === 0) return selectedId;
  if (selectedId !== null && items.some((it) => it.id === selectedId)) return selectedId;
  return narrow ? null : (items[0]?.id ?? null);
}

export function resolveInboxDetailView<K = number>(
  input: ResolveInboxDetailViewInput<K>
): ResolveInboxDetailViewResult<K> {
  const { items, selectedId, openId, narrow, listReady } = input;
  const openIdPresent = openId !== null && items.some((it) => it.id === openId);

  if (narrow) {
    if (openIdPresent) {
      // openId !== null は openIdPresent が true の時点で保証される
      return { selectedId: openId as K, detailOpen: true, staleOpenId: false };
    }
    if (openId !== null) {
      // openId はあるが items に無い（削除された／絞り込みで外れた等）
      return {
        selectedId: nextClosedSelectedId(items, selectedId, true),
        detailOpen: false,
        staleOpenId: listReady
      };
    }
    return {
      selectedId: nextClosedSelectedId(items, selectedId, true),
      detailOpen: false,
      staleOpenId: false
    };
  }

  // PC: 詳細は常に右ペイン表示（detailOpen は SP 専用の意味なので常に false）。
  // ?id は選択の初期値としてのみ使い、読んだら常に剥がす。ただし一覧の読み込み前は剥がさない
  // （剥がすと読み込み後に ?id の行を選べず先頭が選ばれる。直リンク・リロード）
  if (openId !== null && !openIdPresent && !listReady) {
    return { selectedId, detailOpen: false, staleOpenId: false };
  }
  if (openId !== null) {
    const nextSelectedId = openIdPresent ? openId : nextClosedSelectedId(items, selectedId, false);
    return { selectedId: nextSelectedId, detailOpen: false, staleOpenId: true };
  }
  return {
    selectedId: nextClosedSelectedId(items, selectedId, false),
    detailOpen: false,
    staleOpenId: false
  };
}
