import type { Metadata } from "next";
import { Space_Grotesk } from "next/font/google";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { MotionRoot } from "@/components/shared/motion-root";
import "./globals.css";

export const metadata: Metadata = {
  title: "agentgrade workbench",
  description: "The Agent Workbench"
};

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap"
});

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} ${spaceGrotesk.variable}`}>
      <body className="bg-bg-primary text-text-primary antialiased">
        <MotionRoot>{children}</MotionRoot>
      </body>
    </html>
  );
}
