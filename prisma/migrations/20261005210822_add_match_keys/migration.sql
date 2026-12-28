-- AlterTable
ALTER TABLE "contents" ADD COLUMN "title_key" TEXT;

-- AlterTable
ALTER TABLE "creator_aliases" ADD COLUMN "name_key" TEXT;

-- AlterTable
ALTER TABLE "creators" ADD COLUMN "name_key" TEXT;

-- AlterTable
ALTER TABLE "platforms" ADD COLUMN "name_key" TEXT;

-- AlterTable
ALTER TABLE "publisher_aliases" ADD COLUMN "name_key" TEXT;

-- AlterTable
ALTER TABLE "publishers" ADD COLUMN "name_key" TEXT;

-- AlterTable
ALTER TABLE "series" ADD COLUMN "title_key" TEXT;

-- AlterTable
ALTER TABLE "series_aliases" ADD COLUMN "name_key" TEXT;

-- AlterTable
ALTER TABLE "tag_aliases" ADD COLUMN "name_key" TEXT;

-- AlterTable
ALTER TABLE "tags" ADD COLUMN "title_key" TEXT;

