# 입구 PC 전광판 실행 안내

지금 매장에서는 입구 PC 브라우저로 전광판 주소 두 개를 열고, 각 모니터에서 전체 화면으로 띄웁니다.
화면 내용은 관리자 Scene 설정에서 바꿉니다. 이 도구는 그 수작업을 그대로 자동으로 반복합니다.

새 주소를 열 필요는 없습니다.

## PC가 여는 주소

기본 주소는 `config.json`의 `displayBaseUrl`입니다. 기본값은 운영 주소입니다.

- 모니터 1 (display-1): `https://screengolf-production.up.railway.app/store/monthly-ranking-display`
- 모니터 2 (display-2): `https://screengolf-production.up.railway.app/store/monthly-ranking-display-2`

관리자에서 모니터 1을 QR 화면으로, 모니터 2를 자동 순환으로 바꿔도 PC는 위 두 주소만 계속 열어 두면 됩니다.

## 처음 한 번만 하는 등록

QR 화면은 승인된 입구 PC에서만 보입니다.

1. 입구 PC에서 실제로 송출에 쓰는 키오스크 브라우저 프로필로 모니터 1 주소를 엽니다.
2. 화면에 나온 등록 코드를 확인합니다.
3. 관리자에서 `전광판 장비 상태`로 들어가 관리자 비밀번호를 입력합니다.
4. 입구 PC에 나온 등록 코드를 입력하고 전광판을 선택한 뒤 승인합니다.
5. 같은 입구 PC 브라우저가 승인을 자동으로 확인하고 QR로 바뀌면 등록이 끝난 것입니다.
6. 재등록이 필요하면 기존 인증을 폐기한 뒤, 입구 PC의 새 코드를 다시 입력합니다.

등록은 다른 브라우저나 시크릿 창이 아니라, 입구 PC에서 계속 켜 둘 바로 그 브라우저 프로필에서 해야 합니다.
승인 쿠키는 그 프로필에만 저장됩니다. 이후에는 브라우저나 PC를 다시 켜도 다시 로그인할 필요가 없습니다.
다른 컴퓨터에서 같은 주소를 열면 QR이 나오지 않습니다.
대기 요청이 많아 코드가 안 나오면 관리자 화면에서 대기 요청을 삭제한 뒤, 입구 화면이 자동으로 다시 시도합니다.

## 수동으로 켜는 방법

런처가 없어도 지금처럼 하면 됩니다.

1. 브라우저에서 모니터 1 주소를 엽니다.
2. 창을 1번 모니터로 옮긴 뒤 `F11`을 눌러 전체 화면으로 만듭니다.
3. 새 창에서 모니터 2 주소를 엽니다.
4. 창을 2번 모니터로 옮긴 뒤 `F11`을 눌러 전체 화면으로 만듭니다.

## 런처로 켜는 방법

1. 이 폴더를 입구 PC에 복사합니다. 예: `C:\GajaEntrance`
2. `config.json`의 `displayBaseUrl`이 운영 주소인지 확인합니다.
3. 모니터 좌우가 바뀌면 `monitorOrder`를 `right-to-left`로 바꿉니다.
4. 동작만 확인합니다.
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\Start-EntranceDisplays.ps1 -DryRun
   ```
5. 실제로 두 모니터에 전체 화면으로 띄웁니다.
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\Start-EntranceDisplays.ps1 -Watch
   ```
6. Windows 로그인 때 자동으로 켜지게 하려면 아래를 실행합니다.
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\Register-Autostart.ps1
   ```

자동 실행을 끄려면 `Unregister-Autostart.ps1`을 실행합니다.

## 창이 꺼졌을 때

- `-Watch`로 실행 중이면 꺼진 창을 다시 엽니다.
- 바로 다시 켜려면 `Start-EntranceDisplays.ps1 -Watch`를 다시 실행합니다.
- 급하면 위의 수동 방법으로 두 주소를 열고 `F11`을 누르면 됩니다.

## 이 도구가 바꾸지 않는 것

전원 옵션, BIOS, 자동 로그인은 바꾸지 않습니다. 아래는 매장에서 직접 확인할 안내입니다.

- Windows 절전 모드와 화면 끄기를 사용하지 않을지 검토
- 정전 후 자동으로 켜져야 하면 BIOS의 Restore on AC Power Loss 확인
- 듀얼 모니터는 복제가 아니라 확장으로 사용
- 각 방 PC 자동 종료 프로그램과는 별개로 유지
