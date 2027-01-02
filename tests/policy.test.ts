import { describe, expect, it } from "vitest";
import { isPhoneVerificationRequired, isTestSmsMode } from "@/lib/env";
import { isWeekdayEvening, isWeekend, kstDateString, atKst } from "@/lib/kst";
import { maskPhone } from "@/lib/phone";
import { rankScores } from "@/server/tournaments";
import { evaluateAligoAcceptance, isAligoTestModeOn, resolveAligoCredentials, verificationMessage } from "@/server/sms/aligo";

describe("테스트 문자 모드", () => {
  it("운영 환경에서는 SMS_MODE=test여도 테스트 인증을 허용하지 않는다", () => {
    expect(isTestSmsMode({ APP_ENV: "production", SMS_MODE: "test" })).toBe(false);
    expect(isTestSmsMode({ APP_ENV: "", SMS_MODE: "test" })).toBe(false);
    expect(isTestSmsMode({ APP_ENV: "development", SMS_MODE: "test" })).toBe(true);
    expect(isTestSmsMode({ APP_ENV: "development", SMS_MODE: "live" })).toBe(false);
    expect(isTestSmsMode({ APP_ENV: "foo", SMS_MODE: "test" })).toBe(false);
    expect(isTestSmsMode({ APP_ENV: "staging", SMS_MODE: "test" })).toBe(true);
  });

  it("운영 환경에서는 휴대폰 인증 생략 설정을 무시한다", () => {
    expect(isPhoneVerificationRequired({ APP_ENV: "production", SIGNUP_PHONE_VERIFICATION_REQUIRED: "false" })).toBe(true);
    expect(isPhoneVerificationRequired({ APP_ENV: "development", SIGNUP_PHONE_VERIFICATION_REQUIRED: "false" })).toBe(false);
    expect(isPhoneVerificationRequired({ APP_ENV: "", SIGNUP_PHONE_VERIFICATION_REQUIRED: "false" })).toBe(true);
  });
});

describe("알리고 요청 판정", () => {
  it("성공 건수와 메시지 아이디가 있을 때만 발송 성공으로 본다", () => {
    expect(evaluateAligoAcceptance({ result_code: "1", success_cnt: 1, msg_id: "99" }).accepted).toBe(true);
    expect(evaluateAligoAcceptance({ result_code: "1", success_cnt: 0, msg_id: "99" }).accepted).toBe(false);
    expect(evaluateAligoAcceptance({ result_code: "-101", success_cnt: 0, message: "실패" }).accepted).toBe(false);
  });

  it("발신번호는 숫자만 남기고 테스트 모드는 기본 Y다", () => {
    expect(resolveAligoCredentials({ ALIGO_USER_ID: "user", ALIGO_API_KEY: "key", ALIGO_SENDER: "02-1234-5678" }).sender).toBe("0212345678");
    expect(resolveAligoCredentials({ STORE_SMS_ALIGO_USER_ID: "store", STORE_SMS_ALIGO_API_KEY: "key", STORE_SMS_SENDER: "0212345678" }).ready).toBe(true);
    expect(isAligoTestModeOn({})).toBe(true);
    expect(isAligoTestModeOn({ ALIGO_TEST_MODE: "N" })).toBe(false);
    expect(verificationMessage("135790")).toBe("[일산 가자 24시 스크린 골프]\n인증번호는 [135790]입니다.\n3분 이내에 입력해주세요.");
  });
});

describe("방문 시간 구분", () => {
  it("평일 18시부터 23시 전을 평일 저녁으로 센다", () => {
    expect(isWeekdayEvening(5, 18)).toBe(true);
    expect(isWeekdayEvening(5, 23)).toBe(false);
    expect(isWeekdayEvening(6, 19)).toBe(false);
    expect(isWeekend(0)).toBe(true);
    expect(isWeekend(1)).toBe(false);
  });

  it("한국 날짜는 자정 전후를 서울 기준으로 자른다", () => {
    expect(kstDateString(atKst(2026, 10, 26, 0, 30))).toBe("2026-10-26");
    expect(kstDateString(new Date(atKst(2026, 10, 26, 0).getTime() - 60_000))).toBe("2026-10-25");
  });

  it("프로세스 시간대와 관계없이 UTC 자정은 서울 오전 9시다", async () => {
    const { formatKstDateTime, kstMonthKey } = await import("@/lib/kst");
    const utcMidnight = new Date("2026-12-31T00:00:00.000Z");
    expect(kstDateString(utcMidnight)).toBe("2026-12-31");
    expect(kstMonthKey(utcMidnight)).toBe("2026-12");
    expect(formatKstDateTime(utcMidnight)).toContain("09:00");
    const kstNewYear = new Date("2026-12-31T15:00:00.000Z");
    expect(kstDateString(kstNewYear)).toBe("2027-01-01");
    expect(kstMonthKey(kstNewYear)).toBe("2027-01");
  });
});

describe("순위와 전화번호 표시", () => {
  it("동점은 다음 순위를 건너뛰고 낮은 점수가 앞선다", () => {
    const ranked = rankScores(
      [
        { participantId: "a", displayName: "다은", score: 80 },
        { participantId: "b", displayName: "서연", score: 75 },
        { participantId: "c", displayName: "준호", score: 75 },
        { participantId: "d", displayName: "민수", score: 72 },
      ],
      "SHARED_RANK_SKIP",
    );
    expect(ranked.map((row) => row.rank)).toEqual([1, 2, 2, 4]);
  });

  it("회원 목록용 마스킹은 가운데 번호를 가린다", () => {
    expect(maskPhone("01011110002")).toBe("010-****-0002");
    expect(maskPhone("01011110002")).not.toContain("1111");
  });
});
