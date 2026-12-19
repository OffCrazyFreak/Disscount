-- The sitemap and the category pages list only products whose page can open, which needs a price some store offers now.
-- True until the first price import, since the app then reads its product pages from cijene.dev.
ALTER TABLE app.product_image_set ADD COLUMN has_price boolean NOT NULL DEFAULT true;
