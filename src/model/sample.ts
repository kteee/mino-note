import type { NodePriority, NodeStatus, Side, Topic, TreeNode } from "./tree";
import { createTopic } from "./tree";
import type { Group, Workspace } from "./workspace";

/** 로그인하지 않은 방문자에게 처음 보여 줄 예시 노트 */
export interface Notes {
  workspace: Workspace;
  docs: Record<string, unknown[]>;
}

interface Item {
  title: string;
  side?: Side;
  status?: NodeStatus;
  priority?: NodePriority;
  doc?: unknown[];
  items?: (Item | string)[];
}

const text = (value: string) => [{ type: "text", text: value, styles: {} }];
const p = (value: string) => ({ type: "paragraph", content: text(value) });
const h = (value: string) => ({ type: "heading", props: { level: 3 }, content: text(value) });
const h2 = (value: string) => ({ type: "heading", props: { level: 2 }, content: text(value) });
const li = (value: string) => ({ type: "bulletListItem", content: text(value) });
const check = (value: string, checked = false) => ({
  type: "checkListItem",
  props: { checked },
  content: text(value),
});
const code = (language: string, ...lines: string[]) => ({
  type: "codeBlock",
  props: { language },
  content: text(lines.join("\n")),
});
/** public/guide에 있는 사용법 사진 */
const photo = (file: string) => ({
  type: "image",
  props: { url: `${import.meta.env.BASE_URL}guide/${file}`, name: file, previewWidth: 640 },
});
const table = (...rows: string[][]) => ({
  type: "table",
  content: {
    type: "tableContent",
    headerRows: 1,
    rows: rows.map((cells) => ({
      cells: cells.map((value) => ({ type: "tableCell", content: text(value) })),
    })),
  },
});
/** 왼쪽 칸이 항목 이름인 정보 표. 오른쪽 칸은 넓게 잡는다. */
const infoTable = (...rows: [string, string][]) => ({
  type: "table",
  content: {
    type: "tableContent",
    columnWidths: [110, 450],
    headerCols: 1,
    rows: rows.map((cells) => ({
      cells: cells.map((value) => ({ type: "tableCell", content: text(value) })),
    })),
  },
});

/** 비용 표. 금액 칸은 오른쪽에 맞추고 마지막 합계 줄은 굵게 쓴다. */
const costTable = (...rows: string[][]) => ({
  type: "table",
  content: {
    type: "tableContent",
    headerRows: 1,
    rows: rows.map((cells, row) => ({
      cells: cells.map((value, col) => ({
        type: "tableCell",
        props: { textAlignment: col === 0 ? "left" : "right" },
        content: [
          { type: "text", text: value, styles: row === rows.length - 1 ? { bold: true } : {} },
        ],
      })),
    })),
  },
});

const PACKING = [
  h("필수품"),
  check("신분증"),
  check("운전면허증"),
  check("신용카드 및 현금"),
  check("항공권 및 숙소 예약 내역"),
  h("의류"),
  check("여벌 상의 및 하의"),
  check("속옷 및 양말"),
  check("잠옷"),
  check("가벼운 겉옷"),
  check("편한 운동화"),
  h("세면용품"),
  check("칫솔 및 치약"),
  check("스킨케어 제품"),
  check("선크림"),
  check("클렌징 제품"),
  h("전자기기"),
  check("휴대전화 충전기"),
  check("보조배터리"),
  check("이어폰"),
  h("출발 전 확인"),
  check("냉장고 음식 정리"),
  check("음식물 쓰레기 배출"),
  check("창문 및 가스밸브 확인"),
  check("항공편 출발 시간 확인"),
];

