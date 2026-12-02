import type { Metadata } from "next";
import "./globals.css";
import Providers from "./providers";
import AppShell from "../components/AppShell";

export const metadata: Metadata = {
  title: {
    default: "Naro | QoreChain Bounties",
    template: "%s | Naro",
  },
  description:
    "Discover opportunities, complete tasks, and earn QOR rewards on QoreChain.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full" suppressHydrationWarning>
      <body className="min-h-full">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
