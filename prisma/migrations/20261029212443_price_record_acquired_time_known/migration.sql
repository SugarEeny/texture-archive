-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_price_records" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "content_id" INTEGER NOT NULL,
    "price_type" TEXT NOT NULL,
    "price" DECIMAL,
    "currency" TEXT NOT NULL DEFAULT 'JPY',
    "base_amount" DECIMAL,
    "base_currency" TEXT NOT NULL DEFAULT 'JPY',
    "note" TEXT,
    "acquired_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acquired_time_known" BOOLEAN NOT NULL DEFAULT true,
    "expires_at" DATETIME,
    "subscription_plan_id" INTEGER,
    CONSTRAINT "price_records_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "price_records_subscription_plan_id_fkey" FOREIGN KEY ("subscription_plan_id") REFERENCES "subscription_plans" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_price_records" ("acquired_at", "base_amount", "base_currency", "content_id", "currency", "expires_at", "id", "note", "price", "price_type", "subscription_plan_id") SELECT "acquired_at", "base_amount", "base_currency", "content_id", "currency", "expires_at", "id", "note", "price", "price_type", "subscription_plan_id" FROM "price_records";
DROP TABLE "price_records";
ALTER TABLE "new_price_records" RENAME TO "price_records";
CREATE INDEX "price_records_content_id_idx" ON "price_records"("content_id");
CREATE INDEX "price_records_acquired_at_idx" ON "price_records"("acquired_at");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;


-- 既存の行の「時刻が分かっているか」を一度だけ埋める（列の既定は true）。
-- 採録の購入から取り込んだ行（collected_metadata.price_record_id で引ける）は常に時刻あり。
-- それ以外で 00:00 ちょうどの行は、旧フォームが時刻を空のまま 00:00 で埋めたもの・seed・契約日なので時刻不明にする:
--   - UTC 00:00 ちょうど（seed・日付だけで送った契約日）
--   - 統計の既定のタイムゾーン（+09:00、appSettings の stats.tzOffsetMinutes の既定 540）で 00:00 ちょうど
--     （= UTC 15:00）。設定は data/settings.json にあり SQL から読めないので既定値で判定する。
--     暦の日付に寄せるため、+09:00 での日付の UTC 0 時へ置き直す（UTC で日付を読んだとき前日にならないように）
UPDATE "price_records" SET "acquired_time_known" = false
WHERE "id" NOT IN (SELECT "price_record_id" FROM "collected_metadata" WHERE "price_record_id" IS NOT NULL)
  AND substr("acquired_at", 12, 12) = '00:00:00.000';
UPDATE "price_records"
SET "acquired_time_known" = false,
    "acquired_at" = date("acquired_at", '+9 hours') || 'T00:00:00.000+00:00'
WHERE "id" NOT IN (SELECT "price_record_id" FROM "collected_metadata" WHERE "price_record_id" IS NOT NULL)
  AND substr("acquired_at", 12, 12) = '15:00:00.000';
