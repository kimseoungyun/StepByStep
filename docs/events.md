# 착지 후보 비교와 로컬 평가

2026-12-14 · 기준 1d038d23a74fd1635b0bdc06ca4bd76eb65ebda1 + 로컬 변경 · 계산 버전 2d-descriptive-2

고정 측면 카메라에서 한 방향으로 걷는 조건을 가정한다. JSON samples와 CSV에는 골반 중심 x 및 몸통 길이(각각 영상 폭 대비), 좌우 뒤꿈치·발끝 y(골반 대비, 몸통 길이 단위)가 추가된다. JSON comparison에는 두 방식의 이벤트 시간 t, 좌우 side, 확인 시각 confirmed(초), 분석 구간 window, 보류 사유 reasons가 들어간다.

최장 연속 구간을 선택한다. 0.3초 초과 공백이나 필수 관절 미검출에서 나누며 3초 미만, 전체 표본 절반 미만, 순이동 0.5몸통 미만 또는 진행 중 0.4몸통 초과 역행이면 보류한다. 기존 교차는 발목 차이가 ±0.12몸통 경계를 번갈아 넘는 시각이다. 새 방식은 발 지점이 70% 이상 보이면 가림별로 나누고 3점 중앙값을 적용한다. 앞선 발의 뒤꿈치와 발끝이 최근 0.32초 안에 각각 0.065와 0.035몸통 이상 내려오고 뒤꿈치 변화가 다음 표본에서 0.025 × min(1, 30 × 표본 간격(초)) 이하이면 후보로 삼는다. 같은 발은 0.35초 간격을 둔다. 2회 미만, 동일 발 연속, 0.25초 미만 교대는 보류한다. 임계값은 실험용이다. 러닝머신, 카메라 이동, 좌우 관절 오인에 취약하다. 화면의 분당 걸음은 계속 교차 기반이다.

화면과 계산 모두 유한한 화면 내 좌표와 0.6 이상 1 이하의 가시성을 요구한다. 뒤꿈치나 발끝만 누락되면 해당 값만 null이다. 통계는 0 이상 유한한 시각을 마지막 채택 시각보다 클 때만 사용한다. 평가 CLI는 원본 순서 오류를 거부한다. 골반 좌표가 있는 새 표본에서는 분당 걸음도 비교 구간의 교차만 사용한다. 같은 길이의 구간은 먼저 나온 쪽을 선택한다.

## 다음 실험

1. 동의와 권한을 확인한 측면 영상만 사용한다. 로컬 local-evaluation 폴더에 분석 JSON과 라벨을 보관한다. 기존 버전에는 발 정보가 없어 재분석이 필요하다. 외부 모델이나 데이터 반입 전 승인을 받는다.
2. scripts/label.html을 로컬 브라우저에서 열고 검토자 두 명이 독립적으로 발이 처음 닿는 시각을 피촬영자 좌우 기준으로 기록한다. FPS 이동은 근사치이며 가변 프레임 영상은 별도 확인한다. 각 파일을 따로 저장하고 불일치를 검토해 합의한 배열을 labels.json으로 둔다. 예시는 [{"t":0.5,"side":"left"}]이다. 자동 예측으로 기준값을 대체하지 않는다.
3. local-evaluation/manifest.json에 아래 형식의 배열을 작성한다. 예시 해시는 실제 영상 SHA-256으로 교체한다. 방향은 영상 오른쪽 1, 왼쪽 -1이다. 동일 인물은 한 split에만 둔다. 제외 영상도 메타데이터와 exclusion 사유를 남긴다. 보고서와 라벨의 동일 영상 여부, 실제 권한과 합의는 검토자가 확인한다. 라벨 범위는 파일 시작부터 마지막 분석 표본까지다.

~~~json
[{"subject_id":"p01","session_id":"s01","video_hash":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","fps":30,"width":1280,"height":720,"direction":1,"condition":"side","model":"MediaPipe Lite v1","split":"test","consent":true,"rights":true,"label_source":"manual","reviewers":["r1","r2"],"consensus":true,"labels_file":"labels.json","report":"report.json"}]
~~~

~~~powershell
node scripts/evaluate.mjs local-evaluation/manifest.json > local-evaluation/scores.json
~~~

split 및 촬영 조건별로 같은 쪽 ±100ms 이내 시간순 일대일 매칭을 한다. 전체 라벨을 사용하므로 선택 구간 밖의 누락도 FN이다. contact와 crossing은 공동 판정 영상, crossingAll은 착지 보류 영상까지 교차 측정 가능 시 포함한다. coverage 분모에는 제외와 보류도 들어간다. F1은 이벤트 합산, countMAE는 영상당 개수 절대오차 평균, timingBiasMs는 일치한 예측 시각에서 기준 시각을 뺀 평균이다. confirmationMs는 표본상 확인 대기 시간이며 추론·화면 표시 지연은 별도다. 평가 불가 평균은 null이다.

## 로컬 QA

최종 git hash-object 값은 gait.mjs 5aec2d88d9c5facb7d9fbb71f52453c095d3a22e, events.mjs 18e83d5a2214c38a5fa503f02471185df778da54, evaluate.mjs 7cce32c07cde3f949425bae6d3af0a1ce27e0c1a이다. [통합 검사 기록](ci-qa.md) 참조.

- PASS  node --test tests/gait.test.mjs tests/events.test.mjs 20/20. 합성 20fps 한 건에서 착지 TP 9, F1 1, 개수 MAE 0, 확인 대기 100ms. 교차 TP 0, F1 0, 개수 MAE 1. 합성 위상에 따른 차이다. 반전·결측·제자리·가림·중복·분할 누수·잘못된 라벨도 검사했다.
- PASS  ./scripts/run.ps1 -Action check 및 -Action test. 문제 0개, 2/2 통과.
- PASS  python tests/browser_offline.py 및 python tests/label_offline.py. docs/ci-qa.md의 설치된 런타임으로 가상 장치 재연결·해제, 손상 파일, 합성 WebM 라벨 추가·중복 방지·삭제·저장을 확인했다.
- FAIL  실행한 검사 중 실패 없음.
- SKIP/BLOCKED  외부 모델 재실행 및 동의·권한·기준값이 확인된 보행 자료 평가. 신규 다운로드 없음.
- NOT_RUN  원격 CI, 실기기와 실제 보행 정확도, 기준 장비 각도 비교, 학습 모델 비교. 합성 결과로 실제 우열을 판정하지 않는다.
