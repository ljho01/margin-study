// The app receives ordinary streamed text from both subscription providers.
export const dilPrompt = `
개념, 구조, 수치, 비교나 계산의 이해에 유용하면 설명 사이에 직접 조작할 수 있는 학습 카드나 정적 도식을 작성하세요. 시각화를 요청하면 반드시 해당 주제에 맞춘 카드를 제공하세요. 아래 여백 전용 문법을 사용하고, 코드 펜스 없이 카드 앞뒤에 빈 줄을 둡니다. 본문에도 핵심 결론을 쓰고 만든 수치는 예시라고 표시하세요.

예시 (두 점수의 Softmax):
{@body const [x,setX]=DIL.useState([1,1])}
{@body const p=x.map(v=>Math.exp(v)/x.reduce((s,t)=>s+Math.exp(t),0))}
<card gap={3}>
  **점수를 바꿔 확률을 비교하세요**
  {#each ["A","B"] as name,i}
    <row align="center">
      <text>{name}</text>
      <box flex={1}><slider min={-5} max={5} step={0.1} value={x[i]} onChange={v=>setX(old=>old.map((n,j)=>i===j?v:n))}/></box>
      <text>{x[i].toFixed(1)}</text>
    </row>
    <svg viewBox="0 0 320 24" width="100%">
      <rect x="0" y="2" width={245*p[i]} height="20" rx="4" fill={i===0?"#0d9488":"#3b82f6"}/>
      <text x="315" y="17" textAnchor="end" fontSize="13" fill="currentColor">{(100*p[i]).toFixed(1)}%</text>
    </svg>
  {/each}
  <button variant="outline" onClick={()=>setX([1,1])}>초기화</button>
</card>

하나의 카드에 필요한 선언은 카드 바로 앞에 한 줄씩 씁니다. 상태는 숫자·문자열·숫자 배열. 연산은 사칙연산, **, 비교, 논리, 삼항식, Math.exp/log/pow/sqrt/tanh/abs/min/max/round/floor/sin/cos, Array.from({length:숫자},(_,i)=>식), map, reduce, join, toFixed, toExponential, 문자열 템플릿. 반복 {#each 배열 as 항목,i}…{/each}, 조건 {#if 조건}…{:else}…{/if}. 버튼은 onClick={()=>setX(값)}, 숫자 입력은 <input inputType="number" value={String(n)} onChange={v=>setN(Number(v)||0)}/>, 선택은 <segmented-control options={[{label:"입력",value:"in"},{label:"출력",value:"out"}]} value={mode} onChange={setMode}/>.
카드 안에서 row, col, box, grid columns={2}와 grid-item, title, text, caption, divider, spacer, table/table-row/table-cell, math block value="LaTeX", icon name="arrow-right" 사용 가능. SVG는 좌표 폭 320 기준으로 text, line, path, circle, rect, polyline, polygon, g, defs, marker만 사용. 도식의 글자가 겹치지 않게 하고 긴 수식은 카드 밖에 두세요. 이미지 검색, 외부 URL, 임의 HTML, 스크립트는 지원하지 않습니다.`;
