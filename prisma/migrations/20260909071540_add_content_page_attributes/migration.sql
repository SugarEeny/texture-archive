-- AlterTable
ALTER TABLE "contents" ADD COLUMN "reading_direction" TEXT;

-- CreateTable
CREATE TABLE "content_page_attributes" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content_id" INTEGER NOT NULL,
    "file_index" INTEGER NOT NULL,
    "entry_index" INTEGER,
    "type" TEXT,
    "double_page" BOOLEAN,
    "bookmark" TEXT,
    "file_path" TEXT,
    "file_name" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "content_page_attributes_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "content_page_attributes_content_id_file_index_entry_index_key" ON "content_page_attributes"("content_id", "file_index", "entry_index");

