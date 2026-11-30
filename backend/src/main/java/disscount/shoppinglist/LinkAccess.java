package disscount.shoppinglist;

/**
 * A separate enum so OWNER is expressible neither on the wire nor in the column: Jackson rejects it before any service
 * code runs, and a link can therefore never resolve above EDIT.
 */
enum LinkAccess {

    NONE,
    VIEW,
    SHOP,
    EDIT;

    public ListAccess toListAccess() {
        return ListAccess.valueOf(name());
    }
}
