import katex from "katex";

/** Inline or display math rendered with KaTeX. Safe in server and client components. */
export function Tex({ children, display = false }: { children: string; display?: boolean }) {
  const html = katex.renderToString(children, { displayMode: display, throwOnError: false, output: "html" });
  return <span className={display ? "block overflow-x-auto" : undefined} dangerouslySetInnerHTML={{ __html: html }} />;
}
