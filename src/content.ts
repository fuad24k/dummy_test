/**
 * Every line of copy that the scripts place. Sources, so nothing here is invented:
 *   tigotek.net (home, /about, 14 Dec 2026): How we work, ecosystem, partners, industries, 13 countries, founded 2024
 *   fuad24k.com (/about, 14 Dec 2026): education, roles, the quality-or-no-payment commitment
 *   Tigotek's own SR-71 poster: "Built for speed. Defined by taste. Technology delivered with precision."
 */

export type Line = { t: string; c?: "w" | "c" | "r" };

export const BOOT: string[] = [
  "<b>TIGOTEK // AL FUAD</b>",
  "BOOT SEQUENCE…",
  "AIRFRAME: SR-71 BLACKBIRD <b>[ONLINE]</b>",
  "ESCORT: F-22 ×2 / F-35 ×2 <b>[FORMED]</b>",
  "NETWORK: 13 COUNTRIES <b>[LINKED]</b>",
  "STANDARD: ONE SIGNATURE <b>[ARMED]</b>",
];

export const TELEMETRY: Record<string, Line[]> = {
  hero: [
    { t: "Lead: SR-71 Blackbird" },
    { t: "Escort: F-22 ×2 / F-35 ×2" },
    { t: "Heading: global" },
    { t: "Status: formed", c: "w" },
  ],
  specs: [
    { t: "Flight log" },
    { t: "2015–18 · Business development · Gadget Valley · Dhaka" },
    { t: "2019–23 · Software engineering · University of Malaya" },
    { t: "2020–21 · Head of academic dept · UMISA · Kuala Lumpur" },
    { t: "2023 · Web developer · Ultra Clean Solutions · Ontario" },
    { t: "2024 · Founded Tigotek", c: "w" },
  ],
  formation: [
    { t: "Formation: one lead, four escorts" },
    { t: "Contract: one" },
    { t: "Signature: one" },
    { t: "Accountability: full", c: "w" },
  ],
  "mission-0": [
    { t: "Phase 01 / Listen" },
    { t: "Input: your operation" },
    { t: "Catalogue: held back" },
    { t: "Requirements: mapped", c: "w" },
  ],
  "mission-1": [
    { t: "Phase 02 / Architect" },
    { t: "Senior engineers: assigned" },
    { t: "Scope · time · cost: planned" },
    { t: "System: specified", c: "w" },
  ],
  "mission-2": [
    { t: "Phase 03 / Build" },
    { t: "Cycle: weekly" },
    { t: "Working software: shown every week" },
    { t: "Updates: anywhere, even WhatsApp", c: "w" },
  ],
  "mission-3": [
    { t: "Phase 04 / Prove" },
    { t: "Tested", c: "c" },
    { t: "Documented", c: "c" },
    { t: "Audited against the agreement", c: "w" },
  ],
  "mission-4": [
    { t: "Phase 05 / Governance" },
    { t: "Support: active" },
    { t: "Iteration: continuous" },
    { t: "Roadmap: what follows", c: "w" },
  ],
  "network-0": [
    { t: "Resource partners: linked" },
    { t: "IT partners: 6", c: "c" },
    { t: "Media partners: 2", c: "c" },
    { t: "Infrastructure: 1", c: "c" },
    { t: "Technology partners: 7", c: "c" },
    { t: "Quality bar: one", c: "w" },
  ],
  "network-1": [
    { t: "AI in every project: 100%", c: "w" },
    { t: "Telecom: 35%", c: "r" },
    { t: "Automotive & mobility: 30%", c: "r" },
    { t: "Government & regulatory: 15%", c: "r" },
    { t: "Real estate & construction: 10%", c: "r" },
    { t: "Manufacturing: 10%", c: "r" },
  ],
};

