import type { Metadata, Viewport } from "next";
import { Noto_Sans, Geist, Google_Sans_Flex, Noto_Sans_Devanagari, Roboto_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

const ui = Google_Sans_Flex({ subsets: ['latin'], variable: '--font-ui-local' });
const hindi = Noto_Sans_Devanagari({ preload: false, variable: '--font-hindi' });
const mono = Roboto_Mono({ preload: false, variable: '--font-mono-local' });

const notoSans = Noto_Sans({
  subsets: ["latin"],
  preload: false,
  variable: '--font-noto-sans',
});

export const viewport: Viewport = {
  themeColor: "#10B981",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  title: "UdyamMitra - Business Management",
  description: "Comprehensive precision business management and accounting PWA.",
  applicationName: "UdyamMitra",
  icons: {
    icon: [
      { url: "/icon.png", sizes: "192x192", type: "image/png" },
      { url: "/favicon.png", sizes: "32x32", type: "image/png" },
    ],
    shortcut: "/favicon.png",
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "UdyamMitra",
  },
  formatDetection: {
    telephone: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={cn("font-sans", geist.variable, ui.variable, mono.variable, hindi.variable, notoSans.variable)}>
      <body className={`antialiased text-[#EAEAE6] selection:bg-[#33D17A] selection:text-[#062E1B] bg-[#111310] font-sans`}>
        <AuthProvider>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
