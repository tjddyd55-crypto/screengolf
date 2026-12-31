import { RegisterWorker } from "@/components/register-worker";
import {headers} from "next/headers";
import type { Metadata } from "next";
import "@fontsource/noto-sans-kr/korean-400.css";
import "@fontsource/noto-sans-kr/korean-500.css";
import "@fontsource/noto-sans-kr/korean-700.css";
import "./globals.css";
import { STORE_NAME } from "@/lib/brand";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = {
  icons:{apple:"/membership-icon?size=192"},
  title: { default: STORE_NAME, template: `%s · ${STORE_NAME}` },
  description: `${STORE_NAME} 동호회 회원관리`,
  applicationName: STORE_NAME,
  openGraph: { title: STORE_NAME, description: `${STORE_NAME} 동호회 회원관리`, siteName: STORE_NAME },
};

// 화면은 세션과 매장 설정을 읽는다. 빌드 머신에서는 Railway DB에 닿지 않으므로
// 정적 생성을 하지 않는다. 자식 페이지가 이 값을 덮어쓰지 않으면 빌드가 DB를 호출하지 않는다.
export const dynamic = "force-dynamic";

export const viewport = { width: "device-width", viewportFit: "cover" as const, initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const display = (await headers()).get("x-pathname")?.startsWith("/store/");
  const testing = !display && (await getSettings().catch(() => null))?.operatingMode !== "live";
  return (
    <html lang="ko">
      <body className={display ? "store-screen" : undefined}>
        {testing ? (
          <p className="bg-brass px-4 py-2 text-center text-sm leading-6 text-white">
            테스트 운영 중입니다. 실제 서비스 오픈 전이며, 매장 안내용 화면입니다.
          </p>
        ) : null}
        {!display && <RegisterWorker />}
        {children}
      </body>
    </html>
  );
}
