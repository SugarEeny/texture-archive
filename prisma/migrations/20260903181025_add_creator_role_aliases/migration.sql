-- CreateTable
CREATE TABLE "creator_role_aliases" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "platform_id" INTEGER NOT NULL,
    "source_role" TEXT NOT NULL,
    "creator_type_id" TEXT NOT NULL,
    CONSTRAINT "creator_role_aliases_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "creator_role_aliases_creator_type_id_fkey" FOREIGN KEY ("creator_type_id") REFERENCES "creator_types" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "creator_role_aliases_creator_type_id_idx" ON "creator_role_aliases"("creator_type_id");

-- CreateIndex
CREATE UNIQUE INDEX "creator_role_aliases_platform_id_source_role_key" ON "creator_role_aliases"("platform_id", "source_role");

