import type { MasterCsvRowError } from '../dto';
import { tagParentIds } from './columns';
import type { TagDraft } from './parseTagRow';
import type { TagSnapshot } from './snapshot';

/**
 * 跨ぎの不変条件を **「適用後の状態全体」** に対して検証する。
 *
 * DB の現状だけを見ても足りない。「別名を消してから同名の title を名乗る」という正当な編集は
 * 現状を見ると衝突して見えるし、逆に「CSV に出てこない行の別名」と「CSV で足した title」の
 * 衝突は現状にも CSV にも単独では現れない。**母集団は必ず DB 全行 + CSV の変更**。
 *
 * 既存の壊れを人質にしない: `detectTagViolations` を適用前と適用後の 2 回通し、
 * **エラー = 適用後にしか無い違反 / 警告 = 適用前からある違反** に振り分ける。
 * 突き合わせの単位は「グループ」ではなく **参加者の組（atom）** にする。
 * グループ単位で比べると、3 件あった同名タグの 1 件を直したときに
 * 「残り 2 件」が新しい違反に見えて、**直そうとした人を止めてしまう**。
 */

/** 区切りは NUL。タイトルや別名に絶対現れない文字を使う（`inbox/purchases.ts` と同じ流儀） */
const SEP = '\u0000';

export interface FinalTag {
  /** 既存行は id、CSV の新規行は負数（適用前の状態には現れない） */
  key: number;
  /** CSV 由来なら物理行番号 */
  line: number | null;
  title: string;
  primaryParentId: number | null;
  parentIds: number[];
  aliases: string[];
}

export interface TagViolation {
  /** 適用前後を突き合わせる安定キー。参加者を昇順で全列挙する */
  key: string;
  message: string;
  /** 関係する参加者（行番号の解決に使う） */
  participants: number[];
}

export function buildFinalTagState(snapshot: TagSnapshot, drafts: readonly TagDraft[]): FinalTag[] {
  const byKey = new Map<number, FinalTag>(
    snapshot.rows.map((row) => [
      row.id,
      {
        key: row.id,
        line: null,
        title: row.title,
        primaryParentId: row.primaryParentId,
        // 適用後の draft も和を持つので、適用前も同じ和で揃える
        parentIds: tagParentIds(row),
        aliases: [...row.aliases]
      }
    ])
  );
  let newIndex = 0;
  for (const draft of drafts) {
    const entry: FinalTag = {
      key: draft.id ?? --newIndex,
      line: draft.line,
      title: draft.title,
      primaryParentId: draft.primaryParentId,
      parentIds: draft.parentIds,
      aliases: draft.aliases
    };
    byKey.set(entry.key, entry);
  }
  return [...byKey.values()];
}

/** 参加者を昇順で並べたキー。既存の壊れが新しい壊れを隠さないよう、全員を並べる */
function atomKey(kind: string, detail: string, participants: readonly number[]): string {
  return `${kind}${SEP}${detail}${SEP}${[...participants].sort((a, b) => a - b).join(',')}`;
}

/**
 * 同じ (title, primaryParentId) の重複。
 *
 * SQLite の UNIQUE は NULL 同士を区別しないので、**トップレベル（親なし）の重複は
 * DB が受け付けてしまう**（`tags/crud.ts` が POST でアプリ側から塞いでいるのと同じ穴）。
 * 参加者は組で数える（グループで数えると 1 件直したときに残りが新しい違反に見える）。
 * 非 NULL 親の組は DB の UNIQUE が効くので、群が大きくなるのはトップレベルだけ。
 */
function detectDuplicateKeys(state: readonly FinalTag[]): TagViolation[] {
  const groups = new Map<string, FinalTag[]>();
  for (const tag of state) {
    const key = `${tag.title}${SEP}${tag.primaryParentId ?? 'null'}`;
    const group = groups.get(key);
    if (group) group.push(tag);
    else groups.set(key, [tag]);
  }
  const violations: TagViolation[] = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => a.key - b.key);
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const pair = [sorted[i] as FinalTag, sorted[j] as FinalTag];
        const where = pair[0].primaryParentId === null ? 'トップレベル' : '同じ親の下';
        violations.push({
          key: atomKey('duplicate', pair[0].title, [pair[0].key, pair[1].key]),
          message: `${where}に同じ名前のタグが複数あります: ${pair[0].title}`,
          participants: [pair[0].key, pair[1].key]
        });
      }
    }
  }
  return violations;
}

/**
 * 同じ文字列が `Tag.title` と `TagAlias.name` の両方に立つのを防ぐ（どちらが正か決まらなくなる）。
 * **両方向を見る** — 別名を足す編集と、別名と同じ名前を名乗る編集の両方で起きる。
 */
