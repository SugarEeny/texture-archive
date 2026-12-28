-- AlterTable
ALTER TABLE "collected_metadata" ADD COLUMN "title" TEXT;


-- 既存行の題名を payload から写す（db push で作った開発 DB も同じ SQL を手で当てる）。
-- migrate diff は DDL しか吐かないので、この UPDATE は手で足している
UPDATE "collected_metadata" SET "title" = json_extract("payload", '$.title') WHERE "title" IS NULL;
