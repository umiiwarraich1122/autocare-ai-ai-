import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import GlobalActivityOverlay from "@/components/layout/GlobalActivityOverlay";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "AutoCare AI | Intelligent Workshop Management",
    template: "%s | AutoCare AI",
  },
  description:
    "Manage workshop operations, vehicle inspections, repairs, inventory and customer service with AutoCare AI.",
  keywords: [
    "AutoCare AI",
    "Workshop Management",
    "Vehicle Inspection",
    "Automotive Software",
    "Workshop Automation",
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <GlobalActivityOverlay />
        {children}
      </body>
    </html>
  );
}