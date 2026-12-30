ALTER TABLE "products"
ADD COLUMN "imagePublicIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "categories"
ADD COLUMN "imagePublicId" TEXT;
