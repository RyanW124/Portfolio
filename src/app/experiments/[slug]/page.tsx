import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getExperiment, getExperiments } from "@/lib/projects";
import { ProjectArticle } from "@/components/ProjectArticle";

export function generateStaticParams() {
  return getExperiments().map((e) => ({ slug: e.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const e = getExperiment((await params).slug);
  return e ? { title: e.title, description: e.summary } : {};
}

export default async function ExperimentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const all = getExperiments();
  const i = all.findIndex((e) => e.slug === slug);
  if (i < 0) notFound();
  return <ProjectArticle e={all[i]} prev={all[i - 1]} next={all[i + 1]} />;
}
