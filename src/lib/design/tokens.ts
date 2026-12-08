/** Octopus B2B design tokens — taken from the 50-artboard customer design.
 *  Single source of truth. Do not hard-code these values in components. */
export const t = {
  navy: "#1A1947",
  navyActive: "#262559",
  sideText: "#D6D6E6",
  sideGroup: "#8A89B0",
  heading: "#1A174A",
  primary: "#2563EB",
  primaryHover: "#1D4ED8",
  page: "#F5F7FA",
  card: "#FFFFFF",
  border: "#E4E7EC",
  muted: "#6B7280",
  danger: "#E0263C",
} as const;

export const chip = {
  green: { bg: "#DCFCE7", fg: "#166534" },
  amber: { bg: "#FEF9C3", fg: "#854D0E" },
  red: { bg: "#FEE2E2", fg: "#B91C1C" },
  blue: { bg: "#DBEAFE", fg: "#1D4ED8" },
  grey: { bg: "#F1F3F7", fg: "#3F3F46" },
} as const;

export const radius = { card: 10, control: 8, button: 6 } as const;
