import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Credential Desk · Certificate management",
  description: "Manage student records and academic certificates in one secure workspace.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
