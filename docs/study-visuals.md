# 여백의 대화형 학습 카드

## 관찰한 동작

2026-12-13 Aside에서 셀프어텐션 학습 대화의 화면과 DOM을 확인했다. 긴 대화는 화면 주변의 답변만 마운트하므로 맨 위까지 이전 메시지를 불러온 뒤 확인했다.

- 답변 단위의 `data-dil-response` 아래에 문장, 제목, 수식, 카드가 함께 있었다. 카드 안에는 `data-d-component`가 row, grid, box, table, button, slider 등인 요소가 중첩됐다. 관찰한 정적 도식은 `img`에 SVG 데이터 URL을 넣은 형태였다.
- 첫 답변의 Attention 카드는 스케일링된 점수 세 개, Softmax 막대, Value 가중합 식, 초기화 버튼을 한곳에 묶었다. 예시 점수 [1.60, 1.10, 1.79] 옆에 [35.5%, 21.5%, 43.0%]가 표시됐다. 반올림된 화면 수치와 내부 계산값에는 차이가 있을 수 있다.
- 임베딩 카드에서 apple → dog를 누르면 길이 7인 원핫 벡터의 1이 두 번째 칸으로 이동하고 결과가 [0.8, 1.2, 2.8, 1.8, 2.1]로 바뀌었다.
- Weight Tying 카드의 첫 슬라이더를 2.0 → 1.9로 한 칸 내리면 마지막 토큰의 logit이 2.8 → 2.7, 확률이 51.8% → 50.4%로 변했다. 반대 방향으로 조작하면 원래 값으로 돌아왔다.
- GPT-3 데이터 구성과 LAMBADA처럼 조작이 필요 없는 설명에도 표와 비율 비교 카드가 섞여 있었다.

## 실제 대화 조회 페이로드

Aside에서 지정된 대화의 이전 메시지를 스크롤로 불러올 때 브라우저가 받은 응답 10개를 조사했다. 표본은 서로 다른 assistant 최종 메시지 46개다. 원문 대화와 식별자는 저장소에 포함하지 않았다.

| 관찰 항목 | 답변 수 |
| --- | ---: |
| metadata.model_dil_v2 | 46 |
| card | 41 |
| svg | 31 |
| DIL.useState | 9 |
| slider | 5 |
| button | 4 |
| segmented-control | 1 |

태그별 집계는 겹칠 수 있다. 이 비율은 해당 대화에서 확보한 표본에만 해당한다.

### 한 답변에 함께 전송된 표현들

이전 메시지 조회 응답의 최상위 키는 `messages`, `safe_urls`, `blocked_urls`, `page_info`였다. 첫 셀프어텐션 답변은 `channel=final`, `content.content_type=text`였다.

| 메시지 내부 경로 | 확인한 내용 |
| --- | --- |
| `content.parts[]` | Markdown과 수식 사이에 card, row, box, svg, slider, math, button 태그가 들어간 텍스트. 중괄호 표현식, `{@body …}` 선언과 `{#each … as t,i}…{/each}` 반복문 포함 |
| `metadata.model_dil_v2.code` | 원문에 대응하는 JS 형태의 렌더 코드. `DIL.render`, `__dil.jsx`, `__dil.Fragment`, `DIL.useConstants`, `DIL.useAppData`, `DIL.useState`, 예외 시 대체값을 돌려주는 `__dilSafe` 확인 |
| `metadata.model_dil_v2.constants` | 첫 답변은 키 329개. 렌더 코드가 숫자 문자열 키로 본문과 속성값 참조 |
| `metadata.model_dil_v2.fallbackMarkdown` | 같은 답변의 Markdown 대체본. 첫 답변에는 svg 태그와 DIL.useState가 빠져 있었다. fallbackMarkdownVersion은 1 |
| `metadata.model_dil_v2.appData.opGenui` | componentResults, interactionSurface, modelDataBindings 키 확인 |
| `metadata.view_state.root` | 렌더 코드의 상태 키에 대응하는 저장값. 일부 메시지는 view_state가 빈 객체였다 |

### 슬라이더 한 번이 여러 요소에 반영되는 과정

첫 답변의 원문에는 `{@body const [scores,setScores]=DIL.useState([0,1.099,1.792])}`가 있었다. 대응하는 렌더 코드에는 상태 키 `scores`가 추가됐다. 원문의 반복문은 렌더 코드에서 배열의 map과 요소 생성 호출로 표현됐다.

1. 점수 슬라이더는 최솟값 -3, 최댓값 5, 간격 0.1이다. onChange는 바뀐 인덱스의 값만 새 값으로 치환한다.
2. scores에서 각 지수값을 지수합으로 나눠 weights를 구한다. 점수 라벨은 소수 둘째 자리까지, 확률은 백분율 소수 첫째 자리까지 표시한다.
3. 같은 가중치 w로 막대 너비를 100w%, SVG 연결선 굵기를 1+8w, 불투명도를 0.3+0.7w로 지정한다. math 태그의 가중합 수식도 이 배열을 참조한다.
4. 초기화 버튼은 선언된 초기 배열로 복원한다. 읽어 온 상태와 초기값을 구별해야 한다.

