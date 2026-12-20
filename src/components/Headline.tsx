/** A short claim shown as a solid badge on the page header and home page: frontmatter `headline:`.
 *  `headlineNote:` (optional) becomes its tooltip, for the basis of the claim. */
export function Headline({ text, note }: { text: string; note?: string }) {
  return (
    <span
      title={note}
      className="inline-flex min-h-7 items-center rounded-full border-[2.5px] border-ink bg-ink px-3 py-0.5 text-[0.85rem] leading-snug font-bold text-paper"
    >
      {text}
    </span>
  );
}