const TRIP: Item = {
  title: "제주도 여행 계획",
  items: [
    {
      title: "여행 일정",
      doc: [
        h2("제주도 2박 3일 여행 일정"),
        li("여행 인원: 2명"),
        li("여행 테마: 맛집, 자연, 휴식"),
        li("이동 수단: 렌터카"),
        h("1일차 — 제주 서쪽"),
        table(
          ["시간", "일정"],
          ["10:00", "제주공항 도착 및 렌터카 수령"],
          ["12:00", "고기국수로 점심 식사"],
          ["14:00", "애월 해안도로 드라이브"],
          ["16:00", "협재해수욕장 산책"],
          ["18:00", "숙소 체크인"],
          ["19:00", "흑돼지 저녁 식사"],
        ),
        h("2일차 — 제주 남쪽"),
        li("숙소에서 아침 식사"),
        li("오설록 티뮤지엄 방문"),
        li("중문 관광단지 산책"),
        li("서귀포 매일올레시장 방문"),
        li("숙소에서 휴식"),
        h("3일차 — 제주시"),
        li("숙소 체크아웃"),
        li("동문시장 방문 및 기념품 구매"),
        li("렌터카 반납"),
        li("제주공항 출발"),
        h("참고 사항"),
        li("마지막 날에는 항공편 출발 시간을 고려하여 여유 있게 이동하기"),
        li("야외 일정은 날씨에 따라 조정하기"),
        li("방문 예정 장소의 운영시간과 휴무일 미리 확인하기"),
      ],
    },
    "교통편",
    {
      title: "숙소",
      status: "done",
      doc: [
        infoTable(
          ["위치", "제주시 애월읍"],
          ["기간", "2박 3일, 2인"],
          ["체크인", "1일차 18:00"],
          ["체크아웃", "3일차 오전"],
          ["숙박비", "180,000원"],
        ),
        h("확인할 것"),
        check("예약 확인 문자", true),
        check("주차 가능 여부", true),
        check("조식 시간"),
      ],
    },
    {
      title: "여행 예산",
      doc: [
        p("2인 기준, 2박 3일 예상 지출"),
        costTable(
          ["항목", "예상 비용"],
          ["왕복 항공권", "200,000원"],
          ["숙박비", "180,000원"],
          ["렌터카", "100,000원"],
          ["주유 및 주차비", "40,000원"],
          ["식비", "180,000원"],
          ["카페 및 간식", "50,000원"],
          ["관광지 입장료", "40,000원"],
          ["예비비", "50,000원"],
          ["합계", "840,000원"],
        ),
        p("1인당 예상 비용: 420,000원"),
        h("절약 방법"),
        li("항공권과 숙소는 미리 예약하기"),
        li("이동 동선을 고려하여 숙소 선택하기"),
        li("렌터카 보험 및 추가 비용 확인하기"),
        li("여행 중 실제 지출 내역 기록하기"),
      ],
    },
    {
      title: "맛집 및 관광지",
      doc: [
        h("맛집"),
        li("고기국수"),
        li("흑돼지"),
        h("관광지"),
        li("협재해수욕장"),
        li("오설록 티뮤지엄"),
        li("중문 관광단지"),
        li("서귀포 매일올레시장"),
        li("동문시장"),
      ],
    },
    { title: "준비물", status: "doing", doc: PACKING },
  ],
};

const IDEA: Item = {
  title: "신규 서비스 아이디어",
  items: [
    {
      title: "어떤 서비스를 만들까?",
      side: "left",
      items: [
        { title: "일상생활의 불편함 해결", items: ["식재료 관리", "공유 가계부"] },
        {
          title: "학습을 돕는 서비스",
          items: [
            {
              title: "복습 관리",
              doc: [
                h("아이디어"),
                p("학습한 내용을 잊기 전에 적절한 시점에 다시 복습하도록 안내하면 어떨까?"),
                h("구현 방향"),
                li("학습 완료일을 기준으로 복습 일정 생성"),
                li("복습 결과에 따라 다음 일정 조정"),
                li("오늘 복습할 내용만 모아서 제공"),
                h("추가 고민"),
                li("사용자가 복습 주기를 직접 설정할 수 있게 할까?"),
                li("알림이 너무 자주 오면 불편하지 않을까?"),
              ],
            },
          ],
        },
      ],
    },
    {
      title: "타깃은 누구로 할까?",
      side: "left",
      items: [
        { title: "직장인", items: ["시간 절약이 중요할 듯"] },
        { title: "1인 가구", items: ["생활비 관리?"] },
        "대학생",
      ],
    },
    {
      title: "어떻게 차별화할까?",
      items: [
        "복잡한 기능은 최소화",
        { title: "AI를 활용해 볼까?", items: ["꼭 필요한 기능일까?"] },
        "가입 없이 바로 사용",
      ],
    },
    {
      title: "현실적으로 가능할까?",
      items: [
        "혼자 개발할 수 있는 규모",
        "운영 비용은 얼마나 들까?",
        { title: "웹부터 만들까?", items: ["모바일은 나중에?"] },
      ],
    },
  ],
};

