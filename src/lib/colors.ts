/** Each experiment owns one kit color; `on` is the text color that passes AA on it. */
export type KitColor = "sun" | "cobalt" | "tomato" | "mint" | "bubble";

export const kitColors: Record<KitColor, { name: string; bg: string; on: string; tint: string }> = {
  sun: { name: "Sun", bg: "var(--color-sun)", on: "var(--color-ink)", tint: "var(--color-sun-tint)" },
  cobalt: { name: "Cobalt", bg: "var(--color-cobalt)", on: "#ffffff", tint: "var(--color-cobalt-tint)" },
  tomato: { name: "Tomato", bg: "var(--color-tomato)", on: "var(--color-ink)", tint: "var(--color-tomato-tint)" },
  mint: { name: "Mint", bg: "var(--color-mint)", on: "var(--color-ink)", tint: "var(--color-mint-tint)" },
  bubble: { name: "Bubblegum", bg: "var(--color-bubble)", on: "var(--color-ink)", tint: "var(--color-bubble-tint)" },
};

export function isKitColor(v: unknown): v is KitColor {
  return typeof v === "string" && v in kitColors;
}

/** Raw values for canvas drawing (CSS variables are not available to canvas). */
export const ink = {
  ink: "#1B2440",
  soft: "#4A5372",
  faint: "#C9CEDC",
  paper: "#FFFFFF",
  board: "#FFFDF7",
  classA: "#2457E0",
  classB: "#E8442F",
  tintA: "#DCE6FF",
  tintB: "#FFE0DA",
  sun: "#FFC93C",
  mint: "#3DBE8B",
  bubble: "#FF8FB1",
};
