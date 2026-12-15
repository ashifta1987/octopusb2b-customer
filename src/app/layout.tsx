import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Octopus B2B — Customer portal",
  description: "Global sourcing, simplified.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;800&family=Inter:opsz,wght@14..32,400..700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        {process.env.VERCEL_ENV === "preview" && (
          <aside className="bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-amber-950">
            Customer preview · Staging database · Test data only
          </aside>
        )}
        {children}
      </body>
    </html>
  );
}