/** The bench, grouped and named exactly as tigotek.net/about lists it (14 Dec 2026). */
export const BENCH: { group: string; note: string; names: string[] }[] = [
  { group: "IT partners", note: "Delivery firms", names: ["Tirzok", "Brain Station 23", "Kaz Software", "Riseup Labs", "Ontik Technology", "Trends Bird"] },
  { group: "Media partners", note: "Design studios", names: ["Studio89", "Brownfish Studio"] },
  { group: "Infrastructure partner", note: "Data centre", names: ["Felicity IDC Limited"] },
  { group: "Technology partners", note: "The stack underneath it all", names: ["Google", "AWS", "Microsoft", "Hetzner", "SiteGround", "Namecheap", "Zimbra"] },
  { group: "Delivered for", note: "Client partners", names: ["Mercedes-Benz", "Grameenphone", "Suzuki", "BTRC", "Robi", "Yamaha", "RAK Ceramics", "BYD", "Shanta Holdings", "Wrongs & Rebels"] },
];

export const BEAT_NAMES: Record<string, string[]> = {
  mission: ["Listen", "Architect", "Build", "Prove", "Governance"],
  network: ["Partners", "Industries"],
};

export const FORMATION_TAGS = [
  { title: "Tigotek", sub: "Lead · one signature" },
  { title: "Delivery firms", sub: "Escort" },
  { title: "Design studios", sub: "Escort" },
  { title: "Infrastructure", sub: "Escort" },
  { title: "Technology", sub: "Escort" },
];

/**
 * `img` names the card's own picture in public/images/cards (made by tools/build-cards.mjs from the still lifes in
 * tools/cards/scenes.js): a stack of reports, a month with one day lit, a box opening, a chain, a runway and a
 * climb-out, a certificate being read.
 */
export const CARDS = [
  { title: "Papers", img: "papers", text: "White papers, research data and R&D reports written by the people who did the work.", href: "https://www.tigotek.net/papers" },
  { title: "Events", img: "events", text: "Book a seat and add it to Google or Apple Calendar in one tap.", href: "https://www.tigotek.net/events" },
  { title: "Goodies", img: "goodies", text: "Ebooks, prompt packs and gear made properly, plus free promotional drops.", href: "https://www.tigotek.net/goodies" },
  { title: "Partner Program", img: "partners", text: "A trusted network where policy is our religion.", href: "https://www.tigotek.net/partners" },
  { title: "Inside Ventures", img: "ventures", text: "Backing founders with companies, organisations and the government.", href: "https://www.tigotek.net/ventures" },
  { title: "Our Stars", img: "stars", text: "Verify a Tigotek certificate live, the way the best learning platforms do.", href: "https://www.tigotek.net/verify" },
];

/** Representative city for each country in Tigotek's published list of 13. Markers show the country, not an office. */
export const COUNTRIES: { name: string; lat: number; lon: number }[] = [
  { name: "Netherlands", lat: 52.37, lon: 4.9 },
  { name: "Australia", lat: -33.87, lon: 151.21 },
  { name: "Germany", lat: 52.52, lon: 13.4 },
  { name: "UK", lat: 51.51, lon: -0.13 },
  { name: "Canada", lat: 43.65, lon: -79.38 },
  { name: "USA", lat: 40.71, lon: -74.01 },
  { name: "Malaysia", lat: 3.14, lon: 101.69 },
  { name: "Japan", lat: 35.68, lon: 139.69 },
  { name: "Hungary", lat: 47.5, lon: 19.04 },
  { name: "Czech Republic", lat: 50.08, lon: 14.44 },
  { name: "Bangladesh", lat: 23.81, lon: 90.41 },
  { name: "India", lat: 28.61, lon: 77.21 },
  { name: "Indonesia", lat: -6.21, lon: 106.85 },
];

export const PANELS = [
  {
    head: "~/tigotek  ›  tree",
    body: `src
├─ components
│  └─ ui
│     ├─ Button.tsx
│     ├─ Card.tsx
│     └─ Dialog.tsx
├─ lib
│  └─ supabase.ts
└─ hooks
app
├─ layout.tsx
└─ page.tsx
next.config.js
package.json`,
    hl: "Card.tsx",
  },
  {
    head: "build  ›  weekly demo",
    body: `✓ typecheck        0 errors
✓ lint             clean
✓ tests            passed
✓ preview          deployed
→ demo             this week`,
    hl: "demo",
  },
];
