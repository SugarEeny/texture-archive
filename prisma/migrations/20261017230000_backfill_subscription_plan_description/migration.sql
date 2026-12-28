-- 結んだプランへ受け皿（collected_plans）の説明文を埋め戻す（空白だけは NULL）。結ばれていないプランと説明文 NULL の行は触らない
UPDATE "subscription_plans"
SET "description" = (
  SELECT NULLIF(TRIM(cp."description"), '') FROM "collected_plans" cp WHERE cp."plan_id" = "subscription_plans"."id"
)
WHERE "id" IN (
  SELECT "plan_id" FROM "collected_plans" WHERE "plan_id" IS NOT NULL AND "description" IS NOT NULL
);
