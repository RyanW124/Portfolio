import type { MDXComponents } from "mdx/types";
import { DemoMount } from "./DemoMount";
import { LinePlot } from "./LinePlot";
import { Icon } from "../Icon";
import { kitColors, type KitColor } from "@/lib/colors";

/** <Demo id="cube-solve" caption="..." />: a registered interactive demo, wider than the text column. */
function Demo({ id, caption }: { id: string; caption?: string }) {
  return (
    <div className="breakout not-prose my-10 first:mt-0 lg:-mx-[12vw] xl:-mx-[180px]">
      <div className="ink-box overflow-hidden [&_.plot]:h-[clamp(250px,46vw,430px)]">
        <DemoMount id={id} />
      </div>
      {caption && <p className="mt-3 max-w-[68ch] text-[0.95rem] leading-snug text-ink-soft">{caption}</p>}
    </div>
  );
}

/** <Figure src="/figures/x.png" alt="..." caption="..." /> for static images. */
function Figure({ src, alt, caption, wide }: { src: string; alt: string; caption?: string; wide?: boolean }) {
  return (
    <figure className={`my-10 ${wide ? "lg:-mx-[12vw] xl:-mx-[180px]" : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="ink-box block w-full bg-paper" loading="lazy" />
      {caption && <figcaption className="mt-3 text-[0.95rem] leading-snug text-ink-soft">{caption}</figcaption>}
    </figure>
  );
}

/** <Try>...</Try>: a hands-on prompt, the kit's "try this" card. */
function Try({ children }: { children: React.ReactNode }) {
  return (
    <aside className="my-8 rounded-[var(--radius-kit)] border-[3px] border-ink bg-sun-tint px-5 py-4">
      <p className="mb-1 flex items-center gap-2 font-display text-lg font-bold">
        <Icon name="flask" size={20} /> Try this
      </p>
      <div className="[&>p+p]:mt-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5">{children}</div>
    </aside>
  );
}

/** <Note>...</Note>: an aside for caveats and limitations. */
function Note({ children, title = "Worth knowing" }: { children: React.ReactNode; title?: string }) {
  return (
    <aside className="my-8 rounded-[var(--radius-kit)] border-[3px] border-dashed border-ink px-5 py-4">
      <p className="mb-1 font-display text-lg font-bold">{title}</p>
      <div className="[&>p+p]:mt-2">{children}</div>
    </aside>
  );
}

/**
 * <Results title="..." color="tomato">: a results table (Markdown, as its child) in an inked box under a title bar in
 * the page's color. Rows whose first cell is bold are tinted: the ones to look at. Without `color` the bar stays plain.
 */
function Results({ title, color, children }: { title: string; color?: KitColor; children: React.ReactNode }) {
  const c = color && kitColors[color];
  return (
    <figure className="results ink-box overflow-hidden bg-paper" style={{ "--results-tint": c?.tint ?? "var(--color-board)" } as React.CSSProperties}>
      <figcaption className="border-b-[3px] border-ink bg-board px-4 py-2.5 font-display text-[1.1rem] leading-snug font-bold" style={c && { background: c.bg, color: c.on }}>{title}</figcaption>
      {children}
    </figure>
  );
}

export const mdxComponents: MDXComponents = {
  Demo,
  Figure,
  Try,
  Note,
  Results,
  LinePlot,
  table: (props) => (
    <div className="overflow-x-auto">
      <table {...props} />
    </div>
  ),
};
