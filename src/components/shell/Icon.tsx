const P: Record<string, string> = {
  "Ask Octo": "M4 4h16v13H9l-5 4zM8 10h1M12 10h1M16 10h1",
  Search: "M15 15l6 6M17 10a7 7 0 11-14 0 7 7 0 0114 0",
  Notifications: "M4 18h16l-2-4V9a6 6 0 00-12 0v5zM10 21h4",
  Documents: "M3 5h7l2 2h9v12H3z",
  "Quote cart": "M2 4h3l3 12h11l3-9H6M9 20h1M17 20h1",
  "New RFQ": "M5 3h14v18H5zM8 12h8M12 8v8",
  Refund: "M8 5L3 10l5 5M3 10h11a6 6 0 010 12",
  Dashboard:
    "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  "Sourcing catalogue": "M21 8l-9-5-9 5 9 5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5",
  Sourcing: "M21 8l-9-5-9 5 9 5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5",
  "Dropship catalogue": "M3 12h11M10 7l5 5-5 5M14 4h5a2 2 0 012 2v12a2 2 0 01-2 2h-5",
  Dropship: "M3 12h11M10 7l5 5-5 5M14 4h5a2 2 0 012 2v12a2 2 0 01-2 2h-5",
  "Turnkey catalogue": "M3 21V9l9-6 9 6v12M9 21v-7h6v7",
  Turnkey: "M3 21V9l9-6 9 6v12M9 21v-7h6v7",
  Requests: "M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8zM14 3v5h5M9 13h6M9 17h4",
  Quotes: "M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8zM14 3v5h5M9 15l2 2 4-4",
  Orders: "M6 2l-2 5v13a2 2 0 002 2h12a2 2 0 002-2V7l-2-5zM4 7h16M15 11a3 3 0 01-6 0",
  "MOQ pools": "M3 20a6 6 0 0112 0M17 11a3 3 0 10-2-5.2M18 20a5 5 0 00-3-4.6",
  "My dropship store": "M3 7h18v13H3zM8 7V5a4 4 0 018 0v2M3 11h18",
  "My store": "M3 7h18v13H3zM8 7V5a4 4 0 018 0v2M3 11h18",
  "My stock (3PL)": "M3 21V9l9-5 9 5v12M7 13h10v8H7zM7 17h10",
  "My stock": "M3 21V9l9-5 9 5v12M7 13h10v8H7zM7 17h10",
  "My turnkey projects": "M3 4h18v16H3zM3 10h18M10 10v10M14 14h4",
  "My projects": "M3 4h18v16H3zM3 10h18M10 10v10M14 14h4",
  "Make My Brand":
    "M20.6 13.4L13 21a2 2 0 01-2.8 0l-7-7A2 2 0 012.6 12V5a2 2 0 012-2h7a2 2 0 011.4.6l7.6 7.6a2 2 0 010 2.8z",
  "My shipments": "M1 6h14v11H1zM15 9h4l3 3.5V17h-7z",
  "My sales channels": "M3 3h7v7H3zM14 14h7v7h-7zM10 6.5h2.5a1.5 1.5 0 011.5 1.5V14",
  Wallet: "M2.5 6h19v13h-19zM2.5 10h19",
  Invoices: "M6 2h9l4 4v16l-3-2-3 2-3-2-3 2zM9 9h7M9 13h7M9 17h4",
  Plan: "M12 2l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.1 6.1 20.2l1.2-6.6L2.5 9l6.6-.9z",
  Support: "M9.2 9a3 3 0 015.6 1c0 2-2.8 2.4-2.8 4M12 17.5h.01",
  "My channels": "M3 3h7v7H3zM14 14h7v7h-7zM10 6.5h2.5a1.5 1.5 0 011.5 1.5V14",
  "Visit China": "M3 12h18M12 3a15 15 0 010 18a15 15 0 010-18z",
  Settings: "M12 9a3 3 0 100 6 3 3 0 000-6z",
};

const CIRCLE: Record<string, [number, number, number]> = {
  "MOQ pools": [9, 8, 3.2],
  Support: [12, 12, 9],
  Settings: [12, 12, 9],
  "Visit China": [12, 12, 9],
};

export function Icon({
  name,
  size = 16,
  color = "currentColor",
}: {
  name: string;
  size?: number;
  color?: string;
}) {
  const d = P[name] ?? P.Dashboard;
  const c = CIRCLE[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flex: `0 0 ${size}px` }}
    >
      {c && <circle cx={c[0]} cy={c[1]} r={c[2]} />}
      <path d={d} />
    </svg>
  );
}
