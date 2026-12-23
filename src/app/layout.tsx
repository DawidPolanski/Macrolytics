import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Macrolytics",
  description: "Twój tygodniowy planer posiłków i makroskładników",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="pl"><body>{children}</body></html>;
}
