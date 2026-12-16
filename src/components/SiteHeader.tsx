import Link from "next/link";
import { site } from "../../site.config";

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
        <ul className="-ml-3 flex items-center gap-1 text-[0.98rem] font-semibold sm:ml-0">
          {[
            { href: "/#contents", label: "Experiments" },
            { href: "/#about", label: "About" },
            { href: site.resume, label: "Résumé" },
          ].map((l) => (
            <li key={l.label}>
              <a href={l.href} className="rounded-full px-3 py-1.5 no-underline transition-colors hover:bg-sun-tint">
                {l.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
