import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSideQuestPage, getSideQuestPages } from "@/lib/projects";
import { ProjectArticle } from "@/components/ProjectArticle";

/** A side quest's full write-up (content/side-quests/<slug>.mdx). Card-only side quests have no page. */
export function generateStaticParams() {
  return getSideQuestPages().map((e) => ({ slug: e.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const e = getSideQuestPage((await params).slug);
  return e ? { title: e.title, description: e.summary } : {};
}

export default async function SideQuestPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const all = getSideQuestPages();
  const i = all.findIndex((e) => e.slug === slug);
  if (i < 0) notFound();
  return <ProjectArticle e={all[i]} prev={all[i - 1]} next={all[i + 1]} />;
}
