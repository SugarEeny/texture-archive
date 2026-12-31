import type { ServerEventName } from './serverEventTypes.js';

/**
 * `(method, path) → 配る合図の名前` の宣言的ルール表。
 * `apiScopeRules.ts` と同じく正規表現配列を上から順に試す純粋関数。
 * 該当が無ければ `null`（合図を出さない）。**除外を先に**置く。
 *
 * path は Express の `req.path`（`/api` プレフィックスとクエリを含まない）。
 */

interface EventRule {
  methods: readonly string[];
  re: RegExp;
  /** null = 該当したら合図なし（除外の宣言） */
  event: ServerEventName | null;
}

const WRITE = ['POST', 'PUT', 'PATCH', 'DELETE'] as const;
const N = '\\d+';

const RULES: readonly EventRule[] = [
  // ── /inbox の除外（何も書かない / 件数を変えない） ─────────────────
  // tus のチャンク転送。完了は tusd フックが 1 回だけ合図する
  { methods: WRITE, re: /^\/inbox\/uploads(\/|$)/, event: null },
  // 反映計画の計算だけ
  { methods: ['POST'], re: /^\/inbox\/apply\/plan\/?$/, event: null },
  // 一括削除の見積もりだけ
  { methods: ['POST'], re: /^\/inbox\/collected\/batch-delete\/preview\/?$/, event: null },
  // 別のサイトで持っている作品の照会。POST だが何も書かない
  { methods: ['POST'], re: /^\/inbox\/owned-elsewhere\/?$/, event: null },
  // 未登録のタグを付ける作品の数を数えるだけ
  { methods: ['POST'], re: /^\/inbox\/tags\/usage\/?$/, event: null },

  // ── /inbox 配下の書き込みは全部 ───────────────────────────────────
  { methods: WRITE, re: /^\/inbox(\/|$)/, event: 'inbox' },

  // ── /inbox 外で、取り込みの件数が変わる経路 ────────────────────────
  { methods: ['POST'], re: /^\/contents\/?$/, event: 'inbox' },
  { methods: ['PUT'], re: new RegExp(`^/contents/${N}/?$`), event: 'inbox' },
  { methods: ['PUT'], re: new RegExp(`^/contents/${N}/article/?$`), event: 'inbox' },
  { methods: ['POST'], re: new RegExp(`^/contents/${N}/variants/?$`), event: 'inbox' },
  { methods: ['POST'], re: new RegExp(`^/contents/${N}/promote/?$`), event: 'inbox' },
  { methods: ['POST'], re: new RegExp(`^/contents/${N}/kind/?$`), event: 'inbox' },
  { methods: ['DELETE'], re: new RegExp(`^/contents/${N}/permanent/?$`), event: 'inbox' },
  { methods: ['POST'], re: /^\/contents\/batch-permanent\/?$/, event: 'inbox' },
  { methods: ['POST'], re: /^\/duplicates\/merge\/?$/, event: 'inbox' },
  { methods: ['DELETE'], re: new RegExp(`^/subscription-contracts/${N}/?$`), event: 'inbox' },
  { methods: ['DELETE'], re: new RegExp(`^/subscription-plans/${N}/?$`), event: 'inbox' },
  { methods: ['DELETE'], re: new RegExp(`^/platforms/${N}/?$`), event: 'inbox' },
  // 編集は取り込み一覧の「仮登録」の印（採録の platformProvisional）を変えうる。印は一覧の DTO から
  // 出るので、別タブの /inbox は帯で知らせて取り直させる
  { methods: ['PUT'], re: new RegExp(`^/platforms/${N}/?$`), event: 'inbox' },
  // 削除は対応表（CollectedPayeeCreator）を Cascade で道連れにし、統合は対応・反映先を付け替える。
  // どちらもクリエイターの取り込みの未処理の人数が変わる（作成・改名は覚えた対応を変えないので対象外）
  { methods: ['DELETE'], re: new RegExp(`^/creators/${N}/?$`), event: 'inbox' },
  { methods: ['POST'], re: /^\/creators\/merge\/?$/, event: 'inbox' },
  // パブリッシャーも同じ（削除は CollectedSitePublisher を Cascade で道連れにし、統合は対応を付け替える。
  // 作成・改名は覚えた対応を変えないので対象外）
  { methods: ['DELETE'], re: new RegExp(`^/publishers/${N}/?$`), event: 'inbox' },
  { methods: ['POST'], re: /^\/publishers\/merge\/?$/, event: 'inbox' },
  // プラットフォームの統合は受け皿（採録・決済・プラン・プロフィール）を付け替え・重複分を捨てる
  { methods: ['POST'], re: /^\/platforms\/merge\/?$/, event: 'inbox' },

  // ── ブックマークリスト（全員宛て） ────────────────────────────────
  // 他人に見える変化: 共有の開始・終了・名前・存在と、項目の追加・削除・並べ替え。
  // 自分のサイドバーの順（/bookmark-lists/order）と抜粋の同期（/bookmark-lists/excerpts。
  // 持ち主が小説を開くたびに来る）は出さない
  { methods: ['POST'], re: /^\/bookmark-lists\/?$/, event: 'bookmarkLists' },
  {
    methods: ['PATCH', 'DELETE'],
    re: new RegExp(`^/bookmark-lists/${N}/?$`),
    event: 'bookmarkLists'
  },
  {
    methods: ['PUT', 'DELETE'],
    re: new RegExp(`^/bookmark-lists/${N}/items/${N}/?$`),
    event: 'bookmarkLists'
  },
  { methods: ['PUT'], re: new RegExp(`^/bookmark-lists/${N}/reorder/?$`), event: 'bookmarkLists' }
];

export function serverEventFor(method: string, path: string): ServerEventName | null {
  const m = method.toUpperCase();
  for (const rule of RULES) {
    if (rule.methods.includes(m) && rule.re.test(path)) return rule.event;
  }
  return null;
}
