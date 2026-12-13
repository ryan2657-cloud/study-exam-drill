// =========================================================================
// 0단계 핵심 개념 정리 시각화 포매터 (절제된 3색 포인트 + 오답 키워드 단독 강조)
// - 파란 밑줄 (.hl-blue-line): 핵심 원리·공식
// - 노란 형광펜 (.hl-yellow): 핵심 암기 수치·단위·규격
// - 민트 칩 (.hl-mint): 핵심 조건·방향 결론
// - 빨간 오답 강조 (.hl-trap-wrong): 함정 문장 내 오답 키워드만 단독 강조
// =========================================================================

const SUMMARY_BLUE_CLAUSES = [
  '고도가 높을수록 중력이 약해지므로 천천히 돌고 한 바퀴 도는 시간\\(주기\\)이 길어지며',
  '한반도 상공 높은 각도\\(고앙각\\)에 위성을 집중 배치',
  '전리층 통과 시 생기는 지연 오차를 수학적으로 없앨 수 있습니다',
  '수동적\\(Passive\\) 삼변측량 방식',
  '최소 4개 위성이 필수',
  '반송파의 위상만 180° 확 뒤집는 BPSK 방식',
  '단일 항목 중 가장 큰 오차는 전리층 지연\\(4~5 m\\)',
  '사방으로 넓게 퍼져 있어야 위치 교차점이 정확하게 잡히는데',
  '위성 시계가 지상보다 하루 약 38 μs 빨라지므로',
  '발사할 때부터 시계 기준 주파수를 살짝 낮춰서 쏘아 올립니다',
  '눈금의 1/100까지 정밀하게 추적할 수 있어 각각 3 m, 0\\.3 m 해상도',
  '서로 겹치지 않는 직교성',
  '원하는 위성 신호만 1,023으로 크게 솟아오르고',
  '러시아 GLONASS만 FDMA와 PZ-90을 쓴다는 점',
  '북쪽 고리가 작고 남쪽 고리가 큰 \'비대칭 8자\' 모양',
  '\'공통 오차\'만 지울 수 있습니다',
  '\'고장 시 즉시 경고하는 무결성\\(Integrity\\)\'이 핵심',
  '동일 위성 조합이 유지되는 거리가 짧아 커버리지 반경이 훨씬 좁습니다',
  '수온과 수압이 변해 음속이 꺾이고 음파가 휘어지는\\(굴절\\) 원리',
  '시간 슬롯을 알아서 나누어 쓰는 SOTDMA 방식',
  '진폭이 아니라 시간 변조로 5bit\\(32개 상태\\)를 표현',
  '수치·방향을 살짝 비틀어 재출제',
];

const KEYFACT_BLUE_PATTERNS = [
  '√2\\s*×\\s*제1우주속도\\s*≈\\s*11\\.2\\s*km/s',
  'v_esc\\s*=\\s*√\\([^)]+\\)',
  'v\\s*=\\s*√\\([^)]+\\)',
  'D\\s*=\\s*3\\.79√h',
  'DOP\\s*∝\\s*1\\s*/\\s*체적',
  '2¹⁰\\s*-\\s*1\\s*=\\s*1,023칩',
  '2ⁿ\\s*-\\s*1',
  '300\\s*m\\s*×\\s*1/100\\s*=\\s*3\\s*m',
  '30\\s*m\\s*×\\s*1/100\\s*=\\s*0\\.3\\s*m',
  '24시간\\s*÷\\s*8시간\\s*=\\s*최소\\s*3기',
  '32개\\s*상태\\s*=\\s*2⁵\\s*→\\s*5bit',
  '주파수\\s*제곱에\\s*반비례\\(1/f²\\)',
  '반송파\\s*주파수\\s*편이\\(도플러\\s*효과\\)',
  'Taylor\\s*급수로\\s*선형화',
  '90°\\s*위상\\s*직교\\(Quadrature\\)',
  '180°\\s*반전',
  '두\\s*원시\\s*다항식\\(G1,\\s*G2\\)\\s*출력을\\s*XOR\\(⊕\\)\\s*결합',
  '동일\\s*고유\\s*PN\\s*코드로\\s*역확산\\(Despreading\\)',
  '원지점\\(고도\\s*높음→속도\\s*느림\\)을\\s*고위도에\\s*배치',
  '빠른\\s*영역에서\\s*느린\\s*영역\\(SOFAR\\s*축\\)\\s*쪽으로\\s*굴절',
  '진폭\\s*변조가\\s*아닌\\s*시간\\s*변조',
];

