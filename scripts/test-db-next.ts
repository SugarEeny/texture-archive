/**
 * 次に採るテスト専用 DB の番号を表示する（使われている最大の番号 + 1）。
 * 使い方: npm run test:db:next
 */
import path from 'path';
import { nextTestDbNumber, scanTestDbUsages } from '../server/test/testDbNumbering';

const root = path.resolve(import.meta.dirname, '..');
const next = nextTestDbNumber(scanTestDbUsages(root));
process.stdout.write(
  `test${next}.db\n` +
    `作成: DATABASE_URL="file:$PWD/prisma/test${next}.db" npx prisma db push --schema=prisma/schema.prisma\n`
);
