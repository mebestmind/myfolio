import type { Metadata, Viewport } from "next";
import "./globals.css";
import PwaBootstrap from "@/components/PwaBootstrap";

export const metadata: Metadata = {
  title: "마이폴리오 (MyFolio) | 내 주식투자 관리",
  description: "미래에셋·메리츠 다중 계좌 통합, 배당 계산기, 물타기 시뮬레이터, 시장 대시보드",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "마이폴리오",
    statusBarStyle: "default",
  },
  robots: {
    index: false,
    follow: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#11203F",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="min-h-screen bg-[#E8EEF6]">
        <div className="mx-auto min-h-screen max-w-[480px] bg-[#F2F5FA] shadow-xl relative pb-20">
          <PwaBootstrap />
          {children}
        </div>
      </body>
    </html>
  );
}
