const portals = [
  ["احراز هویت", "/auth"],
  ["مشتری", "/customer"],
  ["هنرمند", "/artist"],
  ["ادمین نگارین", "/admin"],
  ["همکار خدمات", "/service-partner"],
  ["سازمان حامی", "/supporting-organization"],
  ["خریدار سازمانی", "/corporate-buyer"],
  ["شریک صادراتی", "/partner"]
] as const;

// The same built web image can be run with or without the preview navigation.
export const dynamic = "force-dynamic";

export default function HomePage() {
  const showPreviewLink = process.env.NODE_ENV !== "production" || process.env.NEGARIN_UI_PREVIEW === "1";
  return (
    <main>
      <section className="panel">
        <h1>خانه نگارین</h1>
        <p className="muted">اسکلت فنی Phase 1 — Sprint 0</p>
        <ul>
          {portals.filter(([, href]) => showPreviewLink || href !== "/partner").map(([label, href]) => (
            <li key={href}>
              <a href={href}>{label}</a>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
