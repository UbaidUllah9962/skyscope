import Link from "next/link";
import NavLink from "./NavLink";
import ObjectSearch from "./ObjectSearch";

export default function SiteNav() {
  return (
    <div className="site-nav">
      <a href="#main" className="skip">
        Skip to content
      </a>
      <nav className="wrap" aria-label="Site">
        <div className="nav-links">
          <Link href="/" className="wordmark" prefetch={false}>
            SkyScope
          </Link>
          <NavLink href="/discover" label="Discover" />
        </div>
        <ObjectSearch />
      </nav>
    </div>
  );
}
