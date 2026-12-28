-- CreateTable
CREATE TABLE "creator_aliases" (
    "name" TEXT NOT NULL,
    "creator_id" INTEGER NOT NULL,

    PRIMARY KEY ("name", "creator_id"),
    CONSTRAINT "creator_aliases_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "creators" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "publisher_aliases" (
    "name" TEXT NOT NULL PRIMARY KEY,
    "publisher_id" INTEGER NOT NULL,
    CONSTRAINT "publisher_aliases_publisher_id_fkey" FOREIGN KEY ("publisher_id") REFERENCES "publishers" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "series_aliases" (
    "name" TEXT NOT NULL PRIMARY KEY,
    "series_id" INTEGER NOT NULL,
    CONSTRAINT "series_aliases_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "series" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "creator_aliases_creator_id_idx" ON "creator_aliases"("creator_id");

-- CreateIndex
CREATE INDEX "publisher_aliases_publisher_id_idx" ON "publisher_aliases"("publisher_id");

-- CreateIndex
CREATE INDEX "series_aliases_series_id_idx" ON "series_aliases"("series_id");

-- CreateIndex
CREATE INDEX "content_creator_assignment_creator_id_idx" ON "content_creator_assignment"("creator_id");

