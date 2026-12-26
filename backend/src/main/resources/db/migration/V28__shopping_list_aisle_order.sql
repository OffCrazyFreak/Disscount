-- The aisle order a list's members walk its groups in; null keeps the app's default walk order.
ALTER TABLE app.shopping_list ADD COLUMN aisle_order varchar(255)[];
