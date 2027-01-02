import type { ButtonHTMLAttributes } from "react";

export type InstrumentPadProps = ButtonHTMLAttributes<HTMLButtonElement>;

export function InstrumentPad({ type = "button", ...props }: InstrumentPadProps) {
  return <button type={type} {...props} />;
}
