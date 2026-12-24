import { Button } from "react-email";

interface IEmailButtonProps {
  href: string;
  label: string;
}

export default function EmailButton({ href, label }: IEmailButtonProps) {
  return (
    <Button
      href={href}
      className="box-border block rounded-xl bg-primary px-6 py-3 text-center text-base font-bold text-white no-underline"
    >
      {label}
    </Button>
  );
}
