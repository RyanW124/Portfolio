import Link from "next/link";
import { getExperiments, toMeta, pad, dateLine } from "@/lib/projects";
import { kitColors } from "@/lib/colors";
import { KitShowcase } from "@/components/KitShowcase";
import { SampleTag } from "@/components/SampleTag";
import { WipTag } from "@/components/WipTag";
import { Headline } from "@/components/Headline";
import { Icon } from "@/components/Icon";
import { GitHubLink } from "@/components/GitHubLink";
import { EmailButton } from "@/components/EmailButton";
import { SideQuests } from "@/components/SideQuests";
import { TrackPageView } from "@/components/TrackPageView";
import fs from "node:fs";
import path from "node:path";
import { site } from "../../site.config";

export default function Home() {
  const experiments = getExperiments().map(toMeta);
  if (experiments.length === 0) {
    return <p className="mx-auto max-w-[68ch] px-5 py-24 text-lede">No experiments yet. Add an MDX file to content/experiments.</p>;
  }
  const featured = experiments.findIndex((e) => e.featured);
  const initial = featured >= 0 ? featured : experiments.length - 1;

  return (
    <>
      <TrackPageView />
      <h1 className="sr-only">{site.name}&rsquo;s machine learning experiments</h1>
      <KitShowcase experiments={experiments} initial={initial} />

      <section id="contents" aria-labelledby="contents-title" className="mx-auto mt-28 max-w-[1344px] scroll-mt-8 px-5 sm:px-8">
        <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(240px,0.34fr)_1fr]">
          <div>
            <h2 id="contents-title" className="font-display text-title font-extrabold">What&rsquo;s in the kit</h2>
            <p className="mt-4 max-w-[34ch] text-lede text-ink-soft">
              {experiments.length} experiments. Each one runs in your browser and comes with a write-up: the idea, the math, and what to try.
            </p>
          </div>
          <ol className="border-t-[3px] border-ink">
            {experiments.map((e) => {
              const c = kitColors[e.color];
              return (
                <li key={e.slug} className="flex items-start gap-3 border-b-[1.5px] border-ink-faint sm:gap-4">
                  <Link
                    href={`/experiments/${e.slug}`}
                    className="group grid flex-1 grid-cols-[auto_1fr_auto] items-start gap-x-4 gap-y-1 py-5 no-underline sm:gap-x-6"
                  >
                    <span className="num grid size-11 place-items-center rounded-full border-[2.5px] border-ink text-[0.95rem] font-bold" style={{ background: c.bg, color: c.on }}>
                      {pad(e.number)}
                    </span>
                    <span>
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-display text-[1.45rem] leading-tight font-bold underline decoration-transparent decoration-[3px] underline-offset-4 transition-colors group-hover:decoration-ink">
                          {e.title}
                        </span>
                        {e.sample && <SampleTag />}
                        {e.wip && <WipTag />}
                      </span>
                      {e.headline && <span className="mt-2 block"><Headline text={e.headline} note={e.headlineNote} /></span>}
                      <span className="mt-1.5 block max-w-[62ch] text-ink-soft">{e.summary}</span>
                      <span className="mt-2 block text-[0.9rem] font-bold">
                        {e.area}
                        <span className="font-normal text-ink-soft"> · {dateLine(e)}{e.demo ? " · live demo" : " · write-up"}</span>
                      </span>
                    </span>
                    <Icon name="arrowRight" size={22} className="mt-2.5 transition-transform duration-200 group-hover:translate-x-1" />
                  </Link>
                  {e.github && (
                    <div className="pt-5">
                      <GitHubLink href={e.github} title={e.title} compact />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <SideQuests />

      <section id="about" aria-labelledby="about-title" className="mx-auto mt-28 max-w-[1344px] scroll-mt-8 px-5 sm:px-8">
        <div className="ink-box grid overflow-hidden lg:grid-cols-[minmax(240px,0.34fr)_1fr]">
          <div className="border-b-[3px] border-ink bg-ink p-6 text-paper sm:p-8 lg:border-r-[3px] lg:border-b-0">
            <AboutPhoto />
            <h2 id="about-title" className="mt-6 font-display text-title font-extrabold">Hi, I&rsquo;m {site.name.split(" ")[0]}.</h2>
            <p className="mt-3 text-lede font-bold text-sun">{site.role}</p>
            {site.isPlaceholder && <p className="mt-4 text-[0.95rem]">Placeholder name and bio. Edit site.config.ts.</p>}
          </div>
          <div className="bg-paper p-6 sm:p-8">
            <p className="max-w-[58ch] font-display text-[1.5rem] leading-snug font-semibold">{site.tagline}</p>
            {site.about.map((p) => (
              <p key={p} className="mt-4 max-w-[64ch] text-ink-soft">{p}</p>
            ))}
            <div className="mt-7 flex flex-wrap gap-3">
              <EmailButton email={site.email} />
              <a href={site.resume} className="inline-flex h-11 items-center rounded-full border-[2.5px] border-ink bg-paper px-5 font-bold no-underline hover:bg-sun-tint">Résumé (PDF)</a>
              {site.links.map((l) => (
                <a key={l.label} href={l.href} className="inline-flex h-11 items-center rounded-full border-[2.5px] border-ink bg-paper px-5 font-bold no-underline hover:bg-sun-tint">{l.label}</a>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

/**
 * Portrait for the About panel. Reads site.config `photo`; until that file exists
 * in public/, shows an empty frame that says where to put it.
 */
function AboutPhoto() {
  const { src, alt } = site.photo;
  const exists = Boolean(src) && fs.existsSync(path.join(process.cwd(), "public", src.replace(/^\//, "")));
  const frame = "aspect-[4/5] w-full max-w-[220px] overflow-hidden rounded-[var(--radius-kit)] border-[3px] border-paper lg:max-w-[260px]";
  if (exists) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={alt} width={260} height={325} className={`${frame} block bg-paper object-cover`} />;
  }
  return (
    <div className={`${frame} grid place-items-center border-dashed text-center`}>
      <div className="px-4 text-paper/80">
        <Icon name="person" size={44} className="mx-auto" />
        <p className="mt-2 text-[0.85rem] leading-snug">
          Add your photo at <code className="font-mono text-[0.8rem] text-sun">public{src || "/me.jpg"}</code>
        </p>
      </div>
    </div>
  );
}
