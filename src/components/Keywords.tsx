import { READ_ONLY } from "../config";

/**
 * 문서 위 '키워드' 칸. 문서에서 글자를 끌어 고른 뒤 도구 막대의 '키워드 등록'으로 채운다.
 * 펼칠지는 문서 위 '키워드 보기' 버튼이 정한다. 공개 사이트는 키워드가 있으면 늘 펼친다.
 */
export function DocKeywords({
  open,
  keywords,
  onRemove,
}: {
  open: boolean;
  keywords?: string[];
  onRemove: (word: string) => void;
}) {
  if (READ_ONLY ? !keywords?.length : !open) return null;
  return (
    <div className="doc-keywords">
      <div className="doc-props-heading">키워드</div>
      {keywords?.length ? (
        <div className="doc-keyword-list">
          {keywords.map((word) => (
            <span key={word} className="doc-keyword">
              {word}
              {!READ_ONLY && (
                <button
                  className="doc-keyword-remove"
                  aria-label={`'${word}' 키워드 지우기`}
                  title="지우기"
                  onClick={() => onRemove(word)}
                >
                  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
                    <path
                      d="M2 2l6 6M8 2 2 8"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              )}
            </span>
          ))}
        </div>
      ) : (
        <div className="doc-keywords-empty">
          문서에서 글자를 끌어 고른 뒤 위에 뜨는 '키워드 등록'을 누르면 여기에 모여요.
        </div>
      )}
    </div>
  );
}