const KEYFACT_MINT_PATTERNS = [
  '약\\s*160\\s*km\\s*이상',
  '공전\\s*속력은\\s*느려지고\\(↓\\),\\s*공전\\s*주기는\\s*길어짐\\(↑\\)',
  '사각뿔\\s*체적\\s*커짐\\(↑\\)\\s*→\\s*DOP\\s*작아짐\\(↓\\)\\s*→\\s*측위\\s*정밀도\\s*우수\\(↑\\)',
  '정지궤도\\(GEO\\)\\s*위성\\s*3기\\s*\\+\\s*경사궤도\\(IGSO\\)\\s*위성\\s*5기',
  '최소\\s*4개\\s*위성\\s*필수',
  '0\\.00455\\s*Hz\\s*낮게\\s*제작·발사',
  'C/A\\s*코드로\\s*먼저\\s*시간\\s*동기화\\s*완료\\s*후\\s*대응\\s*P\\s*코드로\\s*전이',
  '유일하게[^,]+FDMA\\s*방식과\\s*PZ-90\\s*측지계',
  '민간\\s*독립\\s*글로벌\\s*GNSS',
  '중복\\s*주파수\\s*국제\\s*우선권\\s*선점',
  '\'동일\\s*위성\'에만\\s*적용\\s*가능',
  '극지방\\s*보정\\s*불가',
  '실제\\s*공항\\s*GBAS에서는\\s*현재\\s*미사용',
  '크기와\\s*무관하게\\s*모든\\s*여객선',
  '기준점은\\s*지구\\s*질량중심과\\s*일치',
  'PRT\\(펄스\\s*반복\\s*주기\\)와\\s*PW\\(펄스폭\\)가\\s*모두\\s*감소',
  '찬\\s*공기가\\s*아래·따뜻한\\s*공기가\\s*위에\\s*위치',
  '안개·눈보다\\s*강우에\\s*의한\\s*전파\\s*감쇠가\\s*큼',
  '기존\\s*LORAN\\s*펄스에\\s*포함\\s*전송',
  '보정\\s*대상\\s*제외',
  '높은\\s*지향성',
  '약\\s*12시간',
];

const YELLOW_NUM_PATTERNS = [
  'GPS\\s*약\\s*20,200\\s*km',
  '약\\s*36,000\\s*km\\s*/\\s*24시간',
  '약\\s*20,200\\s*km',
  '약\\s*1,500\\s*m/s',
  '약\\s*185\\s*km',
  '약\\s*80\\s*km',
  '약\\s*100~150\\s*해리',
  '약\\s*180~240\\s*km',
  '약\\s*38\\s*μs',
  '약\\s*11\\s*km',
  '약\\s*8\\.0\\s*m',
  '약\\s*8시간',
  '7\\.9\\s*km/s',
  '11\\.2\\s*km/s',
  '154f₀\\s*\\(1575\\.42\\s*MHz[^)]*\\)',
  '120f₀\\s*\\(1227\\.6\\s*MHz[^)]*\\)',
  '1176\\.45\\s*MHz',
  '10\\.23\\s*MHz',
  '1\\.023\\s*MHz',
  '285~325\\s*kHz',
  '108~118\\s*MHz',
  '161\\.975\\s*MHz',
  '162\\.025\\s*MHz',
  '1260~1300\\s*MHz',
  '2000년\\s*5월\\s*1일',
  '50\\s*bps',
  '20\\s*ms',
  '6초\\s*\\(300비트\\)',
  '30초',
  '750초\\s*\\(12\\.5분\\)',
  '4~5\\s*m',
  '\\{-1,\\s*-65,\\s*63\\}',
  '1,023',
  '300\\s*m',
  '30\\s*m',
  '3\\s*m',
  '0\\.3\\s*m',
  '1\\s*ms',
  '3분\\s*주기',
  '6분\\s*주기',
  '총톤수\\s*300톤\\s*이상',
  'RTCA\\s*DO-229',
  'RTCA\\s*DO-246',
  'RTCM\\s*SC-104',
  'WGS-84',
  'PZ-90',
  'CGCS2000',
  'GTRF',
  'CAT-II\\s*/\\s*III',
  'CAT-I',
  '9th\\s*pulse\\(미국\\)',
  'Euro-fix\\(유럽\\)',
  '총\\s*8기',
  'MCS\\)\\s*1개소',
  'GCS\\)\\s*3개소',
  'MS\\)\\s*5개소',
  '해양\\s*기준국\\s*11개소',
  '내륙\\s*기준국\\s*6개소',
];

