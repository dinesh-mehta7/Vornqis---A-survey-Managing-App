import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "VORNQIS", description: "Fieldwork dashboard and live respondent monitoring." };

// Sets the saved theme before first paint so there is no flash.
const THEME_BOOT = `try{var t=localStorage.getItem("surveyhub.theme");if(t==="light"||t==="black")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="black" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="min-h-screen overflow-x-hidden font-sans bg-background text-foreground antialiased">{children}</body>
    </html>
  );
}
