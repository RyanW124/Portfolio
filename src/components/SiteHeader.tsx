import Link from "next/link";
import { site } from "../../site.config";
import { hasPublications } from "@/lib/publications";

export function SiteHeader() {
  return (
    <header className="mx-auto flex max-w-[1344px] flex-wrap items-center justify-between gap-x-8 gap-y-1 px-5 pt-4 pb-3 sm:px-8 sm:py-5">
      <Link href="/" className="group flex items-center gap-2.5 no-underline">
        <span
          aria-hidden="true"
          className="grid size-8 place-items-center rounded-full border-[3px] border-ink bg-sun font-display text-sm font-extrabold"
        >
          {site.name.charAt(0)}
        </span>
        <span className="font-display text-xl font-bold tracking-tight">
          {site.name}&rsquo;s <span className="text-ink-soft">{site.kitName}</span>
        </span>
      </Link>
      <nav aria-label="Main">
        <ul className="-ml-2 flex flex-wrap items-center gap-x-0 text-[0.95rem] font-semibold sm:ml-0 sm:gap-1 sm:text-[0.98rem]">
          {[
            { href: "/#contents", label: "Experiments" },
            ...(hasPublications ? [{ href: "/publications", label: "Publications" }] : []),
            { href: "/#about", label: "About" },
            { href: site.resume, label: "Résumé" },
          ].map((l) => (
            <li key={l.label}>
              <a href={l.href} className="rounded-full px-2 py-1.5 no-underline sm:px-3 transition-colors hover:bg-sun-tint">
                {l.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
