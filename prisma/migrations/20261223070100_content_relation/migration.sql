-- CreateTable
CREATE TABLE "content_relations" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content_id" INTEGER NOT NULL,
    "partner_content_id" INTEGER,
    "role" TEXT NOT NULL,
    "note" TEXT,
    "external_title" TEXT,
    "external_url" TEXT,
    "pair_key" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "content_relations_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_relations_partner_content_id_fkey" FOREIGN KEY ("partner_content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "content_relations_pair_key_key" ON "content_relations"("pair_key");

-- CreateIndex
CREATE INDEX "content_relations_content_id_idx" ON "content_relations"("content_id");

-- CreateIndex
CREATE INDEX "content_relations_partner_content_id_idx" ON "content_relations"("partner_content_id");

