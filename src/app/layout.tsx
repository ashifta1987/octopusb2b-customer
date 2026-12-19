import {QualityObserver} from "@/components/QualityObserver";
import { Inter, Figtree } from "next/font/google";
import type { Metadata } from "next";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--portal-inter" });
const figtree = Figtree({ subsets: ["latin"], display: "swap", variable: "--portal-figtree", preload: false });

export const metadata: Metadata = {
  robots:{index:false,follow:false},
  title: "Octopus B2B — Customer portal",
  description: "Global sourcing, simplified.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${figtree.variable}`}>
      <body>
        {process.env.VERCEL_ENV === "preview" && (
          <aside className="bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-amber-950">
            Customer preview · Staging database · Test data only
          </aside>
        )}
        <QualityObserver/>
        {children}
      </body>
    </html>
  );
}
