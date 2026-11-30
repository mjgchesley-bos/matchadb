// Grade, cultivar and growing region a business states for one of its products, as small chips.
export function ProductFacts({ p }: { p: { grade?: string | null; cultivar?: string | null; region?: string | null } }) {
  const facts = [p.grade, p.cultivar, p.region].filter(Boolean) as string[];
  if (!facts.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5">
      {facts.map((x) => <li key={x} className="rounded-full bg-matcha-soft px-2.5 py-0.5 text-xs text-forest">{x}</li>)}
    </ul>
  );
}
