# 문자 인증

회원가입과 로그인 재인증에 쓰는 문자는 이 저장소 안에서 독립적으로 구현했습니다. 보험CRM 저장소는 발송 형식만 읽었고, 패키지·API·데이터베이스를 공유하지 않습니다. 실제 API 키 값은 가져오지 않았습니다.

보험CRM 저장소 `https://github.com/tjddyd55-crypto/insurance` 는 읽기 전용으로 확인했습니다. 접근 불가가 아닙니다.

## 맞춘 동작

- 공급자는 알리고 직접 호출입니다. 주소는 `https://apis.aligo.in/send/`.
- 본문은 `application/x-www-form-urlencoded` 이고 필드는 `key`, `user_id`, `sender`, `receiver`, `msg`, `testmode_yn` 입니다.
- 환경변수는 `ALIGO_USER_ID`, `ALIGO_API_KEY`, `ALIGO_SENDER` 입니다. 발신번호는 숫자만 남깁니다.
- `ALIGO_TEST_MODE` 기본값은 `Y`라서 `testmode_yn=Y` 입니다. 알리고 테스트 모드이며 실발송이 아닙니다.
- `AUTH_SMS_PROVIDER` 기본값은 `aligo` 입니다. 다른 값은 거절합니다.
- 타임아웃 `SMS_SEND_TIMEOUT_MS` 기본 5000, 허용 3000~8000.
- 성공은 `result_code > 0` 이고 `success_cnt > 0` 이며 `msg_id`가 있을 때입니다. 실패하면 400ms 뒤 한 번 재시도합니다.
- 공개 실패 문구는 "일시적으로 인증이 지연되고 있습니다. 잠시 후 다시 시도해주세요."
- 문자 문구는 `[인증번호] {코드} (3분 이내 입력해주세요)`.
- 코드는 6자리, 유효 3분입니다. 새로 보내면 이전 미사용 코드는 무효가 됩니다.
- 재요청은 60초 간격, 시간당 5회, 10분 동안 성공 발송 3회입니다.
- 같은 IP는 분당 5회, 시간당 20회입니다.
- 틀린 입력 5회면 코드가 무효가 되고, 같은 번호와 IP는 300초 잠깁니다.
- 코드는 `AUTH_SECRET`으로 HMAC-SHA256 저장합니다. 평문으로는 저장하지 않습니다.

보험CRM의 HTTP 게이트웨이, `ALLOW_DEV_SIGNUP_PHONE_BYPASS`, 운영 환경에서 코드를 응답에 넣는 디버그 설정은 가져오지 않았습니다. 이 서비스가 보험CRM 인프라를 호출하지 않게 하기 위해서입니다.

## 이 서비스의 테스트 모드

`SMS_MODE=test` 이고 `APP_ENV`가 비어 있지 않으며 `production`이 아닐 때만 알리고를 호출하지 않습니다. 이때 6자리 `SMS_TEST_CODE`가 있으면 그 번호를 쓰고, 화면에도 그 번호를 보여 줍니다.

`APP_ENV=production`이면 `SMS_MODE=test`여도 테스트 번호를 받지 않고 화면에 보여 주지 않습니다. `SIGNUP_PHONE_VERIFICATION_REQUIRED=false`도 운영에서는 무시됩니다.

## 환경변수 이름

`APP_ENV`, `SMS_MODE`, `SMS_TEST_CODE`, `ALIGO_API_KEY`, `ALIGO_USER_ID`, `ALIGO_SENDER`, `ALIGO_TEST_MODE`, `AUTH_SMS_PROVIDER`, `SMS_SEND_TIMEOUT_MS`, `SIGNUP_PHONE_VERIFICATION_REQUIRED`, `AUTH_SECRET`

## 아직 검증하지 않은 것

알리고 실계정으로 실제 단말기에 문자가 도착하는지는 확인하지 않았습니다. `ALIGO_TEST_MODE=Y` 또는 자격 증명이 비어 있는 동안에는 실발송을 하지 않습니다.