const SUMMARY_REGEX = new RegExp(`(${SUMMARY_BLUE_CLAUSES.join('|')})`, 'gu');

const PATTERN_FALSE_PHRASES = [
  '~을\\s*피하기\\s*위해',
  '~을\\s*최소화하기\\s*위해',
  '피하기\\s*위해',
  '최소화하기\\s*위해',
  '별도의\\s*전파',
  '분리하여\\s*송신',
  '겹치지\\s*않는',
  '제외하도록',
  'low-pass',
  '실제\\s*거리보다\\s*짧은',
  '실제보다\\s*짧게',
  '24개를\\s*유지하면서',
  '154번',
  '약\\s*20cm',
  '약\\s*2\\s*mm',
  '20ms와\\s*같다',
  '약\\s*300\\s*m/s',
  '-350ps',
  '50∼100해리',
  '50~100해리',
  '진폭이\\s*다른\\s*펄스',
  'AND\\s*연산',
  'C/A\\s*코드와\\s*달리',
  '따뜻한\\s*공기가\\s*아래쪽',
  '높은\\s*주파수의\\s*음파는\\s*에너지가\\s*커져서',
  '가시광선보다\\s*짧은\\s*파장',
  '천정에\\s*위성이\\s*밀집',
  '적도\\s*쪽의\\s*직경이\\s*더\\s*작은',
  '해수면과\\s*해저면의\\s*반복적인\\s*반사',
];

const PATTERN_TRUE_PHRASES = [
  '~뿐만\\s*아니라\\s*~도',
  '뿐만\\s*아니라',
  '으로도\\s*활용된다',
  '~하지만',
  '하지만',
  '~높으나',
  '높으나',
  '~수\\s*있으나',
  '수\\s*있으나',
  '트레이드오프',
  '함께\\s*고려해야\\s*한다',
  '필요하지는\\s*않는다',
  '않을\\s*수도\\s*있다',
  '낮아도',
  '담지\\s*않는다',
  '이용하지\\s*않고',
  '한해서만',
  '종속되지\\s*않고',
];

const PATTERN_COMBINED_REGEX = new RegExp(
  `(${PATTERN_FALSE_PHRASES.join('|')})|(${PATTERN_TRUE_PHRASES.join('|')})`,
  'gu'
);

const FACT_REGEX = new RegExp(
  `(${PATTERN_FALSE_PHRASES.join('|')})|(${PATTERN_TRUE_PHRASES.join('|')})|(${KEYFACT_BLUE_PATTERNS.join('|')})|(${KEYFACT_MINT_PATTERNS.join('|')})|(${YELLOW_NUM_PATTERNS.join('|')})`,
  'gu'
);

const TABLE_REGEX = new RegExp(
  `(${PATTERN_FALSE_PHRASES.join('|')})|(${PATTERN_TRUE_PHRASES.join('|')})|(${KEYFACT_BLUE_PATTERNS.join('|')})|(${KEYFACT_MINT_PATTERNS.join('|')})|(${YELLOW_NUM_PATTERNS.join('|')})`,
  'gu'
);

/**
 * 함정 문장에서 "오답 키워드" 위치만 정밀하게 찾아낸다.
 * 원문 구조는 절대 변경하지 않고, 오답 키워드만 강조할 수 있게 구간을 반환한다.
 */
