// Client-side identity of the Dua Kelinci Sales Desk. Everything the shell shows that is not data lives here.
import { BRAND } from "../copy/brand.ts";
import { SALES_UI } from "../copy/sales.ts";
type Capability = {
  icon: "track" | "return" | "compare" | "metrics" | "calendar" | "users" | "search" | "star" | "shield" | "doc" | "pin" | "wallet";
  title: string;
  line: string;
  send: string;
};

export const ui = {
  /** The rail shows one name: the company. The team card right under it names the team. */
  product: BRAND.company,
  tagline: "",
  agent: BRAND.product,
  role: "",
  title: BRAND.title,
  description: "Dua Kelinci's sales by region and brand, the outlets that need a visit, and the summary sales managers read in Telegram.",
  greeting: SALES_UI.title,
  placeholder: "Ask about a region, a brand, an outlet or a salesman",
  panelTitle: SALES_UI.weakest(5),
  /** Projects (a narrower data scope per conversation) are a platform feature the Sales Desk does not use. */
  projects: false,
  capabilities: [
    { icon: "metrics", title: "Last month by region", line: "Net sales, October against September", send: "How did each region do last month against the month before, and which branch is behind each move?" },
    { icon: "star", title: "Brands that moved", line: "Which brands grew and which fell", send: "Which brands grew and which fell last month, and in which regions?" },
    { icon: "users", title: "Salesmen", line: "Net sales and outlets per salesman", send: "Rank the salesmen by net sales last month, with how many outlets each served." },
    { icon: "pin", title: "Outlets to visit", line: "The weakest outlets and what to do", send: "Which five outlets need a visit this week, and what should each salesman bring?" },
] as Capability[],
  layout: "workbench",
  home: ["metrics", "suggestion-cards"],
  homeVisual: "wide",
  motionScale: 0.9,
} as const;
