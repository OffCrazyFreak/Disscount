import { Link } from "react-email";

export interface IWeeklyOfferRow {
  id: string;
  name: string;
  size: string | null;
  price: string;
  usual: string;
  /** Null for a product whose page has no address of its own. */
  href: string | null;
  photoUrl: string | null;
}

const PHOTO_PX = 40;

/** Outlook on Windows cannot draw WebP and would show a broken picture, so it alone gets none. */
function photoHtml(url: string): string {
  const src = url.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

  return `<!--[if !mso]><!--><img alt="" src="${src}" width="${PHOTO_PX}" height="${PHOTO_PX}" style="display:block;border:0;width:${PHOTO_PX}px;height:${PHOTO_PX}px;border-radius:6px;background-color:#f3f4f6"/><!--<![endif]-->`;
}

const CELL = "border-0 border-t border-solid border-gray-200 py-2 align-top";

interface IWeeklyOffersTableProps {
  rows: IWeeklyOfferRow[];
}

/** One table for each shop, so the plain text version keeps a product and its price on one line. */
export default function WeeklyOffersTable({ rows }: IWeeklyOffersTableProps) {
  return (
    <table
      width="100%"
      border={0}
      cellPadding="0"
      cellSpacing="0"
      role="presentation"
      data-text-format="dataTable"
    >
      <tbody>
        {rows.map(({ id, name, size, price, usual, href, photoUrl }) => (
          <tr key={id}>
            {photoUrl ? (
              <td
                width={PHOTO_PX}
                className={`${CELL} pr-3`}
                dangerouslySetInnerHTML={{ __html: photoHtml(photoUrl) }}
              />
            ) : (
              <td width={PHOTO_PX} className={`${CELL} pr-3`}>
                <div className="h-10 w-10 rounded-md bg-gray-100" />
              </td>
            )}

            <td
              className={`${CELL} text-sm leading-5 text-gray-900 [word-break:break-word]`}
            >
              {href ? (
                <Link
                  href={href}
                  data-row="true"
                  className="text-gray-900 no-underline"
                >
                  {name}
                </Link>
              ) : (
                name
              )}
              {size && <span className="text-gray-600">{` (${size})`}</span>}
            </td>

            <td
              align="right"
              className={`${CELL} pl-3 text-right text-sm leading-5 whitespace-nowrap`}
            >
              <strong className="text-brand">{price}</strong>{" "}
              <br data-skip-in-text="true" />
              <span className="text-xs text-gray-600">{usual}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
