import type { Metadata } from "next";
import { Heebo } from "next/font/google";
import "./globals.css";

const heebo = Heebo({
  subsets: ["hebrew", "latin"],
  variable: "--font-body",
});

export const metadata: Metadata = {
  title: 'גמ"ח חסד חנה',
  description: 'ציוד לאירוע בגמ"ח חסד חנה, לעילוי נשמת חנה בת חיה שרה ז"ל',
  applicationName: 'גמ"ח חסד חנה',
  appleWebApp: {
    capable: true,
    title: "חסד חנה",
    statusBarStyle: "default",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl" className={heebo.variable}>
      <body>{children}</body>
    </html>
  );
}
