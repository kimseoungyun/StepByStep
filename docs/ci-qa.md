# CI 로컬 검증 기록

2026-12-14 기준 improve/gait-analysis의 1d038d23a74fd1635b0bdc06ca4bd76eb65ebda1 위에서 검증했다.
git hash-object 기준 워크플로는 aaa42328d3bdfc68e285566b7b716d8849947dd7,
브라우저 테스트는 d5e5510e82d5fe97c0c8facc1f7f59d6bf3578dc다.

PR 및 main push에서는 Node 24와 Python 3.12로 회귀 검사를 실행한다.
로컬 origin/HEAD는 main을 가리킨다. 워크플로는 MediaPipe 개편 브랜치의 테스트 파일이 필요하다.
이전 PoseNet 트리에 워크플로만 복사하면 실행할 수 없다.

| 상태 | 로컬 명령 또는 검사 | 관찰 결과 |
|---|---|---|
| PASS | node --test tests/gait.test.mjs tests/events.test.mjs | 20개 통과, 건너뜀 0개. 주기 운동과 정지·가림·짧은 표본 포함 |
| PASS | ./scripts/run.ps1 -Action check | Django check 문제 0개 |
| PASS | ./scripts/run.ps1 -Action test | Django test main 2개 통과. 홈과 기존 경로 리디렉션 확인 |
| PASS | python tests/browser_offline.py | 가상 카메라 2회 연결, 트랙 종료, 손상 WebM 거부, 시작 및 JSON 비활성화. 외부 요청과 페이지 오류 0건 |
| PASS | python tests/label_offline.py | 합성 WebM 추가·중복 억제·삭제·내보내기 |
| PASS | node --check (analyze.mjs, pose-worker.mjs), git diff --check | 각각 종료 코드 0 |
| PASS | PyYAML BaseLoader로 ci.yml 파싱 및 트리거 단언 | PR, main push, 수동 browser 기본값 false와 조건 확인 |
| FAIL | 실행한 검사 | 실패 없음 |
| SKIP/BLOCKED | tests/browser_smoke.py | 외부 MediaPipe JS·WASM·모델이 필요해 승인 전 실행 제외 |
| NOT_RUN | GitHub 호스팅 러너, 실기기, 실제 보행 정확도 | 로컬에서만 실행. 영상·모델 추론 검증은 별도 |

수정 후 실제 실행한 Django 명령은 python StepbyStep/manage.py check 및 python StepbyStep/manage.py test main이다. 표의 PowerShell 명령은 같은 작업을 호출한다.
공통 유지보수 기록의 Node 18개에 시간 역전과 구간 일치 통합 검사 2개를 추가했다. 공통 실험 20261214-233347-131의 프레임 선별 자료는 보행 평가에 사용하지 않았다.

로컬에서는 설치된 Python 3.12.14와 .runtime-packages의 Django 5.2.18 및 Playwright 1.64.1을 사용했다.
PowerShell에서 브라우저 검사를 재현할 때는 설치된 Chromium과 다음 환경을 사용한다.

~~~powershell
$env:PYTHONPATH = (Resolve-Path .runtime-packages).Path
& "$env:USERPROFILE/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe" tests/browser_offline.py
~~~

실제 Actions 실행 시 러너 준비에는 GitHub Actions와 PyPI 접근이 필요하다.
기본 브랜치에 워크플로가 등록된 뒤 수동 실행에서 browser를 선택하면
Playwright 1.64.1과 Chromium headless shell 및 시스템 의존성도 설치된다.
실행 전 프로젝트의 외부 설치 승인 규칙을 따른다. 이번 로컬 검증에서는 설치하지 않았다.
테스트는 임시 루프백 포트에서 서버를 시작하고 종료한다. 분석 시작 버튼을 누르지 않으며
페이지의 외부 요청을 차단하고 요청 시도도 실패로 처리한다.
