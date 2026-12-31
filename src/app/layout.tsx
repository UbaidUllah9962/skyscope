import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./globals.css";
import SiteNav from "@/components/SiteNav";
export const metadata: Metadata = {
  title: { default: "SkyScope", template: "%s · SkyScope" },
  description:
    "Compare brightness measurements from the Vera C. Rubin Observatory, one telescope filter at a time.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SiteNav />
        {children}
      </body>
    </html>
  );
}
