import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { MotionRoot } from "@/components/shared/motion-root";
import "./globals.css";

export const metadata: Metadata = {
  title: "agentgrade workbench",
  description: "Solo developer optimization workbench for AI coding sessions"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="bg-bg-primary text-text-primary antialiased">
        <MotionRoot>{children}</MotionRoot>
      </body>
    </html>
  );
}