const NETWORK: Item = {
  title: "네트워크 기초",
  items: [
    {
      title: "네트워크 모델",
      items: [
        {
          title: "OSI 7계층",
          doc: [
            p("OSI 7계층은 네트워크 통신 과정을 7단계로 나누어 설명하는 표준 모델이다."),
            h2("계층별 역할"),
            table(
              ["계층", "역할", "예시"],
              ["7. 응용 계층", "네트워크 기능 제공", "HTTP, DNS"],
              ["6. 표현 계층", "형식 변환, 암호화", "JPEG, UTF-8"],
              ["5. 세션 계층", "통신 세션 관리", "NetBIOS"],
              ["4. 전송 계층", "프로세스 간 데이터 전송", "TCP, UDP"],
              ["3. 네트워크 계층", "목적지까지의 경로 선택", "IP, 라우터"],
              ["2. 데이터 링크 계층", "인접한 장비 간 전송", "이더넷, 스위치"],
              ["1. 물리 계층", "비트를 신호로 전송", "케이블, 허브"],
            ),
            h2("핵심 정리"),
            p("계층을 나누면 문제가 발생한 구간을 단계별로 좁혀 원인을 찾을 수 있다."),
          ],
        },
        "TCP/IP 4계층",
      ],
    },
    {
      title: "주소 체계",
      items: [
        {
          title: "IP 주소",
          doc: [
            p("IP 주소는 네트워크에 연결된 장치를 식별하기 위해 사용하는 주소이다."),
            h2("IPv4와 IPv6"),
            table(
              ["구분", "IPv4", "IPv6"],
              ["길이", "32비트", "128비트"],
              ["표기", "10진수 4개를 점으로 구분", "16진수 8개를 콜론으로 구분"],
              ["예시", "192.0.2.1", "2001:db8::1"],
            ),
            h2("공인 IP와 사설 IP"),
            li("공인 IP: 인터넷에서 장치를 식별하는 고유한 주소"),
            li("사설 IP: 가정이나 회사 등 내부 네트워크에서만 사용하는 주소"),
            h2("사설 IP 대역"),
            li("10.0.0.0 ~ 10.255.255.255"),
            li("172.16.0.0 ~ 172.31.255.255"),
            li("192.168.0.0 ~ 192.168.255.255"),
          ],
        },
        "MAC 주소",
        "Port",
      ],
    },
    {
      title: "통신 프로토콜",
      items: [
        {
          title: "TCP / UDP",
          doc: [
            p("TCP와 UDP는 전송 계층에서 데이터를 전달하기 위해 사용하는 프로토콜이다."),
            h2("TCP"),
            p("연결 지향형 프로토콜로, 데이터의 신뢰성 있는 전달을 보장한다."),
            li("연결 수립 후 데이터 전송"),
            li("데이터 순서 보장"),
            li("손실된 데이터 재전송"),
            li("흐름 제어 및 혼잡 제어"),
            h2("UDP"),
            p("비연결형 프로토콜로, 별도의 연결 수립 과정 없이 데이터를 전송한다."),
            li("연결 수립 과정 없음"),
            li("데이터 전달 및 순서 보장 없음"),
            li("상대적으로 적은 전송 오버헤드"),
            h2("TCP와 UDP 비교"),
            table(
              ["구분", "TCP", "UDP"],
              ["연결 방식", "연결 지향형", "비연결형"],
              ["신뢰성", "보장", "보장하지 않음"],
              ["순서", "보장", "보장하지 않음"],
              ["전송 오버헤드", "상대적으로 높음", "상대적으로 낮음"],
              ["활용 사례", "SSH, 파일 전송", "실시간 음성 통신"],
            ),
            h2("핵심 정리"),
            p(
              "데이터의 정확한 전달이 중요하다면 TCP를, 지연 시간과 전송 효율이 중요하다면 UDP를 고려한다.",
            ),
          ],
        },
        "HTTP / HTTPS",
        "DNS",
      ],
    },
    {
      title: "네트워크 장비",
      items: [
        {
          title: "스위치",
          doc: [
            p("스위치는 같은 네트워크에 있는 장치들을 연결하고 데이터를 전달하는 장비이다."),
            h2("동작 방식"),
            li("연결된 장치의 MAC 주소와 포트를 MAC 주소 테이블에 저장"),
            li("목적지 MAC 주소를 확인하여 해당 포트로만 데이터 전달"),
            li("목적지를 모르면 받은 포트를 제외한 모든 포트로 전달"),
            h2("스위치와 라우터 비교"),
            table(
              ["구분", "스위치", "라우터"],
              ["역할", "같은 네트워크 안의 장치 연결", "서로 다른 네트워크 연결"],
              ["기준 주소", "MAC 주소", "IP 주소"],
              ["동작 계층", "2계층", "3계층"],
            ),
          ],
        },
        "라우터",
      ],
    },
  ],
};

