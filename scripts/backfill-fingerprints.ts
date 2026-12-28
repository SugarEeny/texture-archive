/**
 * 既存作品の指紋（知覚ハッシュ / 音響指紋）を追いかけ計算するバックフィル。
 *
 * 背景:
 *   指紋は finalize が作品登録時に計算するが、それ以前に登録された作品には無い。
 *   索引は指紋の行から組み立てるので、入れるまで既存作品は重複スキャンに一切出ない。
 *
 * **画面（/admin/duplicates の「指紋を計算する」）と同じ実装を使う。** 母集団の
 *   決め方（`loadBackfillCandidates` / `selectBackfillTargets`）も、処理順と並列度
 *   （`runFingerprintBackfill`）も共通なので、CLI と画面で結果がずれない。
 *   並列度は種別ごとに固定のため `--concurrency` は無い。
 *
 * 冪等: 対象の WHERE 句そのものが進捗の記録になる。1 作品ごとに版が立つので中断しても
 *   再実行で続きから走る。版を上げれば全作品が対象へ戻る（--force は版を無視して再計算）。
 *
 * 実行:
 *   UV_THREADPOOL_SIZE=10 npx tsx scripts/backfill-fingerprints.ts --dry-run
 *   UV_THREADPOOL_SIZE=10 npx tsx scripts/backfill-fingerprints.ts
 *   UV_THREADPOOL_SIZE=10 npx tsx scripts/backfill-fingerprints.ts --kind video
 *   npx tsx scripts/backfill-fingerprints.ts --limit 100 --url "file:/abs/path/to.db"
 *
 *   UV_THREADPOOL_SIZE は必ず付ける。sharp のデコードは libuv のスレッドプールを使うので、
 *   既定の 4 のままだと並列を上げても実測 ×3.6 で頭打ちになる。10 なら ×6.0 まで伸びる。
 */
import { getConfig } from '../server/config/appConfig';
import type { TaskContext } from '../server/helpers/backgroundTasks/taskTypes';
import type { FingerprintKind } from '../server/helpers/duplicates/blockIndex';
import {
  loadBackfillCandidates,
  selectBackfillTargets
} from '../server/helpers/duplicates/backfillTargets';
import { runFingerprintBackfill } from '../server/helpers/duplicates/runFingerprintBackfill';
import { persistFingerprints } from '../server/helpers/fingerprint/persistFingerprints';
import { createDb } from '../server/helpers/prismaClient';

const VALUE_FLAGS = ['--limit', '--kind', '--url'];
const BOOL_FLAGS = ['--force', '--dry-run'];

function die(message: string): never {
  console.error(`[backfill] ${message}
[backfill] 使い方: ${[...VALUE_FLAGS, ...BOOL_FLAGS].join(' / ')}`);
  process.exit(1);
}

// yargs は入れない。引数は数個なので自前で舐める。未知の引数は黙って無視せず落とす
// （`--dryrun` の打ち間違いが本実行になる事故を防ぐ）
const values = new Map<string, string>();
const flags = new Set<string>();
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const token = argv[i];
  if (VALUE_FLAGS.includes(token)) {
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) die(`${token} に値がありません`);
    values.set(token, value);
    i++;
  } else if (BOOL_FLAGS.includes(token)) {
    flags.add(token);
  } else {
    die(`不明な引数: ${token}`);
  }
}

function positiveInt(name: string, fallback: number): number {
  const raw = values.get(name);
  if (raw === undefined) return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) die(`${name} には 1 以上の整数を指定: ${raw}`);
  return parsed;
}

function isKind(value: string): value is FingerprintKind {
  return value === 'image' || value === 'video' || value === 'audio';
}

const limit = positiveInt('--limit', Number.MAX_SAFE_INTEGER);
const force = flags.has('--force');
const dryRun = flags.has('--dry-run');

let kind: FingerprintKind | undefined;
const kindRaw = values.get('--kind');
if (kindRaw !== undefined) {
  if (!isKind(kindRaw)) die(`--kind は image / video / audio のいずれか: ${kindRaw}`);
  kind = kindRaw;
}

// createDb() は既定で DATABASE_URL を見るが、未設定だと空文字になり別の DB を掴む。
// seed.ts / backfill-user-scoped-data.ts と同じくアプリ設定の databasePath を既定にする
const db = createDb(values.get('--url') ?? `file:${getConfig().databasePath}`);
const dataDir = getConfig().dataDir;

/** 種別ごとの内訳。キーは persistFingerprints の戻り値の kind（'none' を含む） */
const stats = new Map<string, { items: number; points: number }>();
function tally(key: string, points: number): void {
  const row = stats.get(key) ?? { items: 0, points: 0 };
  stats.set(key, { items: row.items + 1, points: row.points + points });
}

const shortTitle = (t: string): string => (t.length > 40 ? `${t.slice(0, 39)}…` : t);

async function main(): Promise<void> {
  const candidates = await loadBackfillCandidates(db, { force });
  const queue = selectBackfillTargets(candidates, { kinds: kind ? [kind] : undefined, limit });

  console.log(`[backfill] 対象 ${queue.length} 件（候補 ${candidates.length} 件）force=${force}`);

  if (dryRun) {
    for (const t of queue) tally(t.kind, 0);
    for (const [key, row] of stats) console.log(`[backfill]   ${key}: ${row.items} 件`);
    console.log('[backfill] dry-run のため何も更新していません。');
    return;
  }

  const startedAt = Date.now();
  const width = String(queue.length).length;
  let done = 0;
  const seq = (): string => String(++done).padStart(width);

  // 画面からの走査と同じ本体を使う。進捗の報告先だけが違う（画面はレジストリ、
  // ここは標準出力）。CLI からは中断できないので isCanceled は常に false
  const ctx: TaskContext = {
    setSteps: () => {},
    setDetail: () => {},
    advance: () => {},
    recordFailure: (title, reason) => {
      // 1 件の失敗で全体は止めない。壊れたファイル 1 本で数千件が止まる方が痛い
      console.error(`[${seq()}/${queue.length}] ${shortTitle(title)}  失敗: ${reason}`);
    },
    isCanceled: () => false
  };

  const summary = await runFingerprintBackfill(ctx, queue, async (target) => {
    const itemStartedAt = Date.now();
    const result = await persistFingerprints(db, target.id, dataDir);
    tally(result.kind, result.points);
    const sec = ((Date.now() - itemStartedAt) / 1000).toFixed(1);
    console.log(
      `[${seq()}/${queue.length}] ${shortTitle(target.title)}  ${result.points}点  ${sec}s`
    );
  });

  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(`[backfill] ${summary} / ${elapsed}s`);
  for (const [key, row] of stats) {
    console.log(`[backfill]   ${key}: ${row.items} 件 / 代表点 ${row.points} 点`);
  }
  // 索引はリクエストごとに組み直すので、反映にサーバの再起動は要らない
  console.log('[backfill] 重複スキャンを開き直せば結果に反映されます。');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
