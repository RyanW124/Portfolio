import { site } from "../../site.config";

export function SiteFooter() {
  return (
    <footer className="mx-auto mt-24 max-w-[1344px] px-5 pb-10 sm:px-8">
      <div className="flex flex-col gap-4 border-t-[3px] border-ink pt-6 text-[0.95rem] sm:flex-row sm:items-center sm:justify-between">
        <p>
          Built by {site.name}. Every demo runs in your browser.
          {site.isPlaceholder && <span className="text-ink-soft"> Name and projects are placeholders.</span>}
        </p>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 font-semibold">
          <li><a href={`mailto:${site.email}`}>Email</a></li>
          {site.links.map((l) => (
            <li key={l.label}><a href={l.href}>{l.label}</a></li>
          ))}
        </ul>
      </div>
    </footer>
  );
}
