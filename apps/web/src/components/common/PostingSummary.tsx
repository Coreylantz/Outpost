import type { Posting } from "@job-hunter/contracts";

export function PostingSummary({ item }: { item: Pick<Posting, "description" | "facts"> }) {
  const facts = item.facts;
  return (
    <section className="posting">
      <h3>Role overview</h3>
      <p>{item.description}</p>
      <dl>
        {[
          ["Location", facts?.location],
          ["Work mode", facts?.workMode],
          ["Employment", facts?.employment],
          ["Skills", facts?.skills?.join(", ")],
        ].map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>
      <Highlights title="Responsibilities" items={facts?.responsibilities} />
      <Highlights title="Requirements" items={facts?.requirements} />
    </section>
  );
}

function Highlights({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <>
      <h4>{title}</h4>
      <ul>
        {items.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
    </>
  );
}
