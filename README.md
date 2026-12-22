# MiNo (Mindmap & Notes)

마인드맵과 문서 기능을 결합한 정보 구조화 및 기록 서비스입니다.

**서비스 주소**: https://mino-note.web.app (로그인 없이 이용할 수 있습니다)

![마인드맵과 문서를 나란히 연 화면](docs/screenshot.webp)

## 프로젝트 배경

문서 중심의 노트는 개념 간의 관계와 전체 구조를 파악하기 어렵고, 마인드맵은 세부 내용을 기록하고 관리하기에 불편했습니다. 이를 개선하기 위해 마인드맵과 문서를 하나의 작업 공간에서 함께 활용할 수 있는 서비스를 기획했습니다.

개인 학습용으로 시작해 직접 사용하면서 개선한 뒤, 누구나 이용할 수 있도록 공개했습니다.

## 주요 기능

- **마인드맵**: 계층형 항목 관리, 드래그 앤 드롭 이동, 마인드맵·목록 보기 전환
- **문서**: 항목별 문서 연결, 마인드맵과 문서 동시 편집, 표·체크리스트·수식·파일 첨부
- **데이터 관리**: 자동 저장, 기기 간 동기화, 충돌 기록 복원, 백업 파일 내보내기 및 가져오기

## 기술 스택

| 구분 | 기술 |
|---|---|
| 프론트엔드 | React, TypeScript, Vite, BlockNote, KaTeX |
| 인증 및 데이터 저장 | Firebase Authentication, Cloud Firestore, IndexedDB |
| 배포 및 운영 | Firebase Hosting, GitHub Actions, Sentry |
| 테스트 | Vitest |

## 구조

별도의 백엔드 서버 없이 Firebase를 활용합니다.

- 변경 내용을 브라우저의 IndexedDB에 먼저 저장하고, 로그인한 경우 Cloud Firestore와 동기화합니다.
- 동기화 충돌로 반영되지 않은 데이터는 충돌 기록으로 보관하며, 사본으로 복원할 수 있습니다.
- Firestore Security Rules로 본인 계정의 데이터만 접근할 수 있도록 제한합니다.
- 만료된 충돌 기록은 이용자 접속 시와 매일 정기 작업(GitHub Actions)으로 정리합니다.

## 실행 방법

```bash
npm install
npm run dev    # http://localhost:5184
npm test       # 자동화 테스트
```

환경 변수 없이 실행하면 데이터를 브라우저에만 저장합니다. 로그인과 동기화를 사용하려면 `.env.example`을 `.env.local`로 복사한 뒤 Firebase 설정 값을 입력합니다.

## 개발 방식

기획, 정책 정의, 화면 설계와 기능 검증은 직접 수행하고, 기술 구조 설계와 코드·자동화 테스트 작성에는 Claude Code를 활용했습니다.
