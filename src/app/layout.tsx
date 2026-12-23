import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Counterhand",
  description: "One inbox for WhatsApp, Instagram and Messenger. An assistant answers from your catalogue, and your team takes over when a person is needed.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f1f5" },
    { media: "(prefers-color-scheme: dark)", color: "#171019" },
  ],
};

/** Every page is rendered per request: the security policy allows only scripts with that request's nonce. */
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