| 예시 | 원문의 초기값 | 조회 응답의 view_state.root |
| --- | --- | --- |
| Attention scores | [0, 1.099, 1.792] | [1.6, 1.099, 1.792] |
| Weight Tying h | [0.1, 0.9, 0.8] | [2, 0.9, 0.8] |
| 단어 선택 idx | 3 | 0 |

조회된 scores로 계산하면 화면의 35.5%, 21.5%, 43.0%가 나온다. 화면에 반올림해 표시한 점수를 다시 계산에 쓰면 결과가 달라질 수 있다.

### 여백 설계에 주는 의미

이 대화에서는 일반 본문도 같은 렌더 표현을 갖는다. 도메인별 카드만으로는 여러 출력이 상태를 공유하는 임의의 도식을 표현하기 어렵다. 확장할 때는 레이아웃 트리, SVG 기본 도형, 이름이 있는 상태, 계산식과 이벤트를 분리하고 상태는 메시지별로 저장한다. 예를 들어 선택 인덱스 하나를 표의 행 강조와 결과 벡터가 공유할 수 있다. 계산식은 지원 연산만 해석하고 외부 JS를 Tauri WebView에서 직접 실행하지 않는다. 구문 오류가 나면 해당 블록만 대체 Markdown으로 표시한다.

관찰 범위는 저장된 대화 조회다. 실시간 생성 스트림의 이벤트 순서, 모델의 최초 출력, 컴파일 위치, 상태 저장 요청의 시점, 구독 API에서 동일 필드가 제공되는지는 확인하지 않았다. 아래는 여백에서 현재 구현한 독립 규격이다.

## 여백의 처리 경로

`use-study.ts`에서 두 제공자가 공유하는 `chatPrompt`에 카드 작성 예시를 넣는다. 응답은 기존 메시지 문자열로 보관한다. `ChatPanel`에서 AI 답변에만 TanStack Markdown 확장을 켠다. `visual.ts`는 닫는 줄까지 기다렸다가 JSON의 종류, 문자열 길이, 숫자 범위, 행렬 차원을 검사한다. `StudyVisual`이 허용된 React 요소를 만들며 모델이 쓴 HTML, 스크립트, SVG를 실행하지 않는다. 새 도구 호출이나 Tauri 권한은 필요 없다.

슬라이더 값을 바꾸면 앱이 점수에서 최댓값을 빼고 지수화한 뒤 그 합으로 나눠 확률을 구한다. 가중합에는 반올림 전 확률을 쓴다. 선택과 슬라이더 상태는 카드 안에만 남으며 다시 열면 초기값으로 돌아간다. 하단 페이지 해설에는 적용하지 않았다.

## 예시

앞뒤에 빈 줄을 두고 블록 내부에는 빈 줄을 넣지 않는다. labels 순서가 행 순서다. 한 카드에 최대 12행, 12열, JSON 8192자까지 허용한다.

```text
:::visual
{"kind":"attention","title":"어느 단어를 더 참고할까?","labels":["나는","사과를","먹었다"],"scores":[1.6,1.1,1.79],"rows":[[1,0],[0,1],[1,1]],"caption":"가상의 Value 벡터로 계산합니다. 점수를 조절해 보세요."}
:::

:::visual
{"kind":"lookup","title":"단어에서 벡터 찾기","labels":["apple","dog","run"],"rows":[[0.5,2.1],[0.8,1.2],[0.1,0.8]],"caption":"단순화한 예시입니다. 단어를 눌러 행을 바꿔 보세요."}
:::

:::visual
{"kind":"logits","title":"출력 벡터로 다음 단어 예측하기","labels":["나는","사과","먹었다","샀다"],"vector":[2,0.9,0.8],"rows":[[1,0,0],[0,1,0],[0,1,1],[1,0,1]],"caption":"예시입니다. h1을 1.9로 내리면 마지막 확률은 50.4%가 됩니다."}
:::

:::visual
{"kind":"flow","title":"다음 토큰을 예측하는 과정","labels":["토큰 ID","임베딩 조회","Transformer","출력층","Softmax"]}
:::

:::visual
{"kind":"bars","title":"다음 단어의 확률 (%)","labels":["초코","강아지","민수","기타"],"values":[85,8,5,2],"caption":"가상 예시입니다."}
:::

:::visual
{"kind":"matrix","title":"토큰별 참고 비율","labels":["나는","걷는다"],"rows":[[0.8,0.2],[0.3,0.7]],"caption":"예시입니다. 행은 Query, 열은 같은 순서의 Key입니다."}
:::
```

## 검증 범위

`bun test src/lib/visual.test.tsx`는 카드 출력, Markdown과 수식 혼합, 스트리밍, 잘못된 데이터, 수치 회귀를 검사한다. 실제 구독 모델의 출력 성공률과 Tauri WebView에서의 동작은 별도 검증 대상이다. 임의 배치 SVG와 자유로운 복합 위젯은 지원하지 않는다.
