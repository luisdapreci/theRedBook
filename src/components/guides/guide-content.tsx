import type { Guide, GuideCitation } from "@/content/schemas";
import { BOOKS } from "@/content/books";
import { localName, localText } from "@/lib/localize";

const pageRange = (page: number, end?: number) => end && end !== page ? `${page}-${end}` : String(page);

export function GuideCitations({ citations, linked = false }: { citations: GuideCitation[]; linked?: boolean }) {
  return <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink/70">
    {citations.map((citation) => {
      const label = `${BOOKS[citation.book]}${citation.pageKind === "pdf" ? " PDF" : ""} p. ${pageRange(citation.page, citation.endPage)}`;
      return <li key={citation.id}>{linked ? <a href={`#source-${citation.id}`} className="underline decoration-gold underline-offset-2 hover:text-blood">{label}</a> : label}</li>;
    })}
  </ul>;
}

type Labels = { quickReference: string; sources: string; sourceEdition: string };

export function GuideContent({ guide, locale, labels }: { guide: Guide; locale: string; labels: Labels }) {
  const citationsFor = (references: string[]) => references.map((reference) => guide.citations.find((citation) => citation.id === reference)!);
  return <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-10">
    <section aria-labelledby="quick-reference" className="mt-6 lg:row-span-2">
      <h2 id="quick-reference" className="font-display text-xl text-blood">{labels.quickReference}</h2>
      <dl className="mt-2 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-1">
        {guide.quickReference.map((block) => <div key={block.id} id={`rule-${block.id}`} className="min-w-0 scroll-mt-24 border-t border-gold/40 py-3">
          <dt className="font-display text-base">{localName(block, locale)}</dt>
          <dd className="mt-1 text-sm leading-relaxed">{localText(block, locale)}<GuideCitations citations={citationsFor(block.citations)} linked /></dd>
        </div>)}
      </dl>
    </section>
    <div className="my-6 min-w-0 border-b border-gold/50">
      {guide.sections.map((section) => <details key={section.id} id={`section-${section.id}`} className="scroll-mt-24 border-t border-gold/50 py-3">
        <summary className="cursor-pointer font-display text-lg text-blood focus-visible:outline-2 focus-visible:outline-offset-4">{localName(section, locale)}</summary>
        <ol className="mt-4 space-y-5 pl-3 sm:pl-5">
          {section.steps.map((block) => <li key={block.id} id={`rule-${block.id}`} className="scroll-mt-24">
            <h3 className="font-display text-base">{localName(block, locale)}</h3>
            <p className="mt-1 max-w-prose text-sm leading-relaxed">{localText(block, locale)}</p>
            <GuideCitations citations={citationsFor(block.citations)} linked />
          </li>)}
        </ol>
      </details>)}
    </div>
    <section aria-labelledby="sources" className="min-w-0 border-b border-gold/40 pb-5 lg:col-start-2">
      <h2 id="sources" className="font-display text-lg">{labels.sources}</h2>
      <p className="mt-1 text-xs text-ink/70">{labels.sourceEdition}</p>
      <ul className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
        {guide.citations.map((citation) => <li key={citation.id} id={`source-${citation.id}`} tabIndex={-1} className="scroll-mt-24 focus:outline-2 focus:outline-gold">
          {BOOKS[citation.book]}{citation.pageKind === "pdf" ? " PDF" : ""} p. {pageRange(citation.page, citation.endPage)}
          {citation.pageKind === "printed" && <span className="block text-ink/60">PDF p. {pageRange(citation.pdfPage!, citation.pdfEndPage)}</span>}
        </li>)}
      </ul>
    </section>
  </div>;
}