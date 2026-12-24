import { Link } from "react-email";

export interface IWeeklyOfferRow {
  id: string;
  name: string;
  size: string | null;
  price: string;
  /** In words, for the plain text. */
  usual: string;
  usualPrice: string;
  /** Such as "-31%". */
  saved: string;
  /** Null for a product whose page has no address of its own. */
  href: string | null;
  photoUrl: string | null;
}

const PHOTO_PX = 54;

/** Outlook on Windows cannot draw WebP and would show a broken picture, so it alone gets none. */
function photoHtml(url: string): string {
  const src = url.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

  return `<!--[if !mso]><!--><img alt="" src="${src}" width="${PHOTO_PX}" height="${PHOTO_PX}" style="display:block;border:0;width:${PHOTO_PX}px;height:${PHOTO_PX}px;border-radius:10px;background-color:#f3f4f6"/><!--<![endif]-->`;
}

/** The first row has no line, as the shop's name is right above it. */
function cellClass(index: number) {
  const line = index > 0 ? "border-t" : "";

  return `border-0 ${line} border-solid border-gray-200 py-2.5 align-middle`;
}

interface IWeeklyOffersTableProps {
  rows: IWeeklyOfferRow[];
  isText: boolean;
}

/** One table for each shop, so the plain text version keeps a product and its price on one line. */
export default function WeeklyOffersTable({
  rows,
  isText,
}: IWeeklyOffersTableProps) {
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
        {rows.map((row, index) => (
          <tr key={row.id}>
            {row.photoUrl ? (
              <td
                width={PHOTO_PX}
                className={`${cellClass(index)} pr-3`}
                dangerouslySetInnerHTML={{ __html: photoHtml(row.photoUrl) }}
              />
            ) : (
              <td width={PHOTO_PX} className={`${cellClass(index)} pr-3`}>
                <div className="h-[54px] w-[54px] rounded-[10px] bg-gray-100" />
              </td>
            )}

            <td
              className={`${cellClass(index)} text-sm leading-5 [word-break:break-word]`}
            >
              {row.href ? (
                <Link
                  href={row.href}
                  data-row="true"
                  className="font-bold text-gray-900 no-underline"
                >
                  {row.name}
                </Link>
              ) : (
                <span className="font-bold text-gray-900">{row.name}</span>
              )}
              {row.size && isText && ` (${row.size})`}
              {row.size && !isText && (
                <>
                  <br />
                  <span className="text-xs text-gray-600">{row.size}</span>
                </>
              )}
            </td>

            <td
              align="right"
              className={`${cellClass(index)} pl-2 text-right text-xs leading-5 whitespace-nowrap text-gray-600`}
            >
              <strong className="text-lg leading-6 text-brand">
                {row.price}
              </strong>{" "}
              {isText ? (
                row.usual
              ) : (
                <>
                  <br />
                  <span role="img" aria-label={row.usual}>
                    <s>{row.usualPrice}</s>
                  </span>{" "}
                  <span className="inline-block rounded-full bg-green-100 px-1.5 font-bold text-green-800">
                    {row.saved}
                  </span>
                </>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