const PROJECT: Item = {
  title: "프로젝트 관리",
  items: [
    {
      title: "목표",
      doc: [
        infoTable(
          ["이름", "자료 검색 기능 개선"],
          ["기간", "12/2 ~ 12/23"],
          ["참여", "기획, 디자인, 개발 담당자"],
        ),
        h("추진 배경"),
        p("자료가 늘어나면서 필요한 내용을 찾기 어렵다는 의견이 많아졌다."),
        h("완료 기준"),
        li("제목과 본문을 함께 검색할 수 있다."),
        li("검색 결과가 1초 안에 표시된다."),
        li("모바일에서도 같은 기능을 사용할 수 있다."),
        h("이번에 하지 않는 일"),
        li("기간과 분류로 좁히는 필터는 다음 달에 검토한다."),
      ],
      items: ["제목과 본문 함께 검색", "검색 결과 1초 이내 표시"],
    },
    {
      title: "일정",
      doc: [
        table(
          ["단계", "기간", "담당", "상태"],
          ["기획", "12/2 ~ 12/4", "기획", "완료"],
          ["디자인", "12/7 ~ 12/11", "디자인", "완료"],
          ["개발", "12/9 ~ 12/21", "개발", "진행 중"],
          ["테스트", "12/22", "전원", "예정"],
          ["배포", "12/23", "개발", "예정"],
        ),
      ],
      items: [
        {
          title: "기획 (12/2 ~ 12/4)",
          status: "done",
          items: [
            {
              title: "요구사항 정리",
              status: "done",
              doc: [
                table(
                  ["기능", "설명", "우선순위"],
                  ["본문 검색", "제목과 본문에서 함께 검색", "높음"],
                  ["검색창 고정", "화면 상단에서 바로 검색", "높음"],
                  ["결과 없음 안내", "다른 검색어 입력 안내", "보통"],
                  ["필터", "기간과 분류로 좁히기", "다음 달 검토"],
                ),
              ],
            },
          ],
        },
        {
          title: "디자인 (12/7 ~ 12/11)",
          status: "done",
          items: [{ title: "화면 시안 확정", status: "done" }],
        },
        {
          title: "개발 (12/9 ~ 12/21)",
          status: "doing",
          items: [
            { title: "본문 검색", status: "done" },
            { title: "검색 결과 화면", status: "doing" },
            "모바일 화면",
          ],
        },
        {
          title: "테스트 (12/22)",
          doc: [
            check("제목과 본문 검색 결과 확인"),
            check("검색 결과가 없을 때의 안내 문구 확인"),
            check("검색 속도 확인"),
            check("모바일 화면 확인"),
          ],
        },
        "배포 (12/23)",
      ],
    },
    {
      title: "이번 주 할 일",
      side: "left",
      items: [
        { title: "안내 문구 확정 (12/17)", priority: "important" },
        { title: "검색 결과 화면 개발 (12/18)", status: "doing" },
        { title: "테스트 항목 정리 (12/16)", status: "done" },
      ],
    },
    {
      title: "위험 요소",
      side: "left",
      items: [
        {
          title: "자료가 많을 때 검색 지연",
          status: "done",
          doc: [
            infoTable(
              ["영향", "검색 결과 1초 이내 표시 목표 미달"],
              ["담당", "개발"],
              ["상태", "해결"],
            ),
            h("원인"),
            p("글자를 입력할 때마다 전체 자료를 다시 검색하고 있었다."),
            h("대응"),
            li("입력이 끝난 뒤에 한 번만 검색하도록 변경"),
            li("검색 결과를 20개씩 나누어 표시"),
          ],
        },
        {
          title: "개발 일정 지연",
          doc: [
            infoTable(
              ["영향", "테스트와 배포 일정 연기"],
              ["담당", "기획"],
              ["상태", "12/18에 진행 상황 확인"],
            ),
            h("대응"),
            li("본문 검색과 결과 화면을 먼저 완료"),
            li("늦어지면 모바일 화면은 배포 후 추가"),
          ],
        },
      ],
    },
    {
      title: "회의 기록",
      side: "left",
      items: [
        {
          title: "12/14 주간 회의",
          doc: [
            h("결정 사항"),
            li("검색 결과는 20개씩 나누어 표시한다."),
            li("필터는 이번 범위에서 제외한다."),
            h("다음 할 일"),
            table(
              ["할 일", "담당", "기한"],
              ["테스트 항목 정리", "기획", "12/16"],
              ["안내 문구 확정", "기획", "12/17"],
              ["검색 결과 화면 개발", "개발", "12/18"],
            ),
          ],
        },
      ],
    },
  ],
};

