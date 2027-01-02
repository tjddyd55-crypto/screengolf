# 문자 인증

회원가입과 로그인 재인증에 쓰는 문자는 이 저장소 안에서 독립적으로 구현했습니다. 보험CRM 저장소는 발송 형식만 읽었고, 패키지·API·데이터베이스를 공유하지 않습니다. 실제 API 키 값은 가져오지 않았습니다.

보험CRM(ONE FC) HTTP 게이트웨이에는 회원 인증 문자를 기본 연결하지 않습니다.

## 맞춘 동작

- 기본 공급자는 알리고 직접 호출입니다. 주소는 `https://apis.aligo.in/send/`.
- `AUTH_SMS_PROVIDER`가 비어 있거나 `aligo`이면 직접 발송합니다. `STORE_SMS_PROVIDER` 값을 따라가지 않습니다.
- 게이트웨이는 `AUTH_SMS_PROVIDER=ec2-aligo`(또는 `gateway`, `ec2`)로 **명시한 경우에만** 사용합니다. 기본값으로 보험CRM EC2 게이트웨이에 연결하지 않습니다.
- 본문은 `application/x-www-form-urlencoded` 이고 필드는 `key`, `user_id`, `sender`, `receiver`, `msg`, `msg_type`, `testmode_yn` 입니다.
- 인증정보는 `ALIGO_USER_ID`, `ALIGO_API_KEY`, `ALIGO_SENDER`를 먼저 보고, 비어 있으면 `STORE_SMS_ALIGO_USER_ID`, `STORE_SMS_ALIGO_API_KEY`, `STORE_SMS_SENDER`를 사용합니다.
- 회원 인증 발송은 `STORE_SMS_ENABLED`, `STORE_SMS_DRY_RUN`, `ENABLE_STORE_DISPATCH`에 종속되지 않습니다.
- 회원가입 인증은 `SIGNUP_SMS_ENABLED`(기본 켜짐), 로그인 인증은 `LOGIN_SMS_ENABLED`(기본 켜짐)로 따로 끕니다.
- `ALIGO_TEST_MODE` 기본값은 `Y`라서 `testmode_yn=Y` 입니다. 알리고 테스트 모드이며 실발송이 아닙니다.
- 알리고 테스트 모드 응답은 사용자에게 발송 성공으로 보여 주지 않습니다. 인증번호 입력 화면으로 넘기지 않습니다.
- 운영에서 실제 수신을 하려면 `ALIGO_TEST_MODE=N`이 필요합니다.
- 타임아웃 `SMS_SEND_TIMEOUT_MS` 기본 5000, 허용 3000~8000. 타임아웃 뒤에는 자동 재시도하지 않습니다.
- 성공은 `result_code > 0` 이고 `success_cnt > 0` 이며 `msg_id`가 있을 때입니다.
- 문자 문구는 아래와 같습니다.

```
[일산 가자 24시 스크린 골프]
인증번호는 [123456]입니다.
3분 이내에 입력해주세요.
```

- 코드는 서버가 만든 6자리 암호학적 난수, 유효 3분입니다. 새로 보내면 이전 미사용 코드는 무효가 됩니다.
- 재요청은 60초 간격, 시간당 5회, 10분 동안 성공 발송 3회입니다.
- 같은 IP는 분당 5회, 시간당 20회입니다.
- 틀린 입력 5회면 코드가 무효가 되고, 같은 번호와 IP는 300초 잠깁니다.
- 코드는 `AUTH_SECRET`으로 HMAC-SHA256 저장합니다. 평문으로는 저장하지 않습니다.
- 인증번호와 전체 전화번호는 로그에 남기지 않습니다.

## 오류 구분

서버 로그와 관리자 화면은 아래 원인을 구분합니다. 사용자 화면에는 내부 코드·키·IP를 보여 주지 않습니다.

- 알리고 인증정보 미설정
- 발신번호 미등록
- 허용 IP 오류
- 문자 잔액 부족
- 알리고 API 인증 실패
- 게이트웨이 연결 실패
- 통신 시간 초과
- 발송 횟수 제한
- 테스트 모드 활성화
- 실제 발송 성공 및 실패

알리고 공식 안내상 API 발송은 등록된 고정 IP에서만 됩니다. 미등록 IP는 발송되지 않습니다. `-101`은 키 오류와 IP 미등록이 같은 코드로 올 수 있어, 응답 `message`에 IP가 있으면 허용 IP 오류로 따로 기록합니다. Railway는 기본적으로 고정 egress IP가 없습니다.

## 이 서비스의 테스트 모드

`SMS_MODE=test` 이고 `APP_ENV`가 비어 있지 않으며 `production`이 아닐 때만 알리고를 호출하지 않습니다. 이때 6자리 `SMS_TEST_CODE`가 있으면 그 번호를 쓰고, 화면에도 그 번호를 보여 줍니다.

`APP_ENV=production`이면 `SMS_MODE=test`여도 테스트 번호를 받지 않고 화면에 보여 주지 않습니다. `SIGNUP_PHONE_VERIFICATION_REQUIRED=false`도 운영에서는 무시됩니다.

## 환경변수 이름

`APP_ENV`, `SMS_MODE`, `SMS_TEST_CODE`, `ALIGO_API_KEY`, `ALIGO_USER_ID`, `ALIGO_SENDER`, `STORE_SMS_ALIGO_API_KEY`, `STORE_SMS_ALIGO_USER_ID`, `STORE_SMS_SENDER`, `ALIGO_TEST_MODE`, `AUTH_SMS_PROVIDER`, `SIGNUP_SMS_ENABLED`, `LOGIN_SMS_ENABLED`, `SMS_SEND_TIMEOUT_MS`, `SIGNUP_PHONE_VERIFICATION_REQUIRED`, `AUTH_SECRET`

게이트웨이를 명시할 때만 `AUTH_SMS_GATEWAY_URL`, `AUTH_SMS_GATEWAY_TOKEN` 또는 기존 `STORE_SMS_GATEWAY_URL`, `STORE_SMS_GATEWAY_TOKEN`을 읽습니다.

## 아직 검증하지 않은 것

알리고 실계정으로 실제 단말기에 문자가 도착하는지는 확인하지 않았습니다. `ALIGO_TEST_MODE=Y` 또는 자격 증명이 비어 있는 동안에는 실발송을 하지 않습니다.
