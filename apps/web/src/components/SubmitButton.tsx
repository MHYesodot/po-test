"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({
  className,
  children,
  pendingText,
  disabled,
}: {
  className: string;
  children: React.ReactNode;
  pendingText?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();

  return (
    <button className={className} type="submit" disabled={disabled || pending}>
      {pending ? pendingText ?? "Working…" : children}
    </button>
  );
}