const HTTP_CODES = [
  p("HTTP 상태 코드는 클라이언트의 요청에 대한 서버의 처리 결과를 나타내는 세 자리 숫자이다."),
  h2("상태 코드 분류"),
  table(
    ["범위", "분류", "의미"],
    ["1xx", "Informational", "정보 전달"],
    ["2xx", "Success", "요청 성공"],
    ["3xx", "Redirection", "리다이렉션"],
    ["4xx", "Client Error", "클라이언트 오류"],
    ["5xx", "Server Error", "서버 오류"],
  ),
  h2("2xx — 성공"),
  table(
    ["코드", "명칭", "설명"],
    ["200", "OK", "요청이 정상적으로 처리됨"],
    ["201", "Created", "새로운 리소스가 생성됨"],
    ["202", "Accepted", "요청을 수락했으나 처리가 완료되지 않음"],
    ["204", "No Content", "요청은 성공했으나 응답 본문이 없음"],
  ),
  h2("4xx — 클라이언트 오류"),
  table(
    ["코드", "명칭", "설명"],
    ["400", "Bad Request", "잘못된 요청"],
    ["401", "Unauthorized", "유효한 인증 정보가 없음"],
    ["403", "Forbidden", "서버가 요청 수행을 거부함"],
    ["404", "Not Found", "요청한 리소스를 찾을 수 없음"],
    ["409", "Conflict", "현재 리소스 상태와 요청이 충돌함"],
    ["429", "Too Many Requests", "허용된 요청 횟수를 초과함"],
  ),
  h2("5xx — 서버 오류"),
  table(
    ["코드", "명칭", "설명"],
    ["500", "Internal Server Error", "서버 내부 오류"],
    ["502", "Bad Gateway", "상위 서버의 응답이 유효하지 않음"],
    ["503", "Service Unavailable", "서비스를 일시적으로 이용할 수 없음"],
    ["504", "Gateway Timeout", "상위 서버의 응답 시간이 초과됨"],
  ),
  h2("API 응답 예시"),
  p("회원 정보 조회에 성공한 경우"),
  code("http", "HTTP/1.1 200 OK", "Content-Type: application/json"),
  code("json", "{", '  "id": 1,', '  "name": "Kim"', "}"),
  p("존재하지 않는 회원을 조회한 경우"),
  code("http", "HTTP/1.1 404 Not Found", "Content-Type: application/json"),
  code("json", "{", '  "message": "회원을 찾을 수 없습니다."', "}"),
  h2("헷갈리기 쉬운 상태 코드"),
  h("401 vs 403"),
  li("401: 유효한 인증 정보가 없는 경우"),
  li("403: 관리자 전용 기능에 일반 사용자가 접근하는 경우 등 요청이 거부된 경우"),
  h("502 vs 504"),
  li("502: 게이트웨이가 상위 서버에서 잘못된 응답을 받은 경우"),
  li("504: 게이트웨이가 상위 서버의 응답을 제시간에 받지 못한 경우"),
  h2("참고 자료"),
  {
    type: "bulletListItem",
    content: [
      {
        type: "link",
        href: "https://developer.mozilla.org/ko/docs/Web/HTTP/Status",
        content: text("MDN - HTTP 응답 상태 코드"),
      },
    ],
  },
];

/** 예시가 있을 때만 맞는 안내. 새로 가입한 계정의 사용법에서는 뺀다. */
const EXAMPLES_LINE = p(
  "왼쪽 사이드바에 마련된 예시를 통해 MiNo의 다양한 활용 방법을 살펴보실 수 있습니다.",
);