const EXPLICIT_WRONG_KEYWORDS = [
  '속력이\\s*빨라진다고',
  '독립방식이라고',
  '감시국\\(MS\\)이\\s*위성에\\s*직접\\s*명령을\\s*송신',
  '이전\\s*위치와\\s*현재\\s*위치의\\s*차이\\(Δx/Δt\\)',
  '진폭변조나\\s*90°\\s*위상\\s*회전',
  '한쪽에\\s*좁게\\s*몰릴수록\\s*정밀도가\\s*높아진다',
  'P\\s*코드로\\s*먼저\\s*동기화하고\\s*C/A로\\s*넘어간다',
  'GPS\\(CDMA\\)',
  'GLONASS에\\s*CDMA나\\s*WGS-84',
  'GALILEO(?=가\\s*아니라)',
  '일본\\s*상공에서\\s*속도가\\s*빨라져\\s*윗고리가\\s*크다고',
  '다중경로나\\s*수신기\\s*내부\\s*잡음까지\\s*완벽히\\s*제거',
  '우주\\s*GPS\\s*신호가\\s*선명해진다',
  '전\\s*구간에서\\s*계속\\s*증가\\(또는\\s*감소\\)',
  '소형\\s*여객선은\\s*제외된다',
  '수신기\\s*내부\\s*지연까지\\s*보정',
  '진폭\\s*변조',
  '4bit',
  '대류권으로\\s*치환',
  '고주파가\\s*저주파보다\\s*낮은\\s*위치에서\\s*반사',
  '안테나\\s*높이\\(h\\)에\\s*정비례',
  '따뜻한\\s*공기가\\s*아래에\\s*위치',
  '맞바꾸는',
  '뒤바꾸는',
  '교차\\s*오염',
];

const TRAP_WRONG_REGEX = new RegExp(
  `'([^']+)'|(${EXPLICIT_WRONG_KEYWORDS.join('|')})`,
  'gu'
);

function findTopLevelArrowPos(text) {
  let inQuote = false;
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "'") {
      inQuote = !inQuote;
    } else if (!inQuote) {
      if (ch === '(') depth += 1;
      else if (ch === ')' && depth > 0) depth -= 1;
      else if (depth === 0 && text.slice(i, i + 3) === ' → ') return i;
    }
  }
  return -1;
}

/**
 * 작은따옴표 안의 내용이 '정답' 강조인지 '오답' 강조인지 문맥으로 판별한다.
 * 예: '2배'가 아니라 '√2배' → '2배'만 오답, '√2배'는 정답이므로 오답 강조 제외.
 */
function isQuotedTextRightAnswer(fullText, matchStart, matchEnd) {
  const before = fullText.slice(Math.max(0, matchStart - 28), matchStart);
  const after = fullText.slice(matchEnd, Math.min(fullText.length, matchEnd + 16));

  // "... 아니라 ... '정답'" 패턴
  if (/아니라\s*(?:항상\s+|반대로\s+|속도가\s*느려지는\s+|1\/10인\s+)?$/u.test(before)) {
    return true;
  }
  // "→ ... '정답'" 패턴 (화살표 오른쪽은 정답 영역)
  const arrowPos = findTopLevelArrowPos(fullText);
  if (arrowPos !== -1 && matchStart > arrowPos) {
    return true;
  }
  // "'작을수록' 좋고", "'클수록' 좋다" 등 긍정 서술
  if (/^\s*(?:좋고|좋다|이다|으로\s*굴절|여객선이\s*의무)/u.test(after) && !/아니라/u.test(after)) {
    if (!/(?:속이|바꾸|착각|함정|치환|역전|보낸다고)/u.test(before)) {
      return true;
    }
  }
  return false;
}

/**
 * 텍스트를 모드별(summary | fact | table | trap) 토큰 배열로 무손실 분해한다.
 */
