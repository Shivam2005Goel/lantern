import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SwRegister } from "@/components/sw-register";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Lantern · Delhi Winter Night Shelters",
  description: "Live bed board for Delhi's winter night shelters",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#060911",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // Dark by default: caretakers and volunteers use this outdoors at night.
    // suppressHydrationWarning: the inline script may add "night-red" before React hydrates.
    <html
      lang="en"
      suppressHydrationWarning
      className={`dark ${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{localStorage.getItem("lantern.redlight")==="1"&&document.documentElement.classList.add("night-red")}catch(e){}` }} />
      </head>
      <body className="relative min-h-full flex flex-col overflow-x-hidden bg-background text-foreground">
        {/* Atmospheric nocturnal beacon backdrop */}
        <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
          <div className="lantern-grid-bg absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_at_top,black_35%,transparent_80%)]" />
          <div className="lantern-snow absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" />
          <div className="absolute -top-40 left-1/2 h-[420px] w-[780px] -translate-x-1/2 rounded-full bg-amber-500/10 blur-[130px]" />
          <div className="lantern-drift absolute top-1/3 -right-32 h-[360px] w-[360px] rounded-full bg-sky-500/8 blur-[120px]" />
          <div className="lantern-drift absolute -bottom-32 -left-24 h-[340px] w-[340px] rounded-full bg-emerald-500/7 blur-[120px] [animation-delay:-11s]" />
        </div>
        {children}
        <SwRegister />
        <div aria-hidden className="lantern-red-light" />
      </body>
    </html>
  );
}
