/** Label for an experiment that is still running: frontmatter `wip: true`. */
export function WipTag({ onColor = false }: { onColor?: boolean }) {
  return (
    <span
      title="Work in progress: the research is ongoing and results are not final."
      className={`inline-flex h-7 items-center rounded-full border-[2.5px] border-dashed border-current px-2.5 text-[0.8rem] font-bold whitespace-nowrap ${onColor ? "" : "text-ink-soft"}`}
    >
      Work in progress
    </span>
  );
}
