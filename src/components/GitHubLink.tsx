import { Icon } from "./Icon";

/** "View on GitHub" pill used on the home card and experiment pages. */
export function GitHubLink({ href, title, compact = false }: { href: string; title: string; compact?: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={compact ? `Code for ${title} on GitHub (opens in a new tab)` : undefined}
      className={[
        "inline-flex shrink-0 items-center gap-2 rounded-full border-[2.5px] border-ink bg-paper font-bold text-ink no-underline transition-colors hover:bg-board",
        compact ? "size-11 justify-center" : "h-11 w-fit px-5",
      ].join(" ")}
    >
      <Icon name="github" size={18} />
      {!compact && (
        <>
          GitHub
          <span className="sr-only"> (opens in a new tab)</span>
        </>
      )}
    </a>
  );
}
