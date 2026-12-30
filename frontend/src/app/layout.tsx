import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "마이폴리오 (MyFolio) | 내 주식투자 관리",
  description: "미래에셋·메리츠 다중 계좌 통합, 배당 계산기, 물타기 시뮬레이터, 시장 대시보드",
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
          {children}
        </div>
      </body>
    </html>
  );
}
