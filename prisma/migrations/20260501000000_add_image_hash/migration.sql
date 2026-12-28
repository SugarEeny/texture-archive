-- CreateTable
CREATE TABLE "image_hashes" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content_id" INTEGER NOT NULL,
    "file_index" INTEGER NOT NULL,
    "entry_index" INTEGER,
    "p_hash_64" TEXT NOT NULL,
    "p_hash_256" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "image_hashes_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "image_hashes_p_hash_64_idx" ON "image_hashes"("p_hash_64");

-- CreateIndex
CREATE UNIQUE INDEX "image_hashes_content_id_file_index_entry_index_key" ON "image_hashes"("content_id", "file_index", "entry_index");
