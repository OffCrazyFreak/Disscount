export interface IWeeklyCardRow {
  id: string;
  name: string;
  until: string;
}

const CELL =
  "border-0 border-t border-solid border-gray-200 py-2 align-top text-sm leading-5";

interface IWeeklyCardsTableProps {
  rows: IWeeklyCardRow[];
}

export default function WeeklyCardsTable({ rows }: IWeeklyCardsTableProps) {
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
        {rows.map(({ id, name, until }) => (
          <tr key={id}>
            <td className={`${CELL} text-gray-900 [word-break:break-word]`}>
              {name}
            </td>
            <td
              align="right"
              className={`${CELL} pl-3 text-right text-gray-600`}
            >
              {until}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
