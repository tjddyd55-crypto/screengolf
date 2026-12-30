# 입구 PC 듀얼 모니터 실행 도구

이 도구는 Windows 입구 PC에서 전광판 창을 띄우는 실행 도구입니다.
스크립트는 전원 옵션, BIOS, 자동 로그인 같은 시스템 설정을 바꾸지 않습니다.

## 구성

- `config.json`: 전광판 주소, 모니터 순서, 브라우저
- `Start-EntranceDisplays.ps1`: 모니터 감지 후 화면 실행, 중복 실행 방지, 감시 재실행
- `Register-Autostart.ps1`: 로그인 시 자동 실행 등록
- `Unregister-Autostart.ps1`: 자동 실행 해제

## 설치

1. 이 폴더를 입구 PC의 고정 경로에 복사합니다. 예: `C:\GajaEntrance`
2. `config.json`의 `displayBaseUrl`을 실제 전광판 주소로 확인합니다.
3. 모니터 좌우가 바뀌면 `monitorOrder`를 `right-to-left`로 바꿉니다.
4. 동작만 확인:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\Start-EntranceDisplays.ps1 -DryRun
   ```
5. 실제 실행:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\Start-EntranceDisplays.ps1 -Watch
   ```
6. 로그인 자동 실행 등록:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\Register-Autostart.ps1
   ```

## 운영 기본값

- 모니터 1: `/store/monthly-ranking-display` (QR 화면은 관리자가 Scene을 적용한 뒤 표시)
- 모니터 2: `/store/monthly-ranking-display-2`

기존 URL은 그대로 유지됩니다. 운영 송출 내용은 전광판 관리자에서 바꿉니다.

## 복구

1. 창이 꺼지면 `-Watch`가 다시 실행합니다.
2. 수동 재실행: `Start-EntranceDisplays.ps1 -Watch`
3. 자동 실행 해제: `Unregister-Autostart.ps1`

## Windows / BIOS 안내 (직접 변경하지 않음)

아래는 매장에서 담당자가 확인할 안내입니다. 이 도구는 해당 설정을 적용하지 않습니다.

- Windows 절전/화면 끄기를 사용 안 함으로 둘지 검토
- 정전 후 자동 부팅이 필요하면 BIOS의 Restore on AC Power Loss 항목 확인
- 듀얼 모니터를 "확장"으로 두고, 복제 모드는 사용하지 않음
- 각 방 PC 자동 종료 프로그램과는 별개로 유지
