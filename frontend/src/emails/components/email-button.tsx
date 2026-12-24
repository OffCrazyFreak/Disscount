import { Button, Section } from "react-email";

interface IEmailButtonProps {
  href: string;
  label: string;
}

/** The green is the cell's too, because Outlook on Windows draws a link only as wide as its words. */
export default function EmailButton({ href, label }: IEmailButtonProps) {
  return (
    <Section className="rounded-xl bg-primary text-center">
      <Button
        href={href}
        className="box-border block rounded-xl bg-primary px-6 py-3 text-center text-base font-bold text-white no-underline"
      >
        {label}
      </Button>
    </Section>
  );
}
