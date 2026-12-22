# MiNo (Mindmap & Notes)

마인드맵과 문서를 함께 쓰는 노트 서비스. 포트폴리오용으로 공개 운영 중이다.

- 서비스 주소: https://mino-note.web.app
- 구성: Vite, React, TypeScript, BlockNote, Firebase(Authentication, Firestore, Hosting), Sentry
- Firebase 프로젝트: `treelog-369a6` (삭제 금지)

## 명령

| 명령 | 하는 일 |
|---|---|
| `npx tsc -b --noEmit` | 타입 검사 |
| `npx vitest run` | 자동화 테스트 전체 |
| `npm run deploy` | 연락처 확인, 타입 검사, 테스트, 빌드, 배포를 차례로 실행. 하나라도 실패하면 멈춘다 |

## 가장 중요한 기준: 이용자 데이터를 잃지 않는다

- 저장, 동기화, 삭제, 가져오기, 탈퇴를 고칠 때는 "이 변경으로 작성한 내용이 사라질 수 있는가"를 먼저 따진다.
- 기존 데이터를 덮어쓰는 방식 대신 사본으로 남기는 방식을 택한다.
- 5184 포트와 실제 계정 데이터로 시험하지 않는다. 화면 확인은 5185(시험용) 또는 5187(로그인 전 화면)에서 한다.

## 동작을 바꿀 때의 순서

1. 코드를 고치기 전에 영향 범위를 먼저 설명한다. 어떤 기능과 파일이 걸리는지, 데이터에 어떤 위험이 있는지.
2. 확인할 상황을 먼저 정한다. 정상 흐름 외에 연결 끊김, 실패 후 재시도, 새로고침, 두 기기 동시 수정, 실행 취소를 빠뜨리지 않는다.
3. 그 상황을 테스트로 먼저 쓰고, 실패하는 것을 확인한 뒤 구현한다.
4. 타입 검사와 테스트 전체를 돌린다. 고친 부분의 테스트만 돌리고 끝내지 않는다.
5. 화면이 바뀌면 5185 또는 5187에서 직접 확인한다.
6. 아래 "함께 고칠 곳"을 확인한다.

## 정책이 바뀌면 함께 고칠 곳

보관 기간, 용량 한도, 삭제 방식, 수집 항목 같은 정책이 바뀌면 코드만 고치고 끝내지 않는다. 같은 내용이 아래에도 적혀 있다.

- `src/components/PolicyPage.tsx`: 이용약관, 개인정보 처리방침. 내용이 바뀌면 `TERMS_VERSION`(`src/config.ts`) 또는 `PRIVACY_VERSION`도 올린다.
- `src/model/notices.tsx`: 공지사항
- `src/model/sample.ts`: 사용법 안내 문서
- 화면 안내 문구: `WithdrawModal`, `GuestCautionModal`, `ConflictsModal`, `GuestNotesModal`, `AccountMenu`
- `scripts/cleanup-history.mjs`, `scripts/cleanupPlan.mjs`: 정기 정리 작업의 보관 기준
- `firestore.rules`: 저장 경로가 바뀔 때

바꾼 값(예: "30일")을 저장소 전체에서 검색해서 남은 곳이 없는지 확인한다.

## 보고할 때

- 확인한 것과 확인하지 못한 것을 나눠서 말한다.
- 자동화 테스트는 Firestore를 메모리에 흉내 낸 것이다. 실제 Firestore에서 확인하지 않은 동작을 "검증 완료"라고 하지 않는다.
- 테스트가 실패했으면 실패했다고 출력과 함께 알린다.

## 화면 문구

- 평범한 서비스 말투, "~입니다"체로 쓴다. 감성적인 표현이나 반말은 쓰지 않는다.
- 요청받은 것만 작게 바꾼다. 묻지 않은 스타일(서체, 색 등)은 건드리지 않는다.
- `src/styles.css`는 자동 정렬 도구로 다시 정렬하지 않는다.

## 커밋과 배포

- 커밋, GitHub에 올리기, 배포는 사용자가 말할 때만 한다.
- 커밋 메시지는 `feat:`, `fix:`, `test:`, `chore:`, `style:` 머리말에 한국어 설명을 붙인다.
- 지난 커밋 기록은 고쳐 쓰지 않는다.
- `.env.local`, `service-account.local.json` 같은 비밀 값 파일은 커밋하지 않는다. 키와 토큰은 대화에 붙여 넣지 않고 사용자가 직접 파일이나 GitHub Secrets에 넣는다.
