import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { THEME_COOKIE, toTheme } from "@/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: "Counterhand",
  description: "One inbox for WhatsApp, Instagram and Messenger. An assistant answers from your catalogue, and your team takes over when a person is needed.",
};

export const viewport: Viewport = { themeColor: "#231529" };

/** Every page is rendered per request: the security policy allows only scripts with that request's nonce. */
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: ReactNode }) {
  const theme = toTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en" data-theme={theme}>
      <body>{children}</body>
    </html>
  );
}
