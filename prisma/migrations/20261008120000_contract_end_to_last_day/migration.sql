-- 契約の終了日を、半開区間の右端（対象外になる最初の日）から最後に有効な日（閉区間）へ 1 日前にずらす。
-- 保存形式は Prisma（better-sqlite3 アダプタ）が書く 'YYYY-MM-DDT00:00:00.000+00:00' にそろえる。
-- date() が解釈できない値は NULL になる（終了済みが継続中に化ける）ので条件で外す
UPDATE "subscription_contracts"
SET "ended_at" = date("ended_at", '-1 day') || 'T00:00:00.000+00:00'
WHERE "ended_at" IS NOT NULL AND date("ended_at") IS NOT NULL;

-- 見送った終了の案の日（同じ意味の鍵）も最後の日へ
UPDATE "subscription_contracts"
SET "dismissed_end_day" = date("dismissed_end_day", '-1 day')
WHERE "dismissed_end_day" IS NOT NULL AND date("dismissed_end_day") IS NOT NULL;
