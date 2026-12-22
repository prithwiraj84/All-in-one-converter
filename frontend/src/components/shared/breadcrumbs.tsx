import { Fragment } from "react";
import Link from "next/link";

/** Home / Tools / PDF Tools / This page. The installed app has a back button instead. */
export function Breadcrumbs({ items }: { items: { name: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-3 app:hidden sm:mb-6">
      <ol className="flex items-center gap-1.5 whitespace-nowrap text-sm text-muted-foreground">
        <li>
          <Link href="/" className="-mx-1 inline-flex min-h-10 items-center px-1 hover:text-foreground">
            Home
          </Link>
        </li>
        {items.map((item) => (
          <Fragment key={item.name}>
            <li aria-hidden>/</li>
            <li className={item.href ? "" : "min-w-0 truncate"}>
              {item.href ? (
                <Link href={item.href} className="-mx-1 inline-flex min-h-10 items-center px-1 hover:text-foreground">
                  {item.name}
                </Link>
              ) : (
                <span aria-current="page" className="text-foreground">
                  {item.name}
                </span>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}