export function tokenizeStudyText(text, mode = 'fact') {
  if (typeof text !== 'string' || !text) return [];

  if (mode === 'trap') {
    const tokens = [];
    let lastIndex = 0;
    const arrowPos = findTopLevelArrowPos(text);
    TRAP_WRONG_REGEX.lastIndex = 0;

    let match;
    while ((match = TRAP_WRONG_REGEX.exec(text)) !== null) {
      const start = match.index;
      const end = TRAP_WRONG_REGEX.lastIndex;

      if (match[1] !== undefined) {
        if (isQuotedTextRightAnswer(text, start, end)) {
          continue;
        }
        if (start > lastIndex) {
          tokens.push({ type: 'text', value: text.slice(lastIndex, start) });
        }
        tokens.push({ type: 'trap_wrong', value: match[0] });
        lastIndex = end;
      } else if (match[2] !== undefined) {
        if (arrowPos !== -1 && start > arrowPos) {
          continue;
        }
        if (start > lastIndex) {
          tokens.push({ type: 'text', value: text.slice(lastIndex, start) });
        }
        tokens.push({ type: 'trap_wrong', value: match[2] });
        lastIndex = end;
      }
    }

    if (lastIndex < text.length) {
      tokens.push({ type: 'text', value: text.slice(lastIndex) });
    }
    return tokens;
  }

  const regex = mode === 'summary' ? SUMMARY_REGEX : mode === 'table' ? TABLE_REGEX : FACT_REGEX;
  const tokens = [];
  let lastIndex = 0;
  regex.lastIndex = 0;

  let match;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }

    if (mode === 'summary') {
      tokens.push({ type: 'blue', value: match[1] });
    } else if (match[1] !== undefined) {
      tokens.push({ type: 'pattern_false', value: match[1] });
    } else if (match[2] !== undefined) {
      tokens.push({ type: 'pattern_true', value: match[2] });
    } else if (match[3] !== undefined) {
      tokens.push({ type: 'blue', value: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ type: 'mint', value: match[4] });
    } else if (match[5] !== undefined) {
      tokens.push({ type: 'yellow', value: match[5] });
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return tokens;
}

/**
 * keyFact 문자열 앞부분의 "부주제: " 구간을 분리한다.
 */
export function splitFactSubhead(factText) {
  if (typeof factText !== 'string') return { subhead: null, body: '' };
  const idx = factText.indexOf(':');
  if (idx <= 0 || idx > 42) {
    return { subhead: null, body: factText };
  }
  const left = factText.slice(0, idx);
  const openParens = (left.match(/\(/g) || []).length;
  const closeParens = (left.match(/\)/g) || []).length;
  if (openParens !== closeParens) {
    return { subhead: null, body: factText };
  }
  return {
    subhead: `${left.trim()}: `,
    body: factText.slice(idx + 1).trimStart(),
  };
}

/**
 * DOM 환경에서 토큰 배열을 안전하게 DocumentFragment로 변환한다.
 */
export function buildFormattedFragment(text, mode = 'fact', doc = globalThis.document) {
  const fragment = doc.createDocumentFragment();
  const tokens = tokenizeStudyText(text, mode);

  for (const token of tokens) {
    if (token.type === 'text') {
      fragment.appendChild(doc.createTextNode(token.value));
    } else if (token.type === 'blue') {
      const span = doc.createElement('span');
      span.className = 'hl-underline';
      span.textContent = token.value;
      fragment.appendChild(span);
    } else if (token.type === 'mint') {
      const span = doc.createElement('span');
      span.className = 'hl-mint';
      span.textContent = token.value;
      fragment.appendChild(span);
    } else if (token.type === 'yellow') {
      const span = doc.createElement('span');
      span.className = 'hl-yellow';
      span.textContent = token.value;
      fragment.appendChild(span);
    } else if (token.type === 'pattern_false') {
      const span = doc.createElement('span');
      span.className = 'hl-pattern-false';
      span.textContent = token.value;
      fragment.appendChild(span);
    } else if (token.type === 'pattern_true') {
      const span = doc.createElement('span');
      span.className = 'hl-pattern-true';
      span.textContent = token.value;
      fragment.appendChild(span);
    } else if (token.type === 'trap_wrong') {
      const span = doc.createElement('span');
      span.className = 'hl-trap-wrong';
      span.textContent = token.value;
      fragment.appendChild(span);
    }
  }

  return fragment;
}

/**
 * 필수 암기 포인트 1건을 "진한 부주제: 내용" 형태로 렌더링한다.
 */
export function buildFormattedFactFragment(factText, doc = globalThis.document) {
  const fragment = doc.createDocumentFragment();
  const { subhead, body } = splitFactSubhead(factText);
  if (subhead) {
    const strong = doc.createElement('strong');
    strong.className = 'fact-subhead';
    strong.textContent = subhead;
    fragment.appendChild(strong);
  }
  fragment.appendChild(buildFormattedFragment(body, 'fact', doc));
  return fragment;
}

