-- A share link grants at most EDIT (docs/SHARING.md). OWNER was left in the check from Hibernate's first schema,
-- and a row holding it would hand every link visitor the owner's rights, so any such row becomes EDIT first.
-- Requests take LinkAccess, which has no OWNER, so an older backend image running during the deploy passes the narrower check too.
UPDATE app.shopping_list SET link_access = 'EDIT' WHERE link_access = 'OWNER';

ALTER TABLE app.shopping_list DROP CONSTRAINT IF EXISTS ck_shopping_list_link_access;
ALTER TABLE app.shopping_list ADD CONSTRAINT ck_shopping_list_link_access
    CHECK (link_access IN ('NONE', 'VIEW', 'SHOP', 'EDIT'));