function detectTitleAliasClashes(state: readonly FinalTag[]): TagViolation[] {
  const titleOwners = new Map<string, FinalTag[]>();
  for (const tag of state) {
    const owners = titleOwners.get(tag.title);
    if (owners) owners.push(tag);
    else titleOwners.set(tag.title, [tag]);
  }
  const violations: TagViolation[] = [];
  for (const tag of state) {
    for (const alias of tag.aliases) {
      for (const owner of titleOwners.get(alias) ?? []) {
        if (owner.key === tag.key) continue;
        violations.push({
          key: atomKey('alias', alias, [tag.key, owner.key]),
          message: `「${alias}」がタグ名と別名の両方で使われています`,
          participants: [tag.key, owner.key]
        });
      }
    }
  }
  return violations;
}

/**
 * 親の閉路。**辺を単位に数える** — 集合で数えると、3 つの閉路の 1 辺を切ったときに
 * 残る 2 つの閉路が新しい違反に見えて、直そうとした人を止めてしまう。
 */
function detectCycles(
  state: readonly FinalTag[],
  edgesOf: (tag: FinalTag) => number[],
  kind: string,
  label: string
): TagViolation[] {
  const byKey = new Map(state.map((t) => [t.key, t]));
  const violations: TagViolation[] = [];
  const seen = new Set<string>();

  const onPath = new Set<number>();
  const done = new Set<number>();
  const walk = (key: number, path: number[]): void => {
    if (done.has(key)) return;
    onPath.add(key);
    path.push(key);
    for (const parent of edgesOf(byKey.get(key) as FinalTag)) {
      if (!byKey.has(parent)) continue;
      if (onPath.has(parent)) {
        // 閉路を構成する辺（子 → 親）を1本ずつ atom にする
        const start = path.indexOf(parent);
        const members = path.slice(start);
        for (let i = 0; i < members.length; i++) {
          const child = members[i] as number;
          const next = (members[(i + 1) % members.length] ?? parent) as number;
          const atom = atomKey(kind, '', [child, next]);
          if (seen.has(atom)) continue;
          seen.add(atom);
          const title = byKey.get(child)?.title ?? String(child);
          violations.push({
            key: atom,
            message: `${label}が循環しています（${title} を含む）`,
            participants: [child, next]
          });
        }
        continue;
      }
      walk(parent, path);
    }
    path.pop();
    onPath.delete(key);
    done.add(key);
  };

  for (const tag of state) walk(tag.key, []);
  return violations;
}

/** 自分自身を親にしている行。既存データにも有り得るので状態側でも見る */
function detectSelfParents(state: readonly FinalTag[]): TagViolation[] {
  return state
    .filter((tag) => tag.primaryParentId === tag.key || tag.parentIds.includes(tag.key))
    .map((tag) => ({
      key: atomKey('self', '', [tag.key]),
      message: `「${tag.title}」が自分自身を親にしています`,
      participants: [tag.key]
    }));
}

export function detectTagViolations(state: readonly FinalTag[]): TagViolation[] {
  return [
    ...detectDuplicateKeys(state),
    ...detectTitleAliasClashes(state),
    ...detectSelfParents(state),
    ...detectCycles(
      state,
      (t) => (t.primaryParentId === null ? [] : [t.primaryParentId]),
      'cycle-primary',
      '主たる親'
    ),
    ...detectCycles(state, (t) => t.parentIds, 'cycle-parents', '親タグ')
  ];
}

/** 違反を人に返すときの行番号。CSV に出てくる参加者があればその最小行、無ければ null */
function lineFor(violation: TagViolation, lines: ReadonlyMap<number, number>): number | null {
  const found = violation.participants
    .map((key) => lines.get(key))
    .filter((line): line is number => line !== undefined);
  return found.length === 0 ? null : Math.min(...found);
}

export function validateTagBatch(
  snapshot: TagSnapshot,
  drafts: readonly TagDraft[]
): { errors: MasterCsvRowError[]; warnings: MasterCsvRowError[] } {
  const after = buildFinalTagState(snapshot, drafts);
  const before = buildFinalTagState(snapshot, []);
  const known = new Set(detectTagViolations(before).map((v) => v.key));
  const lines = new Map(after.filter((t) => t.line !== null).map((t) => [t.key, t.line as number]));

  const errors: MasterCsvRowError[] = [];
  const warnings: MasterCsvRowError[] = [];
  const emitted = new Set<string>();
  for (const violation of detectTagViolations(after)) {
    if (emitted.has(violation.key)) continue;
    emitted.add(violation.key);
    const entry = { line: lineFor(violation, lines), column: null, message: violation.message };
    if (known.has(violation.key)) {
      // 適用前からある壊れ。CSV がそれ以上悪くしていない以上、取り込みを止めない
      warnings.push({ ...entry, message: `${entry.message}（取り込みの前からある状態です）` });
    } else {
      errors.push(entry);
    }
  }
  return { errors, warnings };
}
