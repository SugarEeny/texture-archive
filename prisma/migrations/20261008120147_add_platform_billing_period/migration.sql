-- 定額支援の請求の区切り（server/helpers/subscriptionContracts/billingPeriod.ts）。既存の行は今までの動き（支払日から 1 か月）。
-- Prisma の diff はテーブルの作り直し（DROP → RENAME）を出すが、platforms は多くの表から FK で参照されるので、
-- 等価な ADD COLUMN（SQLite は NOT NULL + 既定値の列を足せる）で書く
ALTER TABLE "platforms" ADD COLUMN "billing_period" TEXT NOT NULL DEFAULT 'rolling';
