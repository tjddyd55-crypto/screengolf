import { describe, expect, it } from "vitest";
import { auditSubject, formatAuditChange, sanitizeAuditMetadata, sanitizeAuditText } from "@/lib/audit-view";
import { movementLabel } from "@/lib/labels";
import { clientIpFromForwarded } from "@/lib/client-ip";
import { atKst, formatKstDateTime, parseKstInput } from "@/lib/kst";

describe("한국 시간 입력", () => {
  it("시간대 없는 모임 시각과 날짜를 한국 시간으로 저장한다", () => {
    const meeting = parseKstInput("2026-10-29T20:00");
    expect(meeting?.getTime()).toBe(atKst(2026, 10, 29, 20, 0).getTime());
    expect(formatKstDateTime(meeting!)).toContain("20:00");
    expect(formatKstDateTime(meeting!)).toContain("29");
    expect(parseKstInput("2026-10-18")?.getTime()).toBe(atKst(2026, 10, 18).getTime());
    expect(parseKstInput("2026-10-29T20:00:00+09:00")?.getTime()).toBe(atKst(2026, 10, 29, 20, 0).getTime());
    expect(parseKstInput("날짜 아님")).toBeNull();
  });
});

describe("프록시 주소", () => {
  it("전달된 목록의 마지막 주소를 쓰고 앞쪽 위조 값은 쓰지 않는다", () => {
    expect(clientIpFromForwarded("1.1.1.1, 2.2.2.2")).toBe("2.2.2.2");
    expect(clientIpFromForwarded("  spoofed , 203.0.113.8 ")).toBe("203.0.113.8");
    expect(clientIpFromForwarded("", "10.0.0.8")).toBe("10.0.0.8");
    expect(clientIpFromForwarded(null, null)).toBe("unknown");
  });
});

describe("감사 로그 표시", () => {
  it("전화번호는 가리고 비밀번호와 접속 주소는 숨긴다", () => {
    expect(sanitizeAuditText("회원 01012345678")).toBe("회원 010-****-5678");
    expect(sanitizeAuditText("postgresql://user:secret@db.internal:5432/app")).toBe("postgresql://***");
    expect(sanitizeAuditMetadata({ password: "secret", status: "ACTIVE", note: "01099998888" })).toEqual({
      password: "숨김",
      status: "ACTIVE",
      note: "010-****-8888",
    });
    expect(formatAuditChange({ status: { from: "ACTIVE", to: "SUSPENDED" } }, "USER_STATUS")).toBe("상태: 활성 → 정지");
    expect(formatAuditChange({ status: "ACTIVE" }, "CLUB_STATUS")).toBe("상태: 운영 중");
    expect(formatAuditChange({ password: "secret", unknownKey: "숨길값", delta: 2, note: "01099998888" })).toBe(
      "비밀값: 숨김 · 수량 변화: 2 · 메모: 010-****-8888",
    );
    expect(formatAuditChange({ status: { from: "PENDING", to: "ACTIVE" } }, "CLUB_APPLICATION")).toBe("상태: 접수 대기 → 승인");
    expect(auditSubject("Club", { clubName: "새벽모임" })).toBe("동호회 새벽모임");
    expect(auditSubject("Club", {}, "한강새벽")).toBe("동호회 한강새벽");
    expect(auditSubject("Club", { clubName: "01099998888" })).toBe("동호회 010-****-8888");
    expect(auditSubject("User", { clubName: "숨길이름" })).toBe("회원");
    expect(formatAuditChange({ status: "HOLD" }, "CLUB_APPLICATION")).toBe("상태: 보류");
    expect(formatAuditChange({ status: "REJECTED" }, "CLUB_APPLICATION")).toBe("상태: 거절");
    expect(movementLabel("INBOUND")).toBe("입고");
    expect(movementLabel("OUTBOUND")).toBe("출고");
    expect(movementLabel("BENEFIT_CLAIM")).toBe("혜택 사용");
    expect(movementLabel("INITIAL")).toBe("초기");
    expect(movementLabel("AUDIT")).toBe("실사");
    expect(movementLabel("ADJUSTMENT")).toBe("조정");
    expect(movementLabel("SOMETHING")).toBe("기타");
  });
});
