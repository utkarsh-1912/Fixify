import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import SafeStorage from "@/components/SafeStorage";
import TruncationNotice from "@/components/TruncationNotice";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata = {
  title: "FIXify - Tools for the FIX protocol",
  description: "High-performance log processor and diagnostics tools for the FIX protocol.",
};

// Runs before the first paint, so a dark theme never opens white. The same steps as applyGlobalSettings.
const APPLY_THEME = `try{var g=function(k,d){return localStorage.getItem('fixify-'+k)||d};document.body.classList.add('theme-'+g('theme','light'),'font-family-'+g('font-family','sans'));document.documentElement.style.setProperty('--font-scale',g('font-scale','1'))}catch(e){}`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className={`${geistSans.variable} ${geistMono.variable} antialiased min-h-screen bg-[var(--background)] text-[var(--foreground)] flex flex-col overflow-x-hidden transition-colors duration-200`}
      >
        <script dangerouslySetInnerHTML={{ __html: APPLY_THEME }} />
        <SafeStorage />
        <div className="ambient-glow" />
        <Navbar />
        <div className="flex-1 flex flex-col min-w-0">
          <main className="flex-1 p-2.5 lg:p-4 max-w-screen-2xl mx-auto w-full">
            <TruncationNotice />
            {children}
          </main>
          <Footer />
        </div>
      </body>
    </html>
  );
}
