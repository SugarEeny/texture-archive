-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_collected_metadata" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "platform_id" INTEGER NOT NULL,
    "external_id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "title" TEXT,
    "thumbnail_path" TEXT,
    "module_version" INTEGER NOT NULL,
    "missing" TEXT NOT NULL DEFAULT '[]',
    "collected_at" DATETIME NOT NULL,
    "received_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "purchased_at" DATETIME,
    "purchased_time_known" BOOLEAN NOT NULL DEFAULT true,
    "price" DECIMAL,
    "currency" TEXT,
    "price_record_id" TEXT,
    CONSTRAINT "collected_metadata_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "collected_metadata_price_record_id_fkey" FOREIGN KEY ("price_record_id") REFERENCES "price_records" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_collected_metadata" ("collected_at", "currency", "external_id", "id", "missing", "module_version", "payload", "platform_id", "price", "price_record_id", "purchased_at", "received_at", "thumbnail_path", "title", "url") SELECT "collected_at", "currency", "external_id", "id", "missing", "module_version", "payload", "platform_id", "price", "price_record_id", "purchased_at", "received_at", "thumbnail_path", "title", "url" FROM "collected_metadata";
DROP TABLE "collected_metadata";
ALTER TABLE "new_collected_metadata" RENAME TO "collected_metadata";
CREATE UNIQUE INDEX "collected_metadata_price_record_id_key" ON "collected_metadata"("price_record_id");
CREATE UNIQUE INDEX "collected_metadata_platform_id_external_id_key" ON "collected_metadata"("platform_id", "external_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;


-- 既存の採録の購入日の「時刻が分かっているか」を一度だけ埋める（列の既定は true）。
-- 購入履歴に時刻を出さないサイトでは、拡張が形を満たすために +09:00 の 0 時を入れて送っていた。
-- 1 件ずつ「0 時ちょうど」で判定すると本当に 0 時に買った購入まで巻き込むので、**プラットフォーム単位**で、
-- 購入がすべて +09:00 の 0 時ちょうど（= UTC 15:00）のものだけを「時刻を出さないサイト」とみなす。
-- 暦の日付に寄せるため、+09:00 での日付の UTC 0 時へ置き直す（価格記録の時刻不明と同じ置き方）。
-- +09:00 は拡張が付けていたオフセット（docs/inbox-extension.md §23）。
-- 先にそこから取り込んだ価格記録を直す（採録を先に書き換えると下の判定が崩れる）。人が時刻を直した記録は触らない
UPDATE "price_records"
SET "acquired_time_known" = false,
    "acquired_at" = date("acquired_at", '+9 hours') || 'T00:00:00.000+00:00'
WHERE substr("acquired_at", 12, 12) = '15:00:00.000'
  AND "id" IN (
    SELECT "price_record_id" FROM "collected_metadata"
    WHERE "price_record_id" IS NOT NULL
      AND "platform_id" IN (
        SELECT "platform_id" FROM "collected_metadata" WHERE "purchased_at" IS NOT NULL
        GROUP BY "platform_id" HAVING SUM(substr("purchased_at", 12, 12) <> '15:00:00.000') = 0
      )
  );
UPDATE "collected_metadata"
SET "purchased_time_known" = false,
    "purchased_at" = date("purchased_at", '+9 hours') || 'T00:00:00.000+00:00'
WHERE "purchased_at" IS NOT NULL
  AND "platform_id" IN (
    SELECT "platform_id" FROM "collected_metadata" WHERE "purchased_at" IS NOT NULL
    GROUP BY "platform_id" HAVING SUM(substr("purchased_at", 12, 12) <> '15:00:00.000') = 0
  );
