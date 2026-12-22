import { useEffect, type ReactNode } from "react";
import { CONTACT_EMAIL, TERMS_VERSION } from "../config";
import { koreanDate, NOTICES } from "../model/notices";

type Kind = "terms" | "privacy" | "notice";

const TITLES: Record<Kind, string> = {
  terms: "이용약관",
  privacy: "개인정보 처리방침",
  notice: "공지사항",
};
const PRIVACY_VERSION = "2026-12-22";

/** 주소가 정책 문서면 어느 문서인지. 로그인하지 않아도, 노트를 열지 않고 볼 수 있다. */
export function policyAt(path: string): Kind | null {
  const name = path.replace(/^\/|\/$/g, "");
  return name === "terms" || name === "privacy" || name === "notice" ? name : null;
}

export function PolicyPage({ kind }: { kind: Kind }) {
  useEffect(() => {
    document.title = `${TITLES[kind]} - MiNo`;
  }, [kind]);
  return (
    <div className={kind === "notice" ? "policy policy-notice" : "policy"}>
      <main>
        <a className="policy-home" href="/">
          MiNo
        </a>
        <h1>{TITLES[kind]}</h1>
        {kind !== "notice" && (
          <p className="policy-date">
            시행일: {koreanDate(kind === "terms" ? TERMS_VERSION : PRIVACY_VERSION)}
          </p>
        )}
        {kind === "terms" ? <Terms /> : kind === "privacy" ? <Privacy /> : <Notices />}
        <p className="policy-other">
          {(["notice", "privacy", "terms"] as const)
            .filter((other) => other !== kind)
            .map((other) => (
              <a key={other} href={`/${other}`}>
                {TITLES[other]}
              </a>
            ))}
        </p>
      </main>
    </div>
  );
}

function Notices() {
  return (
    <div className="notice-list">
      {NOTICES.map((notice) => (
        <article key={notice.id}>
          <h2>{notice.title}</h2>
          <p className="notice-date">{koreanDate(notice.date)}</p>
          {notice.body}
        </article>
      ))}
    </div>
  );
}

