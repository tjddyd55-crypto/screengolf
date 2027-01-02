"use client";

import { useEffect, useState } from "react";

type RecentRow = {
  id: string;
  phoneMasked: string;
  purpose: string;
  deliveryStatus: string;
  failureLabel: string;
  createdAt: string;
};

type StatusData = {
  aligoConnected: boolean;
  apiKeyConfigured: boolean;
  userIdConfigured: boolean;
  senderConfigured: boolean;
  usedStoreFallback: boolean;
  transport: string;
  gatewayConfigured: boolean;
  aligoTestMode: boolean;
  localTestMode: boolean;
  signupSmsEnabled: boolean;
  loginSmsEnabled: boolean;
  recent: RecentRow[];
};

export function AuthSmsStatusPanel() {
  const [status, setStatus] = useState<StatusData | null>(null);
  const [remainText, setRemainText] = useState("아직 조회하지 않음");
  const [phone, setPhone] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    void fetch("/api/admin/auth-sms/status")
      .then((res) => res.json())
      .then((json: { success?: boolean; data?: StatusData }) => {
        if (json.success && json.data) setStatus(json.data);
        else setNotice("문자 상태를 불러오지 못했습니다.");
      })
      .catch(() => setNotice("문자 상태를 불러오지 못했습니다."));
    return undefined;
  }, []);

  async function queryRemain() {
    const res = await fetch("/api/admin/auth-sms/remain", { method: "POST" });
    const json = (await res.json()) as { success?: boolean; data?: { smsCount: number }; error?: string };
    if (!json.success || !json.data) {
      setRemainText(json.error ?? "잔여 건수를 조회하지 못했습니다.");
      return;
    }
    setRemainText(`단문 ${json.data.smsCount}건`);
  }

  async function sendTest() {
    const res = await fetch("/api/admin/auth-sms/test-send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, confirmed }),
    });
    const json = (await res.json()) as { success?: boolean; error?: string };
    setNotice(json.success ? "테스트 문자를 접수했습니다." : (json.error ?? "테스트 발송에 실패했습니다."));
  }

  if (!status) {
    return (
      <section className="rounded-3xl bg-white p-4">
        {notice || "문자 상태를 불러오는 중입니다."}
      </section>
    );
  }

  return (
    <section className="space-y-3 rounded-3xl bg-white p-4 text-base leading-7" data-testid="auth-sms-status">
      <h2 className="text-lg font-bold">회원 인증 문자 상태</h2>
      {status.aligoTestMode ? (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm" data-testid="auth-sms-testmode-warning">
          테스트 모드로 실제 문자 미발송. 알리고 테스트 모드가 켜져 있으면 인증번호 입력 화면으로 넘어가지 않습니다.
        </p>
      ) : null}
      <p>알리고 연결 {status.aligoConnected ? "준비됨" : "아직 연결되지 않음"}</p>
      <p>API 키 {status.apiKeyConfigured ? "설정됨" : "미설정"} · 사용자 ID {status.userIdConfigured ? "설정됨" : "미설정"}</p>
      <p>발신번호 {status.senderConfigured ? "설정됨" : "미설정"}</p>
      <p>계정 출처 {status.usedStoreFallback ? "매장 문자 계정 사용" : "회원 인증 전용 계정"}</p>
      <p>발송 경로 {status.transport === "gateway" ? "명시된 게이트웨이" : "알리고 직접 발송"}</p>
      <p>실제 발송 모드 {status.aligoTestMode || status.localTestMode ? "테스트 모드" : "실제 발송"}</p>
      <p>회원가입 인증 문자 {status.signupSmsEnabled ? "활성화" : "비활성화"}</p>
      <p>로그인 인증 문자 {status.loginSmsEnabled ? "활성화" : "비활성화"}</p>
      <p>매장 문자 DRY_RUN·ENABLED는 회원 인증에 적용되지 않습니다.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="min-h-11 rounded-2xl border border-line px-4" onClick={() => void queryRemain()}>
          잔여 건수 조회
        </button>
        <span>{remainText}</span>
      </div>
      <div className="space-y-2">
        <label className="block">
          테스트 수신번호
          <input className="mt-1 min-h-11 w-full rounded-2xl border border-line px-3" value={phone} onChange={(event) => setPhone(event.target.value)} />
        </label>
        <label className="flex gap-2 text-sm">
          <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          입력한 번호로만 테스트 문자를 보냅니다
        </label>
        <button type="button" className="min-h-11 rounded-2xl bg-pine px-4 text-white" onClick={() => void sendTest()}>
          관리자 테스트 문자 발송
        </button>
      </div>
      {notice ? <p role="status">{notice}</p> : null}
      <div>
        <h3 className="font-semibold">최근 인증 문자</h3>
        <ul className="mt-2 space-y-1 text-sm">
          {status.recent.map((row) => (
            <li key={row.id}>
              {row.createdAt} · {row.purpose} · {row.phoneMasked} · {row.deliveryStatus} · {row.failureLabel}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
