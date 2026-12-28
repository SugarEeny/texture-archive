/**
 * 管理者パスワードをリセットする CLI。
 * 開発: npm run auth:reset -- --username admin --password newpass1
 * 本番（Docker）: node dist/server/server/scripts/authReset.js --username admin --password newpass1
 */
import { parseArgs } from 'node:util';
import path from 'node:path';
import { createDb } from '../helpers/prismaClient';
import { resetUserPassword } from '../helpers/auth/resetPassword';

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      username: { type: 'string', default: 'admin' },
      password: { type: 'string' }
    },
    strict: true
  });
  if (!values.password) {
    process.stderr.write('Error: --password は必須です\n');
    return 1;
  }
  const url = process.env.DATABASE_URL ?? `file:${path.resolve(process.cwd(), 'prisma/dev.db')}`;
  const db = createDb(url);
  try {
    const { username } = await resetUserPassword(db, {
      username: values.username ?? 'admin',
      password: values.password
    });
    process.stdout.write(
      `パスワードをリセットしました (username: ${username})\n既存の全セッションを無効化しました。\n`
    );
    return 0;
  } finally {
    await db.$disconnect();
  }
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    process.stderr.write(`Error: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  }
);
