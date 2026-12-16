/** Honest label for authored sample content. */
export function SampleTag({ onColor = false }: { onColor?: boolean }) {
  return (
    <span
      title="Sample project written to show the format. Replace with real work."
      className={`inline-flex h-7 items-center rounded-full border-[2.5px] border-current px-2.5 text-[0.8rem] font-bold ${onColor ? "" : "text-ink-soft"}`}
    >
      Sample
    </span>
  );
}
