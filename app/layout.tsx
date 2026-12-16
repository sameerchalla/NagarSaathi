import type { Metadata } from "next";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: "NagarSaathi · Companion for Civic Change",
  description:
    "Municipal grievance redressal and contractor dispatch platform. Digitizing the civic complaint lifecycle from report to verified resolution.",
  icons: {
    icon: "/icon.svg",
    apple: "/apple-touch-icon.svg",
  },
  manifest: "/site.webmanifest",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background text-foreground antialiased selection:bg-teal-100 selection:text-teal-900">
        {children}
        <Toaster richColors position="bottom-right" />
      </body>
    </html>
  );
}
