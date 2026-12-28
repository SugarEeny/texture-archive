import fs from 'fs';
import path from 'path';

/**
 * テスト専用 DB（prisma/testN.db）の番号の割り当てを、ソースから機械的に求める。
 * 手書きの台帳はずれるので持たない。重複はテスト（testDbNumbering.test.ts）が止め、
 * 次の番号は `npm run test:db:next` が出す。
 */

/** わざと共有している番号と理由。重複の検査から外す */
export const SHARED_TEST_DBS = new Map<number, string>([
  [
    173,
    'tusdHooks.test.ts は DB を問い合わせず、型を満たすためだけに tusdHooks.inbox.test.ts と共有'
  ]
]);

const SCAN_DIRS = ['server', 'prisma', 'src', 'scripts'];
const SKIP_DIRS = new Set(['node_modules', 'generated', 'seedFiles-cache']);

// 文字列の中（直前が引用符か /、直後が引用符）だけを拾う。コメントの「test2.db から逃がした」は拾わない
const DB_REF = /["'`/]test(\d+)\.db["'`]/g;

export function extractTestDbNumbers(source: string): number[] {
  const nums = new Set<number>();
  for (const m of source.matchAll(DB_REF)) nums.add(Number(m[1]));
  return [...nums].sort((a, b) => a - b);
}

function walk(dir: string, out: string[]): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    // 自分自身とそのテストは例の文字列を含むので数えない
    else if (/\.tsx?$/.test(entry.name) && !entry.name.startsWith('testDbNumbering.'))
      out.push(full);
  }
}

/** ファイル（root からの相対パス）→ 使っている番号 */
export function scanTestDbUsages(root: string): Map<string, number[]> {
  const files: string[] = [];
  for (const d of SCAN_DIRS) walk(path.join(root, d), files);
  const usages = new Map<string, number[]>();
  for (const file of files) {
    const nums = extractTestDbNumbers(fs.readFileSync(file, 'utf8'));
    if (nums.length > 0) usages.set(path.relative(root, file), nums);
  }
  return usages;
}

export function findDuplicateTestDbs(
  usages: Map<string, number[]>,
  shared: { has: (n: number) => boolean }
): { num: number; files: string[] }[] {
  const byNum = new Map<number, string[]>();
  for (const [file, nums] of usages) {
    for (const n of nums) byNum.set(n, [...(byNum.get(n) ?? []), file]);
  }
  return [...byNum]
    .filter(([num, files]) => files.length > 1 && !shared.has(num))
    .map(([num, files]) => ({ num, files: files.sort() }))
    .sort((a, b) => a.num - b.num);
}

export function nextTestDbNumber(usages: Map<string, number[]>): number {
  let max = 1;
  for (const nums of usages.values()) for (const n of nums) if (n > max) max = n;
  return max + 1;
}
