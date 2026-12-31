"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function NavLink({
  href,
  label,
}: {
  href: string;
  label: string;
}) {
  const current = usePathname() === href;
  return (
    <Link
      href={href}
      className="nav-link"
      prefetch={false}
      aria-current={current ? "page" : undefined}
    >
      {label}
    </Link>
  );
}
