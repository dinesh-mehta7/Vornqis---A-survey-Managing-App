import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "VORNQIS", description: "Fieldwork dashboard and live respondent monitoring." };

// Sets the saved theme before first paint so there is no flash.
const THEME_BOOT = `try{var t=localStorage.getItem("surveyhub.theme");if(t==="light"||t==="black")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&family=Cormorant+Garamond:wght@500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body className="min-h-screen overflow-x-hidden font-sans bg-background text-foreground antialiased">{children}</body>
    </html>
  );
}
