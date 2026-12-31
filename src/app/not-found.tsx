import type { Metadata } from "next";
import Notice from "@/components/Notice";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <Notice
      heading
      message="There’s no page at this address."
      hint="Check the address for a typo, use the links above, or open the example."
      showExample
      empty
    />
  );
}
