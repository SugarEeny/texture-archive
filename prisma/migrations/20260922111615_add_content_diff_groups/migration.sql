-- AlterTable
ALTER TABLE "contents" ADD COLUMN "diff_group_version" INTEGER;
ALTER TABLE "contents" ADD COLUMN "diff_grouped_at" DATETIME;
ALTER TABLE "contents" ADD COLUMN "diff_groups_edited_at" DATETIME;

-- CreateTable
CREATE TABLE "content_diff_group_members" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "root_content_id" INTEGER NOT NULL,
    "content_id" INTEGER NOT NULL,
    "group_no" INTEGER NOT NULL,
    "file_index" INTEGER NOT NULL,
    "entry_index" INTEGER,
    "file_path" TEXT,
    "file_name" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "content_diff_group_members_root_content_id_fkey" FOREIGN KEY ("root_content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_diff_group_members_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "content_diff_group_members_root_content_id_group_no_idx" ON "content_diff_group_members"("root_content_id", "group_no");

-- CreateIndex
CREATE UNIQUE INDEX "content_diff_group_members_content_id_file_index_entry_index_key" ON "content_diff_group_members"("content_id", "file_index", "entry_index");

