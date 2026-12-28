import type { ReactNode } from "react";
import { Heading, Img, Section } from "react-email";

interface IEmailCardProps {
  title?: string | null;
  /** Beside the title; decoration, as the title names the same thing. */
  logoUrl?: string;
  children: ReactNode;
}

const LOGO_PX = 28;

/** A white card on the grey page, as in the app. */
export default function EmailCard({
  title,
  logoUrl,
  children,
}: IEmailCardProps) {
  return (
    // Padding above and no margin, which Outlook on Windows ignores on a table.
    <Section className="pt-3">
      <Section className="rounded-2xl border border-solid border-gray-200 bg-white px-4 py-3 shadow-md">
        {title && (
          <table cellPadding="0" cellSpacing="0" border={0} role="presentation">
            <tbody>
              <tr>
                {logoUrl && (
                  <td width={LOGO_PX} className="py-1 pr-2.5">
                    <Img
                      alt=""
                      src={logoUrl}
                      width={LOGO_PX}
                      height={LOGO_PX}
                      className="rounded-lg"
                    />
                  </td>
                )}
                <td>
                  <Heading
                    as="h2"
                    className="m-0 text-base leading-6 font-bold text-gray-900"
                  >
                    {title}
                  </Heading>
                </td>
              </tr>
            </tbody>
          </table>
        )}

        {children}
      </Section>
    </Section>
  );
}
