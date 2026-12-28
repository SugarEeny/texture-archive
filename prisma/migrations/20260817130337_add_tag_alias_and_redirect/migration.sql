-- CreateTable
CREATE TABLE "tag_aliases" (
    "name" TEXT NOT NULL,
    "tag_id" INTEGER NOT NULL,

    PRIMARY KEY ("name", "tag_id"),
    CONSTRAINT "tag_aliases_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "tag_redirects" (
    "from_tag_id" INTEGER NOT NULL,
    "from_title" TEXT NOT NULL,
    "to_tag_id" INTEGER NOT NULL,

    PRIMARY KEY ("from_tag_id", "to_tag_id"),
    CONSTRAINT "tag_redirects_to_tag_id_fkey" FOREIGN KEY ("to_tag_id") REFERENCES "tags" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "tag_aliases_tag_id_idx" ON "tag_aliases"("tag_id");

-- CreateIndex
CREATE INDEX "tag_redirects_to_tag_id_idx" ON "tag_redirects"("to_tag_id");

-- CreateIndex
CREATE INDEX "content_annotation_tags_tag_id_idx" ON "content_annotation_tags"("tag_id");

-- CreateIndex
CREATE INDEX "content_tag_assignment_tag_id_idx" ON "content_tag_assignment"("tag_id");