/**
 * 시험 출제 함정 1건을 원문 그대로 유지하고 오답 키워드만 강조해 렌더링한다.
 */
export function createFormattedTrapElement(trapText, doc = globalThis.document) {
  const li = doc.createElement('li');
  li.className = 'trap-item-row';

  const icon = doc.createElement('span');
  icon.className = 'trap-row-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = '⚠';
  li.appendChild(icon);

  const body = doc.createElement('span');
  body.className = 'trap-row-text';
  body.appendChild(buildFormattedFragment(trapText, 'trap', doc));
  li.appendChild(body);

  return li;
}

/**
 * 선지 텍스트를 원문 무손실로 분해해 거의 거짓(빨강) / 거의 참(파랑) 패턴 토큰으로 반환한다.
 */
export function tokenizePatternText(text) {
  if (typeof text !== 'string' || !text) return [];
  const tokens = [];
  let lastIndex = 0;
  PATTERN_COMBINED_REGEX.lastIndex = 0;

  let match;
  while ((match = PATTERN_COMBINED_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    if (match[1] !== undefined) {
      tokens.push({ type: 'pattern_false', value: match[1] });
    } else if (match[2] !== undefined) {
      tokens.push({ type: 'pattern_true', value: match[2] });
    }
    lastIndex = PATTERN_COMBINED_REGEX.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return tokens;
}

/**
 * 선지 텍스트에서 패턴 신호(likely_false / likely_true)를 자동 감지한다.
 */
export function detectPatternSignal(text) {
  const tokens = tokenizePatternText(text);
  const falseHits = tokens.filter((t) => t.type === 'pattern_false').map((t) => t.value);
  const trueHits = tokens.filter((t) => t.type === 'pattern_true').map((t) => t.value);

  if (falseHits.length > 0) {
    return {
      signal: 'likely_false',
      matched: falseHits,
      defaultHint: `빨간 신호(거짓 가능성↑): '${falseHits.join("', '")}' 표현은 이번 시험에서 거짓 함정으로 반복 출제된 패턴입니다.`,
    };
  }
  if (trueHits.length > 0) {
    return {
      signal: 'likely_true',
      matched: trueHits,
      defaultHint: `파란 신호(참 가능성↑): '${trueHits.join("', '")}' 같은 균형·제약 표현은 이번 시험에서 100% 참 선지로 출제된 패턴입니다.`,
    };
  }
  return { signal: null, matched: [], defaultHint: '' };
}

/**
 * 채점 화면 선지 텍스트에서 거의 거짓(빨강) / 거의 참(파랑) 패턴 구문을 하이라이트한다.
 */
export function buildPatternHighlightedFragment(text, doc = globalThis.document) {
  const fragment = doc.createDocumentFragment();
  const tokens = tokenizePatternText(text);

  for (const token of tokens) {
    if (token.type === 'text') {
      fragment.appendChild(doc.createTextNode(token.value));
    } else if (token.type === 'pattern_false') {
      const span = doc.createElement('span');
      span.className = 'hl-pattern-false';
      span.textContent = token.value;
      fragment.appendChild(span);
    } else if (token.type === 'pattern_true') {
      const span = doc.createElement('span');
      span.className = 'hl-pattern-true';
      span.textContent = token.value;
      fragment.appendChild(span);
    }
  }
  return fragment;
}

/**
 * 패턴 스피드 찍기(풀이 전)에서 정답 색깔을 숨긴 채 핵심 특징 구문만 진하게 표시한다.
 */
export function buildPatternClueFragment(text, doc = globalThis.document) {
  const fragment = doc.createDocumentFragment();
  const tokens = tokenizePatternText(text);

  for (const token of tokens) {
    if (token.type === 'text') {
      fragment.appendChild(doc.createTextNode(token.value));
    } else {
      const strong = doc.createElement('strong');
      strong.className = 'hl-pattern-clue';
      strong.textContent = token.value;
      fragment.appendChild(strong);
    }
  }
  return fragment;
}
