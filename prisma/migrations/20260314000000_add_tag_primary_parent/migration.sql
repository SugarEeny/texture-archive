-- AlterTable: Add primary_parent_id to tags and change title uniqueness
ALTER TABLE "tags" ADD COLUMN "primary_parent_id" INTEGER REFERENCES "tags"("id") ON DELETE SET NULL;

-- CreateIndex: composite unique on title + primary_parent_id
DROP INDEX IF EXISTS "tags_title_key";
CREATE UNIQUE INDEX "tags_title_primary_parent_id_key" ON "tags"("title", "primary_parent_id");