function Contact() {
  if (!CONTACT_EMAIL) return <>문의 이메일 준비 중</>;
  return <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="policy-table">
      <table>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Terms() {
  return (
    <>
      <Section title="1. 목적">
        <p>
          이 약관은 MiNo(이하 '서비스')를 제공하는 개인 운영자(이하 '운영자')와 이용자 간의 서비스
          이용 조건 및 권리, 의무, 책임에 관한 사항을 정합니다.
        </p>
      </Section>
      <Section title="2. 서비스 내용">
        <p>서비스는 마인드맵과 문서를 작성하고 저장하는 기능을 제공하며, 현재 무료로 제공합니다.</p>
      </Section>
      <Section title="3. 약관의 효력과 변경">
        <ul>
          <li>운영자는 이용자가 약관의 내용을 쉽게 확인할 수 있도록 서비스 화면에 게시합니다.</li>
          <li>이용자가 최초 로그인 시 이 약관에 동의하면 약관의 효력이 발생합니다.</li>
          <li>
            약관을 변경하는 경우 변경 내용, 변경 사유 및 시행일을 시행 7일 전부터 공지사항에
            공지합니다. 이용자에게 불리하거나 중요한 변경은 시행 30일 전부터 공지합니다.
          </li>
          <li>
            변경된 약관은 공지한 시행일부터 적용됩니다. 시행일 이후 서비스를 계속 이용하면 변경된
            약관에 동의한 것으로 봅니다. 동의하지 않는 이용자는 서비스 이용을 중단하거나 회원 탈퇴를
            할 수 있습니다.
          </li>
        </ul>
      </Section>
      <Section title="4. 로그인과 계정">
        <ul>
          <li>로그인하지 않아도 서비스의 주요 기능을 이용할 수 있습니다.</li>
          <li>회원가입 및 로그인은 구글 계정을 통해 이루어집니다.</li>
          <li>
            회원가입 및 로그인은 만 14세 이상인 이용자에 한하여 허용되며, 최초 로그인 시 이를
            확인합니다.
          </li>
          <li>이용자는 자신의 계정을 안전하게 관리할 책임이 있습니다.</li>
        </ul>
      </Section>
      <Section title="5. 노트의 저장">
        <ul>
          <li>
            로그인하지 않고 작성한 노트는 사용 중인 브라우저에만 저장됩니다. 브라우저 데이터를
            삭제하면 함께 삭제되며 복구할 수 없습니다.
          </li>
          <li>
            로그인하면 노트가 계정에 저장됩니다. 로그인 전에 작성하거나 수정한 노트는 로그인한 뒤
            계정으로 가져올 수 있습니다.
          </li>
          <li>
            계정마다 저장 공간은 30MB까지입니다. 사용량은 사이드바의 계정 메뉴에서 확인할 수 있으며,
            한도를 넘으면 사진과 파일을 더 넣을 수 없습니다. 글은 한도와 관계없이 저장됩니다.
          </li>
          <li>문서에 넣는 사진은 저장 공간을 아끼기 위해 크기를 줄여 저장합니다.</li>
          <li>
            중요한 내용은 문서 메뉴의 'HTML로 저장' 또는 '인쇄하기'로 별도 보관하는 것을 권장합니다.
          </li>
        </ul>
      </Section>
      <Section title="6. 노트에 대한 권리">
        <p>
          이용자가 작성한 노트의 권리는 이용자에게 있습니다. 운영자는 노트를 저장하고 이용자에게
          보여 주는 등 서비스 제공에 필요한 범위에서만 처리합니다.
        </p>
      </Section>
      <Section title="7. 금지 행위">
        <p>이용자는 다음 행위를 해서는 안 됩니다.</p>
        <ul>
          <li>다른 사람의 계정이나 개인정보를 무단으로 이용하는 행위</li>
          <li>법령을 위반하거나 다른 사람의 권리를 침해하는 내용을 저장하는 행위</li>
          <li>서비스에 과도한 부하를 주거나 정상적인 운영을 방해하는 행위</li>
          <li>보안 기능을 우회하거나 허용되지 않은 데이터에 접근하는 행위</li>
        </ul>
        <p>
          이를 위반하면 이용을 제한할 수 있습니다. 긴급한 경우를 제외하고 제한하기 전에 사유를
          알립니다. 이용자는 이용 제한 조치에 대하여 운영자에게 문의하거나 이의를 제기할 수
          있습니다.
        </p>
      </Section>
      <Section title="8. 서비스의 변경과 중단">
        <ul>
          <li>
            운영자는 점검, 장애, 외부 서비스의 문제 또는 운영상의 사유로 서비스의 전부 또는 일부를
            변경하거나 중단할 수 있습니다.
          </li>
          <li>
            서비스의 변경 또는 중단이 예정된 경우 사전에 공지합니다. 다만 긴급하거나 사전에 공지하기
            어려운 사유가 있는 경우 사후에 공지할 수 있습니다.
          </li>
          <li>
            서비스를 종료하는 경우 이용자가 저장된 노트를 따로 보관할 수 있도록 원칙적으로 종료 30일
            전부터 공지합니다. 불가피한 사유가 있는 경우 가능한 범위에서 이용자의 데이터 보관을 위한
            조치를 제공합니다.
          </li>
        </ul>
      </Section>
      <Section title="9. 책임의 범위">
        <ul>
          <li>
            운영자는 천재지변, 외부 서비스의 장애, 이용자의 기기나 브라우저 문제 등 운영자의 책임
            없는 사유로 발생한 손해에 대해 책임을 지지 않습니다.
          </li>
          <li>
            운영자의 고의 또는 과실로 발생한 손해에 대한 책임은 관련 법령에 따르며, 이 약관으로
            배제하지 않습니다.
          </li>
        </ul>
      </Section>
      <Section title="10. 탈퇴">
        <p>
          이용자는 로그인한 상태에서 사이드바의 계정 메뉴에 있는 '회원 탈퇴'로 언제든지 탈퇴할 수
          있습니다. 탈퇴 시 계정과 서버에 저장된 노트는 삭제되며 복구할 수 없습니다. 다만 관련
          법령에 따라 보존이 필요한 정보는 해당 법령에서 정한 기간 동안 보존한 후 삭제합니다.
        </p>
      </Section>
      <Section title="11. 준거법과 문의">
        <p>
          이 약관은 대한민국 법률을 따르며, 분쟁이 발생하면 관련 법령에서 정한 법원을 관할 법원으로
          합니다.
        </p>
        <p>
          문의: <Contact />
        </p>
      </Section>
    </>
  );
}

function Privacy() {
  return (
    <>
      <p>
        MiNo(이하 '서비스') 운영자는 「개인정보 보호법」 제30조에 따라 이용자의 개인정보를 어떻게
        처리하는지 다음과 같이 공개합니다.
      </p>
      <Section title="1. 처리 목적과 항목">
        <Table
          head={["구분", "항목", "처리 목적"]}
          rows={[
            [
              "구글 로그인",
              "이메일 주소, 이름, 프로필 사진 주소, 계정 식별자(UID), 로그인 일시",
              "본인 식별, 계정별 노트 제공, 부정 이용 방지",
            ],
            [
              "노트 저장(로그인한 경우)",
              "이용자가 작성한 마인드맵, 문서, 첨부한 사진, 저장 일시",
              "노트 저장과 여러 기기에서의 열람, 충돌 기록 보관",
            ],
            [
              "약관 동의",
              "동의한 약관 버전, 동의 일시, 만 14세 이상 확인 여부",
              "약관 동의와 이용 연령 확인",
            ],
            ["접속 시 자동 수집", "IP 주소, 브라우저 정보", "서비스 전송, 보안 및 부정 이용 방지"],
            [
              "오류 발생 시 자동 수집",
              "화면에서 발생한 오류의 내용, 발생 일시, 브라우저 정보, IP 주소",
              "서비스 오류 확인 및 개선",
            ],
          ]}
        />
        <p>
          계정 정보, 노트, 약관 동의 기록은 이용자와의 서비스 이용계약을 이행하기 위하여 「개인정보
          보호법」 제15조 제1항 제4호에 따라 처리합니다. 자동 수집 정보는 웹사이트 전송, 부정 이용
          방지, 오류 확인이라는 정당한 이익을 위하여 필요한 최소한의 범위에서 같은 항 제6호에 따라
          처리합니다.
        </p>
        <p>
          이름과 프로필 사진 주소는 구글 로그인 시 Google이 함께 제공하여 계정 정보에 포함됩니다.
          서비스는 이를 화면에 표시하거나 별도로 저장하지 않습니다. 이메일 주소는 로그인한 본인의
          화면에 계정을 표시하는 데에도 사용합니다.
        </p>
        <p>
          로그인하지 않은 이용자의 노트는 이용자의 브라우저에만 저장되며 서버로 전송하지 않습니다.
        </p>
        <p>
          오류 기록은 로그인 여부와 관계없이 화면에서 오류가 발생한 때에만 전송합니다. 계정 정보와
          연결하지 않으며, 쿠키와 화면에서의 이용 기록은 전송하지 않습니다.
        </p>
        <p>
          개인정보 보호를 위해 노트에 주민등록번호, 건강 정보, 비밀번호 등 보호가 필요한 개인정보나
          인증정보를 작성하지 않도록 권장합니다.
        </p>
      </Section>
      <Section title="2. 보유 기간">
        <Table
          head={["항목", "보유 기간"]}
          rows={[
            ["계정 정보와 약관 동의 기록", "회원 탈퇴 시까지"],
            ["노트", "회원 탈퇴 시 또는 이용자가 삭제할 때까지"],
            [
              "충돌 기록(여러 기기에서 수정하여 반영되지 않은 내용, 복구용)",
              "저장한 날부터 30일, 최근 10개까지",
            ],
            ["로그인 시 기록된 IP 주소", "수 주(Google의 보관 기준)"],
            ["웹사이트 접속 시 기록된 IP 주소", "수개월(Google의 보관 기준)"],
            ["오류 기록", "최대 90일(Sentry의 보관 기준)"],
          ]}
        />
        <p>
          서비스에서 노트를 삭제하면 서버에 저장된 해당 문서도 바로 삭제합니다. 인터넷 연결이 끊긴
          상태에서 삭제한 경우에는 다시 연결되었을 때 삭제합니다. 삭제를 되돌릴 수 있도록 이용 중인
          브라우저에는 서비스를 다시 열 때까지 남습니다.
        </p>
        <p>
          충돌 기록은 저장한 날부터 30일이 지나면 복원할 수 없으며, 그 뒤 서버에서 삭제합니다.
          이용자가 충돌 기록을 직접 삭제하면 바로 삭제합니다.
        </p>
        <p>
          접속하지 않는 동안에는 삭제가 미루어질 수 있습니다. 바로 삭제하기를 원하면 회원 탈퇴를
          하거나 아래 문의처로 요청할 수 있습니다.
        </p>
      </Section>
      <Section title="3. 파기 절차와 방법">
        <p>
          회원 탈퇴 시 저장된 노트, 충돌 기록, 약관 동의 기록, 계정 정보를 데이터베이스에서 지체
          없이 삭제합니다. Google 시스템의 백업에 남은 정보는 Google의 삭제 절차에 따라 최대 180일
          이내에 삭제됩니다.
        </p>
        <p>
          탈퇴한 브라우저에 저장된 노트도 함께 삭제합니다. 다른 기기의 브라우저에 남은 사본과 직접
          내려받은 파일은 이용자가 삭제해야 합니다.
        </p>
      </Section>
      <Section title="4. 제3자 제공">
        <p>
          이용자의 개인정보를 제3자에게 제공하지 않습니다. 다만 법령에 근거하여 요구되는 경우는
          예외로 합니다.
        </p>
      </Section>
      <Section title="5. 처리 위탁과 국외 이전">
        <p>
          서비스는 로그인, 저장, 웹사이트 제공을 위하여 Google의 Firebase를, 오류 확인을 위하여
          Sentry를 이용합니다.
        </p>
        <Table
          head={["수탁자", "위탁 업무", "처리 위치"]}
          rows={[
            ["Google (Cloud Firestore)", "노트와 약관 동의 기록 저장", "대한민국(서울)"],
            ["Google (Firebase Authentication)", "로그인과 계정 관리", "미국"],
            ["Google (Firebase Hosting)", "웹사이트 전송", "아래 '이전 국가' 참고"],
            ["Functional Software, Inc. (Sentry)", "오류 기록 수집과 분석", "독일"],
          ]}
        />
        <p>첨부한 사진은 문서에 포함되어 노트와 같은 곳에 저장됩니다.</p>
        <p>
          이 중 국외에서 처리되는 정보는 다음과 같으며, 「개인정보 보호법」 제28조의8 제1항 제3호에
          따라 공개합니다.
        </p>
        <Table
          head={["구분", "내용"]}
          rows={[
            [
              "이전받는 자",
              <>
                Google LLC (
                <a
                  href="https://support.google.com/policies/answer/9581826"
                  target="_blank"
                  rel="noreferrer"
                >
                  개인정보 문의
                </a>
                )
                <br />
                Functional Software, Inc. (
                <a href="https://sentry.io/privacy/" target="_blank" rel="noreferrer">
                  개인정보 처리 안내
                </a>
                )
              </>,
            ],
            [
              "이전 국가",
              <>
                로그인과 계정 관리: 미국
                <br />
                웹사이트 전송: 미국, 대만, 일본, 싱가포르, 말레이시아, 독일, 네덜란드, 벨기에,
                아일랜드, 덴마크, 핀란드, 노르웨이, 영국, 칠레 (
                <a href="https://datacenters.google/locations/" target="_blank" rel="noreferrer">
                  Google이 공개한 데이터센터 운영 국가
                </a>
                , 2026년 12월 기준)
                <br />
                오류 기록: 독일
              </>,
            ],
            ["이전 시기와 방법", "접속, 로그인 및 오류 발생 시 암호화된 네트워크로 전송"],
            [
              "이전 항목",
              "이메일 주소, 이름, 프로필 사진 주소, 계정 식별자, 로그인 일시, IP 주소, 브라우저 정보, 오류 기록",
            ],
            ["이용 목적", "로그인과 계정 관리, 웹사이트 전송, 보안, 오류 확인"],
            ["보유 기간", "위 '2. 보유 기간'과 같음"],
            [
              "거부 방법과 효과",
              "로그인하지 않으면 계정 정보는 이전되지 않으며, 이 경우 노트가 브라우저에만 저장됩니다. 접속 정보와 오류 기록의 이전을 원하지 않으면 서비스 이용을 중단해야 합니다.",
            ],
          ]}
        />
      </Section>
      <Section title="6. 이용자의 권리와 행사 방법">
        <ul>
          <li>이용자는 개인정보의 열람, 정정, 삭제 및 처리정지를 요구할 수 있습니다.</li>
          <li>이러한 권리는 법정대리인이나 위임을 받은 대리인을 통하여 행사할 수 있습니다.</li>
          <li>관련 법령에 따라 권리 행사가 제한될 수 있으며, 이 경우 그 사유를 알립니다.</li>
          <li>
            노트는 서비스에서 직접 열람하고 수정하며, 문서는 'HTML로 저장'으로 내려받을 수 있습니다.
          </li>
          <li>
            사이드바의 계정 메뉴에 있는 '회원 탈퇴'로 계정과 저장된 노트를 직접 삭제할 수 있습니다.
          </li>
          <li>
            그 밖의 요청은 아래 문의처로 할 수 있으며, 본인 확인 후 10일 이내에 처리 결과를
            알립니다.
          </li>
        </ul>
      </Section>
      <Section title="7. 만 14세 미만 아동">
        <p>
          최초 로그인 시 만 14세 이상인지 확인하며, 만 14세 미만 아동의 로그인을 허용하지 않습니다.
          만 14세 미만 아동의 계정임을 알게 되면 해당 정보를 삭제합니다.
        </p>
      </Section>
      <Section title="8. 안전성 확보 조치">
        <ul>
          <li>
            서버의 접근 규칙(Firebase Security Rules)으로 로그인한 본인의 노트만 읽고 쓸 수 있도록
            제한합니다.
          </li>
          <li>전송 구간을 HTTPS로 암호화하며, 저장된 데이터는 Google이 암호화하여 보관합니다.</li>
          <li>비밀번호를 수집하거나 저장하지 않습니다. 로그인은 구글에서 처리합니다.</li>
          <li>데이터베이스 관리 권한을 운영자로 한정합니다.</li>
        </ul>
      </Section>
      <Section title="9. 쿠키 등 자동 수집 장치">
        <ul>
          <li>
            노트, 로그인 상태, 화면 설정을 보관하기 위해 브라우저 저장소(IndexedDB, 로컬 저장소)를
            사용합니다. 브라우저 설정에서 삭제할 수 있으며, 삭제하면 로그인이 해제되고 로그인하지
            않고 작성한 노트가 삭제됩니다.
          </li>
          <li>광고 또는 방문 분석 도구를 사용하지 않습니다.</li>
          <li>오류 확인을 위하여 Sentry를 사용하며, 오류가 발생한 때에만 정보를 전송합니다.</li>
          <li>구글 로그인 과정에서 Google이 쿠키를 사용할 수 있습니다.</li>
        </ul>
      </Section>
      <Section title="10. 개인정보 보호책임자와 문의처">
        <ul>
          <li>개인정보 보호책임자: 김태은</li>
          <li>
            이메일: <Contact />
          </li>
        </ul>
      </Section>
      <Section title="11. 권익침해 구제 방법">
        <p>개인정보 침해에 대한 상담이나 구제가 필요하면 아래 기관에 문의할 수 있습니다.</p>
        <ul>
          <li>
            <a href="https://privacy.kisa.or.kr" target="_blank" rel="noreferrer">
              개인정보침해신고센터
            </a>
            : 국번 없이 118
          </li>
          <li>
            <a href="https://www.kopico.go.kr" target="_blank" rel="noreferrer">
              개인정보분쟁조정위원회
            </a>
            : 1833-6972
          </li>
          <li>
            <a href="https://www.spo.go.kr" target="_blank" rel="noreferrer">
              대검찰청
            </a>
            : 국번 없이 1301
          </li>
          <li>
            <a href="https://ecrm.police.go.kr" target="_blank" rel="noreferrer">
              경찰청
            </a>
            : 국번 없이 182
          </li>
        </ul>
      </Section>
      <Section title="12. 처리방침의 변경">
        <p>
          처리방침을 변경하는 경우 시행 7일 전부터 공지사항에 알립니다. 이용자의 권리에 중요한
          변경은 시행 30일 전부터 알립니다.
        </p>
      </Section>
    </>
  );
}
