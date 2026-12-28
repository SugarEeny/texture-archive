-- CreateTable
CREATE TABLE "platform_aliases" (
    "name" TEXT NOT NULL PRIMARY KEY,
    "platform_id" INTEGER NOT NULL,
    CONSTRAINT "platform_aliases_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "platform_aliases_platform_id_idx" ON "platform_aliases"("platform_id");

