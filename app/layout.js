import { Anton, Barlow_Condensed, Cormorant_Garamond } from "next/font/google";
import "./globals.css";

// next/font downloads these at build time and serves them from your own domain.
const serif = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});
const sans = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  style: ["normal", "italic"],
  variable: "--font-sans",
  display: "swap",
});
const impact = Anton({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-impact",
  display: "swap",
});

export const metadata = {
  title: "THE DOOM PROTOCOL",
  description: "Enter the domain of Doom. An immersive conversation with Victor von Doom.",
  robots: { index: false, follow: false },
};

export const viewport = {
  themeColor: "#090c0b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable} ${impact.variable}`}>
      <body>{children}</body>
    </html>
  );
}
