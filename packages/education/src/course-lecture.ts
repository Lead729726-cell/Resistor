/** Resistor Edu learner guide. Source: recording-20261115 course plan and screen directions.
 * A reading position or self-review is never a simulation, grading or manufacturing verdict. */
export const lectureRevision='edu-applied-course-20261115.1';
export const lectureStorageKey='resistor.edu.lecture-progress.v1';
export type LectureTarget={activity:'home'|'updates'|'workbook'|'puzzles'|'questions'|'design';missionId?:string;puzzleId?:string;designStep?:number};
export type LectureStep={title:string;body:string;observe:string};
export type CourseLecture={id:string;section:string;title:string;goal:string;target:LectureTarget;steps:LectureStep[];deliverable:string};
type Row=[string,string,string,LectureTarget,string,string[],string,string];
const rows:Row[]=[
 ['L01','시작','이 강의로 만들 결과물',{activity:'home'},'값을 바꾸고 결과의 이유를 설명하는 흐름을 익힙니다.',['학습 홈 열기를 누르고, 퀴즈·공부와 설계·시뮬레이션 중 어느 쪽에서 회로를 직접 바꿀 수 있을지 살펴보세요.','학습 홈을 열고 강의 이어보기를 눌러 이 단계로 돌아오세요.','다른 강의에서 분압을 고르고 관심 있는 강의의 목표를 읽으세요. 뒤로를 누르면 이 설명으로 돌아옵니다.'],'분압·RC·NMOS 실험 기록은 직접 작성할 결과물입니다. 아직 실행하지 않은 예시는 결과로 세지 않습니다.','이번 강의에서 내가 해 보고 싶은 실험 한 가지'],
 ['L02','시작','내 앱의 버전과 인증 확인',{activity:'updates'},'수강 화면과 내가 사용하는 앱을 맞춥니다.',['버전·다운로드 열기를 눌러 현재 버전과 Edu 업데이트 안내를 읽으세요.','내 OS와 CPU에 맞는 설치 파일인지 확인하세요. 개발 화면은 설치된 앱과 구분합니다.','인증이 필요하면 설정의 시리얼·기기에서 직접 처리하세요. 시리얼은 설명이나 답안에 붙여 넣지 않습니다.'],'설치·다운로드·인증은 각각 실제 완료 상태를 확인합니다. 안내를 읽었다고 인증되지는 않습니다.','OS·앱 버전·인증 상태'],
 ['L03','시작','내가 필요한 학습 화면 찾기',{activity:'home'},'워크북과 회로 설계로 들어가는 길을 구분합니다.',['홈의 퀴즈·공부를 누르고 첫 회로 워크북을 선택해 여세요.','홈으로 돌아와 설계·시뮬레이션의 실습 선택 화면을 살펴보세요.','뒤로와 닫기를 사용해 돌아오세요. 작성 중인 기존 프로젝트는 지우지 않습니다.'],'활동을 선택하는 것과 실제로 여는 것은 별도 동작입니다.','워크북 경로와 설계 경로'],
 ['L04','시작','실험 노트와 첫 백업',{activity:'workbook',missionId:'divider'},'기존 기록을 지키면서 별도 실험을 시작합니다.',['기록·백업 → 내보내기·보고서 → JSON 내려받기로 현재 노트를 보관하세요.','이 기록 확인·새 노트에서 프로젝트 ID를 확인하세요. 새 노트가 필요할 때만 백업하고 새 노트를 만드세요.','빈 노트도 JSON으로 저장하고 알아볼 수 있는 이름을 붙이세요.'],'화면을 바꿔도 프로젝트 ID와 저장한 내용이 유지되는지 확인합니다.','P01-divider 시작 JSON과 프로젝트 ID'],
 ['L05','분압','저항을 꽂고 단위 읽기',{activity:'workbook',missionId:'divider'},'회로의 자리와 입력 단위를 먼저 읽습니다.',['위쪽 R1과 아래쪽 R2의 연결 노드를 확인하세요.','Vin은 1.8 V, 두 저항은 각각 10000 Ω로 설정하세요. 10 kΩ와 같은 값입니다.','슬롯과 숫자를 바꾸며 회로 표시가 같은 값을 가리키는지 확인하세요.'],'실시간 수식 미리보기는 저장한 계산 기록과 구분합니다.','전원·R1·R2의 값과 단위'],
 ['L06','분압','기준 결과를 남기기',{activity:'workbook',missionId:'divider'},'같은 저항 두 개의 분압을 계산하고 기록합니다.',['OUT을 GND 기준으로 읽고 두 저항 사이의 위치를 찾으세요.','1.8 V·10 kΩ·10 kΩ 조건에서 계산·기록을 누르세요.','출력 0.9 V와 전류 90 µA를 수식의 분자·분모와 연결해 읽으세요.'],'무부하 이상 저항 계산입니다. 실제 SPICE·DRC·LVS·PEX를 실행한 결과가 아닙니다.','기준 조건과 계산 revision'],
 ['L07','분압','R2만 바꾸고 비교하기',{activity:'workbook',missionId:'divider'},'전압과 전류가 서로 다르게 바뀌는 이유를 설명합니다.',['기준 기록을 남긴 후 R2만 20000 Ω로 바꾸세요.','R1과 전원을 유지한 채 새 조건을 계산·기록하세요.','기준 0.9 V·90 µA와 변경 1.2 V·60 µA를 비교하세요.'],'분압비는 커지지만 전체 저항도 커집니다. 한 변수 변경과 여러 변수 변경을 구분하세요.','전후 두 기록과 내 설명'],
 ['L08','분압','설명·보고서·다시 열기',{activity:'workbook',missionId:'divider'},'다른 사람도 이해할 수 있는 실험 기록을 만듭니다.',['바꾼 조건 → 관찰한 값 → 이유 → 다음 실험 순서로 설명을 쓰세요.','기록·백업 → 내보내기·보고서에서 보고서와 JSON을 확인하세요.','현재 노트를 백업한 후 JSON 기록 다시 열기의 후보를 확인하고 같은 내용을 여세요.'],'파일 선택만으로 복원이 완료되지는 않습니다. 같은 프로젝트 ID·조건·설명을 대조하세요.','분압 보고서와 다시 열 수 있는 JSON'],
 ['L09','연결과 복구','부품과 슬롯 연결하기',{activity:'puzzles',puzzleId:'half-voltage'},'부품을 놓은 자리와 전기적인 노드를 구분합니다.',['01 · 전압을 절반으로를 선택하고 새 퍼즐을 시작하세요.','5 V 조건을 읽고 서로 다른 두 10 kΩ 부품을 R1과 R2에 끼우세요.','VCC → OUT → GND 경로와 열린 가지를 비교한 뒤 회로 확인하기를 누르세요.'],'같은 부품 하나를 두 자리에 동시에 쓸 수는 없습니다. 목표값은 이상 저항 모델 기준입니다.','슬롯·부품·노드 대응 설명'],
 ['L10','연결과 복구','선택·배선·되돌리기',{activity:'design',designStep:2},'회로도에서 연결을 확인하고 잘못된 조작을 복구합니다.',['실습이 없으면 1단계에서 별도 학습 프로젝트를 먼저 만드세요.','2단계의 회로도에서 관찰로 들어가 연습 사본의 핀·넷 이름을 읽으세요.','지원하는 핀 사이의 연결을 바꾸고 Ctrl+Z로 되돌린 뒤 실제 넷을 확인하세요.'],'회로도 선 모양과 실제 핀·넷 연결 정보가 일치하는지 확인합니다.','핀·넷 대응표와 수정 전후 revision'],
 ['L11','연결과 복구','10 Ω와 10 kΩ 구별하기',{activity:'workbook',missionId:'fault'},'값이 이상할 때 단위부터 확인하는 습관을 만듭니다.',['1.8 V·R1 10000 Ω·R2 10 Ω에서 계산해 보세요.','R2만 10000 Ω로 고쳐 다시 계산하세요.','관찰한 증상, 잘못 읽은 단위, 수정 결과를 차례로 설명하세요.'],'첫 결과는 약 1.7982 mV입니다. 이는 단위 실험이며 실제 배선 오류 검사는 아닙니다.','단위 오류 복구 카드'],
 ['L12','연결과 복구','연결 검사와 실제 실행 구분',{activity:'puzzles',puzzleId:'rc-charge'},'검사·실행·이전 결과의 상태를 따로 읽습니다.',['09 · 커패시터 충·방전에서 R·C를 배치하고 핀 연결을 확인하세요.','연결이 빠졌을 때의 안내와 연결 준비됨 상태를 비교하세요.','실제 해석·파형에서 엔진 상태를 읽으세요. 실행하지 않은 파형을 결과로 기록하지 않습니다.'],'도구 없음·실행 오류·연결 오류·과거 revision 결과는 서로 다릅니다.','연결과 실행 상태 판독 메모'],
 ['L13','RC','커패시터와 큰 수식으로 예측',{activity:'workbook',missionId:'rc-c'},'R과 C를 바꾸며 시간 상수의 의미를 익힙니다.',['R 10000 Ω와 C 1e−9 F를 설정하고 τ를 계산하세요.','C만 5e−9 F로 바꾸어 τ가 어떻게 바뀌는지 비교하세요.','실제 퍼즐의 R은 1 kΩ임을 확인하고 별도의 조건으로 적으세요.'],'워크북 τ는 10→50 µs, 1 kΩ 퍼즐은 1→5 µs입니다. 수식 곡선은 엔진 파형이 아닙니다.','RC 예측 조건표'],
 ['L14','RC','R·C를 연결하고 실제 해석',{activity:'puzzles',puzzleId:'rc-charge'},'직접 배치한 RC 회로로 엔진을 실행합니다.',['R1 1 kΩ와 C1 1 nF를 끼우세요.','핀 연결에서 R은 IN–OUT, C는 OUT–GND로 설정하세요.','실제 해석·파형에서 조건을 확인하고 실행하세요. 도구가 없으면 그 이유를 남기세요.'],'실행 성공 때만 run ID·보드 revision과 실제 파형을 기록합니다.','RC 기준 실행 또는 구체적인 실행 불가 사유'],
 ['L15','RC','같은 시간의 전압·전류 비교',{activity:'puzzles',puzzleId:'rc-charge'},'조건을 하나만 바꾸고 같은 기준으로 읽습니다.',['L14에서 저장한 RC 실습을 다시 여세요. 새 퍼즐로 기존 기록을 바꾸지 않습니다.','현재 파형의 같은 시각에서 OUT 전압과 커패시터 전류를 읽으세요.','C만 1→5 nF로 교체하고 새 실행 뒤 같은 입력 구간을 비교하세요.'],'이전 배치의 파형은 현재 결과가 아닙니다. 커서의 시간·단위·전류 부호를 함께 적으세요.','RC 기준·변경 파형 비교 기록'],
 ['L16','RC','RC 선택 이유와 기록 보관',{activity:'puzzles',puzzleId:'rc-charge'},'계산 예측과 엔진 관찰을 분리해 설명합니다.',['같은 RC 세션의 내 설명 남기기를 여세요.','고정한 R, 바꾼 C, 계산 τ, 실제 관찰 시각과 값을 적으세요.','내 설명 저장 후 퍼즐·대화 내보내기로 JSON을 보관하세요.'],'퍼즐 JSON과 워크북 JSON은 서로 다른 기록입니다. 자동으로 합쳐진 보고서라고 가정하지 않습니다.','RC 설명과 실제 퍼즐 JSON'],
 ['L17','트랜지스터','D·G·S·B 연결하기',{activity:'puzzles',puzzleId:'nmos-switch'},'NMOS의 핀과 공정 모델을 읽습니다.',['10 · 트랜지스터로 전하 빼기를 선택하고 별도 실습을 시작하세요.','R 10 kΩ, C 10 fF, NMOS W 0.65 µm/L 0.15 µm를 배치하세요.','R:VCC–OUT, C:OUT–GND, M:D=OUT·G=IN·S=B=GND로 잇습니다.'],'실제 ngspice와 SKY130A nfet_01v8 TT 모델이 필요합니다. 모델이 없으면 수치 결과를 만들지 않습니다.','NMOS 연결표와 모델 조건'],
 ['L18','트랜지스터','입력·출력·드레인 전류 관찰',{activity:'puzzles',puzzleId:'nmos-switch'},'회로와 실제 신호가 어떻게 이어지는지 읽습니다.',['L17의 같은 NMOS 세션을 다시 여세요.','실제 과도해석을 실행하고 완료 상태와 run ID를 확인하세요.','같은 시각의 IN·OUT·드레인 전류를 읽고 풀업 저항의 역할을 설명하세요.'],'실행 전에는 OUT·드레인 전류를 확정하지 않습니다. 실제 모델과 조건을 함께 보관하세요.','NMOS 기준 실행과 관찰'],
 ['L19','트랜지스터','게이트 연결 하나로 대조 실험',{activity:'puzzles',puzzleId:'nmos-switch'},'다른 조건을 유지한 채 연결의 영향을 비교합니다.',['기준 결과를 보관하고 G만 IN에서 GND로 바꾸세요.','대조 연결이라는 점을 기록한 뒤 새 조건을 실제 해석하세요.','기준과 대조 run의 OUT·전류·입력 조건을 비교하세요.'],'목표와 다른 대조 연결과 실행 오류를 구분합니다. 파형을 본 뒤 실제 관찰을 적으세요.','G=IN / G=GND 비교'],
 ['L20','트랜지스터','스위치 결과와 다음 실험',{activity:'puzzles',puzzleId:'nmos-switch'},'실행 근거를 남기고 다음 질문을 만듭니다.',['내 설명 남기기에서 기준·대조 조건과 두 run ID를 정리하세요.','G를 IN으로 복구하면 현재 배치는 바뀌고 이전 결과는 과거 기록임을 확인하세요.','설명을 저장하고 퍼즐·대화 내보내기로 보관하세요. 다음에는 C 하나를 바꾸는 계획을 적으세요.'],'워크북 보고서에 파형이 자동으로 들어가지는 않습니다. 복구 후 다시 실행하지 않았다면 미실행으로 남깁니다.','스위치 기록과 다음 실험 계획'],
 ['L21','설계','설계 7단계의 길 찾기',{activity:'design',designStep:1},'회로·레이아웃·실행·설명을 하나의 프로젝트로 연결합니다.',['1단계에서 지원되는 CMOS inverter 실습과 모델 범위를 읽으세요.','기존 원본을 유지한 채 별도 학습 프로젝트를 시작하세요.','이전·다음으로 이동하며 프로젝트 ID와 각 단계의 역할을 확인하세요.'],'새 프로젝트 시작 자체가 실제 해석 성공을 뜻하지 않습니다.','연결 실습 ID와 단계별 역할'],
 ['L22','설계','소자와 도형을 연결해서 관찰',{activity:'design',designStep:2},'회로의 소자가 레이아웃 어디에 있는지 근거로 찾습니다.',['2단계에서 소자를 선택하고 명시적인 device_id를 확인하세요.','회로도와 레이아웃에서 대응하는 선택 표시를 살펴보세요.','대응 근거가 부족한 도형은 연결 불명이나 후보로 남기세요.'],'가까운 도형이라고 동일 소자로 확정하지 않습니다.','소자·도형 대응표'],
 ['L23','설계','직접 그리는 레이아웃',{activity:'design',designStep:2},'레이어·좌표·크기를 읽으며 도형을 수정합니다.',['2단계의 레이아웃에서 관찰로 편집기에 들어가 별도 연습 사본을 준비하세요.','현재 레이어·그리드·DBU를 확인한 뒤 사각형을 그리세요.','위치나 크기 하나를 바꾸고 Ctrl+Z로 복구하면서 좌표를 대조하세요.'],'도형 편집은 제조 검증이 아닙니다. 기존 프로젝트와 원본 파일을 보존하세요.','레이아웃 연습 사본과 단위 환산'],
 ['L24','설계','파일 재열기와 단면의 범위',{activity:'design',designStep:3},'파일과 3D 표현이 알려주는 범위를 구분합니다.',['실제 앱 편집기의 파일·PDK → EDA 파일 호환에서 새 파일명으로 보관하세요.','별도 프로젝트에서 다시 열어 도형과 메타데이터 보존 범위를 확인하세요.','3단계 적층 정보와 layer mapping·높이 배율·출처를 읽으세요.'],'GDS만으로 재료·두께를 알아낼 수 없습니다. 단순 돌출 3D는 제조 공정 시뮬레이션이 아닙니다.','파일 사본과 표현 범위 표'],
 ['L25','혼자 활용','저장 문제로 복습하기',{activity:'questions'},'한 번 만든 문제와 내 답안을 다시 사용합니다.',['주제와 난이도를 고르고 저장된 문제 하나를 여세요.','먼저 직접 답한 뒤 피드백과 해설을 비교하세요.','틀린 이유를 쓰고 저장 답안과 이전 피드백을 다시 확인하세요.'],'규칙 채점·AI 연습 평가·미채점을 구분합니다. 새 문제 생성 없이 복습할 수 있습니다.','저장 답안과 복습 메모'],
 ['L26','혼자 활용','AI에 좋은 질문 만들기',{activity:'questions'},'AI 설명을 실제 계산과 실행 근거에 연결합니다.',['관찰한 사실 → 사용한 모델 → 판단 근거 → 다음 실험 순서로 질문을 정리하세요.','호출 전에 전송 정보·사용 모델·비용 상한을 읽으세요.','필요하지 않으면 취소하고 저장된 문제와 해설로 진행하세요.'],'AI가 엔진 결과나 공정 수치를 만들어 대신할 수 없습니다. 리그·새 AI 호출은 선택 기능입니다.','질문 초안과 필요한 데이터 목록'],
 ['L27','혼자 활용','같은 전압·다른 전류 만들기',{activity:'workbook',missionId:'divider-ratio'},'두 설계의 조건과 한계를 함께 비교합니다.',['1.8 V에서 10k/10k 기준을 계산·기록하세요.','두 저항을 모두 100k/100k로 바꿔 별도 실험으로 기록하세요.','출력과 전류를 비교하고 부하가 연결되면 무부하 식의 적용 조건이 달라진다고 설명하세요.'],'무부하 OUT은 0.9 V, 전류는 90→9 µA입니다. 두 변수를 바꾼 실험임을 명시하세요.','최종 설계 선택표'],
 ['L28','혼자 활용','내 기록 검토와 다음 출발',{activity:'workbook',missionId:'report'},'설명을 읽고 다시 열 수 있는 결과물로 마무리합니다.',['분압·RC·NMOS의 조건·예측·결과·근거·한계를 각각 확인하세요.','워크북과 퍼즐 JSON을 구분해 보관하고 다시 열기를 확인하세요.','막힌 부분은 앱 버전·재현 순서·오류 문구를 적고 다음 실험 한 가지를 정하세요.'],'실행하지 못한 실습은 그 이유를 남깁니다. 자기 검토는 정답·엔진 PASS가 아닙니다.','보고서·JSON·오류 메모·레이아웃 사본']
];
export const courseLectures:ReadonlyArray<CourseLecture>=rows.map(([id,section,title,target,goal,actions,observe,deliverable])=>({id,section,title,target,goal,deliverable,steps:[
 {title:'무엇을 해 볼까요?',body:goal,observe:'첫 단계 보기에서 이번 강의의 첫 조작을 확인하세요.'},
 ...actions.map((body,i)=>({title:`직접 해보기 ${i+1}`,body,observe:i===actions.length-1?observe:'실습 중 Alt+G를 누르면 이 설명으로 돌아옵니다.'})),
 {title:'내 결과를 확인하기',body:observe,observe:`남길 것: ${deliverable}. 설명과 실행 근거는 해당 실습의 기록에 저장하세요.`}
]}));
export type LectureProgress={schema_version:1;edition:'edu';course_revision:string;lesson_id:string;step:number;started:boolean;reviewed:Record<string,boolean>;updated_at?:string};
export function emptyLectureProgress():LectureProgress{return {schema_version:1,edition:'edu',course_revision:lectureRevision,lesson_id:'L01',step:0,started:false,reviewed:{}};}
export function readLectureProgress(raw:string|null):LectureProgress{
 const fallback=emptyLectureProgress();try{
  const v=JSON.parse(raw||'null');if(!v||v.schema_version!==1||v.edition!=='edu'||v.course_revision!==lectureRevision)return fallback;
  const lesson=courseLectures.find(l=>l.id===v.lesson_id);if(!lesson||v.started!==true)return fallback;
  const time=typeof v.updated_at==='string'?Date.parse(v.updated_at):NaN;
  const hasTimestamp=Number.isFinite(time)&&new Date(time).toISOString()===v.updated_at;
  return {...fallback,lesson_id:lesson.id,step:Number.isSafeInteger(v.step)&&v.step>=0&&v.step<lesson.steps.length?v.step:0,started:true,reviewed:Object.fromEntries(courseLectures.filter(l=>v.reviewed?.[l.id]===true).map(l=>[l.id,true])),...(hasTimestamp?{updated_at:v.updated_at}:{})};
 }catch{return fallback;}
}
export function moveLecture(progress:LectureProgress,lessonId:string,step=0):LectureProgress{
 const lesson=courseLectures.find(l=>l.id===lessonId);if(!lesson)return progress;
 return {...progress,lesson_id:lesson.id,step:Math.max(0,Math.min(lesson.steps.length-1,Number.isInteger(step)?step:0)),started:true};
}
export function reviewLecture(progress:LectureProgress,reviewed:boolean):LectureProgress{return {...progress,reviewed:{...progress.reviewed,[progress.lesson_id]:reviewed}};}