const GUIDE = [
  p(
    "MiNo는 마인드맵과 문서를 결합한 노트 서비스입니다. 생각을 자유롭게 펼치고, 정보를 체계적으로 정리하며, 필요한 내용을 문서로 기록할 수 있습니다.",
  ),
  EXAMPLES_LINE,
  h("시작하기"),
  p("좌측 상단의 아이콘을 클릭하여 새로운 마인드맵 또는 문서를 만들 수 있습니다."),
  photo("start.webp"),
  h("마인드맵"),
  photo("mindmap.webp"),
  li("항목을 선택한 후 + 버튼을 클릭하면 하위 항목이 추가됩니다."),
  li("항목을 드래그하여 위치를 변경할 수 있습니다."),
  li("항목을 우클릭하면 문서 생성, 속성 설정, 색상 변경 등의 기능을 이용할 수 있습니다."),
  photo("menu.webp"),
  li("우측 상단의 버튼을 클릭하면 마인드맵 형태와 목록 형태로 전환하여 볼 수 있습니다."),
  photo("list.webp"),
  h("문서"),
  p("문서는 독립적으로 만들거나 마인드맵 항목에 연결하여 만들 수 있습니다."),
  li(
    "마인드맵에서 문서 만들기: 항목을 우클릭한 후 '문서 만들기'를 클릭하면 해당 항목에 연결된 문서가 생성됩니다.",
  ),
  photo("nodedoc.webp"),
  li("문서 열기: 항목 제목 옆의 문서 아이콘을 클릭하면 오른쪽에 문서가 열립니다."),
  photo("document.webp"),
  li("문서 본문에서 /를 입력하면 제목, 표, 체크리스트 등을 추가할 수 있습니다."),
];

/**
 * 예시 노트를 새로 만든다. 계정으로 옮길 때 다른 기기에서 만든 예시와 섞이지 않게
 * 부를 때마다 id를 새로 붙인다.
 */
export const GUIDE_TITLE = "MiNo 사용법";

/** 새로 가입한 계정이 빈 화면으로 시작하지 않게 넣어 주는 사용법 문서 하나 */
export function createGuide(): Notes {
  const guide = createTopic(GUIDE_TITLE);
  return {
    workspace: { topics: [guide], groups: [], activeId: guide.id, docsMarked: true },
    docs: { [guide.rootId]: GUIDE.filter((block) => block !== EXAMPLES_LINE) },
  };
}

export function createSample(): Notes {
  const docs: Notes["docs"] = {};
  const now = Date.now();

  const add = (topic: Topic, parent: string, item: Item | string) => {
    const { title, side, status, priority, doc, items }: Item =
      typeof item === "string" ? { title: item } : item;
    const id = crypto.randomUUID();
    const node: TreeNode = { id, title, parent, children: [], createdAt: now };
    if (parent === topic.rootId) node.side = side ?? "right";
    if (status) node.status = status;
    if (priority) node.priority = priority;
    if (doc) {
      node.doc = true;
      docs[id] = doc;
    }
    topic.nodes[id] = node;
    topic.nodes[parent].children.push(id);
    items?.forEach((child) => add(topic, id, child));
  };
  const mindmap = (item: Item): Topic => {
    const topic = createTopic(item.title, "mindmap");
    item.items?.forEach((child) => add(topic, topic.rootId, child));
    return topic;
  };

  const guide = createTopic(GUIDE_TITLE);
  docs[guide.rootId] = GUIDE;
  const codes = createTopic("HTTP 상태 코드");
  docs[codes.rootId] = HTTP_CODES;

  // 그룹 이름으로 어디에 쓰는지 보여 주고, 그 안에 실제 주제를 둔다.
  const sections: [string, Topic[]][] = [
    ["시작하기", [guide]],
    ["아이디어 펼치기", [mindmap(IDEA)]],
    ["정보 정리하기", [mindmap(NETWORK), codes]],
    ["계획 세우기", [{ ...mindmap(PROJECT), view: "outline" }, mindmap(TRIP)]],
  ];
  const groups: Group[] = sections.map(([name]) => ({ id: crypto.randomUUID(), name }));
  return {
    workspace: {
      topics: sections.flatMap(([, topics], i) =>
        topics.map((topic) => ({ ...topic, groupId: groups[i].id })),
      ),
      groups,
      ungroupedAt: groups.length,
      activeId: guide.id,
      docsMarked: true,
    },
    docs,
  };
}
