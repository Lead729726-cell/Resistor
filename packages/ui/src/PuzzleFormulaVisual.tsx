import {useId,useRef,useState,type ReactNode} from 'react';
import type {Part,Placement,Puzzle,PuzzleAssessment} from '../../education/src/circuit-puzzles';
import type {Connections} from '../../education/src/dynamic-puzzles';
import {displayNumber} from '../../calculators/src';
import './puzzle-formula-visual.css';

export type PuzzleFormulaSession={placements:Placement;connections?:Connections;board_revision:number};
export type PuzzleFormulaVisualProps={puzzle:Puzzle;session:PuzzleFormulaSession;assessment:PuzzleAssessment};
type Phase=0|1|2;

// Display-only SI scaling. All electrical results and verdicts come from assessment.
function quantity(value:number|null|undefined,unit:string):string{
 if(value===null||value===undefined||!Number.isFinite(value))return '—';
 const u=unit==='ohm'?'Ω':unit;
 const scales:Record<string,[number,string][]>= {
  'Ω':[[1e6,'MΩ'],[1e3,'kΩ'],[1,'Ω']],
  A:[[1,'A'],[1e-3,'mA'],[1e-6,'µA'],[1e-9,'nA'],[1e-12,'pA']],
  F:[[1,'F'],[1e-3,'mF'],[1e-6,'µF'],[1e-9,'nF'],[1e-12,'pF'],[1e-15,'fF']],
  W:[[1,'W'],[1e-3,'mW'],[1e-6,'µW'],[1e-9,'nW']],
  s:[[1,'s'],[1e-3,'ms'],[1e-6,'µs'],[1e-9,'ns']],
 };
 const scale=value===0?undefined:scales[u]?.find(([factor])=>Math.abs(value)>=factor);
 return `${displayNumber(scale?value/scale[0]:value)} ${scale?.[1]??u}`;
}
function partQuantity(part:Part|undefined):string{
 if(!part)return '아직 비어 있음';
 if(part.kind==='capacitor')return quantity(part.farads,'F');
 if(part.kind==='nmos')return `W ${quantity(part.w_um,'µm')} / L ${quantity(part.l_um,'µm')}`;
 return quantity(part.ohms,'Ω');
}
function Fraction({top,bottom}:{top:ReactNode;bottom:ReactNode}){
 return <span className="pfv-fraction"><span>{top}</span><span>{bottom}</span></span>;
}
function PartMark({kind}:{kind:Part['kind']}){
 return <svg viewBox="0 0 100 40" aria-hidden="true" className="pfv-part-mark">
  {kind==='capacitor'?<path d="M2 20H42 M58 20H98 M42 5V35 M58 5V35"/>:kind==='nmos'?<path d="M2 20H31 M31 5V35 M42 5V35 M42 8H72V1 M42 32H72V39 M98 20H42"/>:<path d="M2 20H16L22 9L32 31L42 9L52 31L62 9L72 31L78 20H98"/>}
 </svg>;
}

/** A view of existing puzzle inputs/results, never a second calculator or simulator. */
export default function PuzzleFormulaVisual({puzzle:p,session:s,assessment:a}:PuzzleFormulaVisualProps){
 const [phase,setPhase]=useState<Phase>(0),[focus,setFocus]=useState('R1'),[mode,setMode]=useState<'primary'|'power'>('primary');
 const tabs=useRef<Array<HTMLButtonElement|null>>([]),uid=useId();
 const dynamic=p.kind==='rc'||p.kind==='nmos';
 const rcAlternate=p.kind==='rc'&&s.connections?.C1?.['+']==='IN';
 const activeMode=dynamic?'primary':mode;
 const activeSlot=p.slots.some(slot=>slot.id===focus&&slot.id!=='X1')?focus:'R1';
 const part=(slot:string)=>p.parts.find(item=>item.id===s.placements[slot]);
 const r1=part('R1'),r2=part('R2'),cap=part('C1'),mos=part('M1');
 const power=a.powers.find(item=>item.slot===activeSlot)??a.powers[0];
 const powerSlot=power?.slot??activeSlot;
 const symbolic=phase===0;
 const term=(slot:string,label:ReactNode,value:ReactNode)=><span className={`pfv-term pfv-${slot.toLowerCase()}`} data-focused={activeSlot===slot}>{symbolic?label:value}</span>;
 const R1=term('R1',<>R<sub>1</sub></>,quantity(r1?.ohms,'Ω'));
 const R2=term('R2',<>R<sub>2</sub></>,quantity(r2?.ohms,'Ω'));
 const C=term('C1',<>C<sub>1</sub></>,quantity(cap?.farads,'F'));
 const Vin=symbolic?<>V<sub>in</sub></>:quantity(p.vin,'V');
 const equationLabel=activeMode==='power'?'저항의 소비 전력':p.kind==='divider'?'출력 전압':p.kind==='series'||p.kind==='led'?'흐르는 전류':p.kind==='parallel'?'등가 저항':p.kind==='rc'?(rcAlternate?'대조 연결의 커패시터 전류':'시간 상수와 커패시터 전류'):'부하 전류와 트랜지스터 모델';
 let equation:ReactNode;
 let spoken:string;
 if(activeMode==='power'){
  const R=term(powerSlot,<>R<sub>{powerSlot.slice(1)}</sub></>,quantity(part(powerSlot)?.ohms,'Ω'));
  equation=<><span>P<sub>{powerSlot}</sub></span><span>=</span>{p.kind==='parallel'?<Fraction top={<span>{symbolic?<>V<sub>in</sub></>:quantity(p.vin,'V')}<sup>2</sup></span>} bottom={R}/>:<><span>{symbolic?'I':quantity(a.current_A,'A')}<sup>2</sup></span><span>×</span>{R}</>}</>;
  spoken=p.kind==='parallel'?`P ${powerSlot} = Vin 제곱 나누기 ${powerSlot}`:`P ${powerSlot} = I 제곱 곱하기 ${powerSlot}`;
 }else if(p.kind==='divider'){
  equation=<><span>V<sub>out</sub></span><span>=</span>{Vin}<span>×</span><Fraction top={R2} bottom={<span className="pfv-sum">{R1}<span>+</span>{R2}</span>}/></>;
  spoken='Vout = Vin 곱하기 R2 나누기 R1 더하기 R2';
 }else if(p.kind==='series'){
  equation=<><span>I</span><span>=</span><Fraction top={Vin} bottom={<span className="pfv-sum">{R1}<span>+</span>{R2}</span>}/></>;
  spoken='I = Vin 나누기 R1 더하기 R2';
 }else if(p.kind==='parallel'){
  equation=<><Fraction top="1" bottom={<>R<sub>eq</sub></>}/><span>=</span><Fraction top="1" bottom={R1}/><span>+</span><Fraction top="1" bottom={R2}/></>;
  spoken='1 나누기 Req = 1 나누기 R1 더하기 1 나누기 R2';
 }else if(p.kind==='led'){
  equation=<><span>I</span><span>=</span><Fraction top={<span className="pfv-sum">{Vin}<span>−</span><span>{symbolic?<>V<sub>f</sub></>:quantity(p.vf,'V')}</span></span>} bottom={R1}/></>;
  spoken='I = Vin 빼기 Vf를 R1으로 나눈 값; LED 순방향 전압 일정 가정';
 }else if(p.kind==='rc'&&!rcAlternate){
  equation=<><span>τ</span><span>=</span>{R1}<span>×</span>{C}</>;
  spoken='타우 = R1 곱하기 C1; 이상 RC의 예측식';
 }else{
  equation=<><span>I<sub>C</sub></span><span>=</span>{C}<span>×</span><Fraction top={<>dV<sub>C</sub></>} bottom="dt"/></>;
  spoken='커패시터 전류 = 커패시턴스 곱하기 커패시터 양단 전압의 시간 변화율; MOS 전류는 실제 모델 해석 필요';
 }
 const result=activeMode==='power'?power?.watts:a.value;
 const resultUnit=activeMode==='power'?'W':a.unit;
 const hasResult=!dynamic&&result!==null&&result!==undefined&&Number.isFinite(result)&&a.topology_complete;
 const stages=['공식','내 부품 값',dynamic?'실행 전 확인':'계산 결과'];
 const selectPhase=(next:Phase)=>{setPhase(next);tabs.current[next]?.focus();};
 return <section className="puzzle-formula-visual" aria-label="회로와 수식 함께 보기" data-testid="puzzle-formula-visual">
  <div className="pfv-heading"><div><p className="pfv-eyebrow">회로 → 수식 → 확인</p><h4>{equationLabel}</h4></div><span className="pfv-revision">보드 r{s.board_revision}</span></div>
  {p.kind==='rc'&&<p className="pfv-topology-note">{rcAlternate?'C의 +핀이 IN에 연결된 대조 회로입니다. OUT의 시간 상수에 τ = RC를 적용하지 않습니다. 커패시터 양단 전압과 전류는 실제 해석으로 확인하세요.':!a.topology_complete?'기본 연결 IN → R → OUT → C → GND를 가정한 예측식입니다. 부품과 핀을 연결하기 전에는 현재 회로에 적용됐다고 판단하지 않습니다.':'IN → R → OUT → C → GND의 이상 1차 RC 예측식입니다. 실제 입력 에지와 모델 조건은 실행 기록에서 확인하세요.'}</p>}
  {!dynamic&&<div className="pfv-modes" role="group" aria-label="확인할 물리량"><button type="button" aria-pressed={activeMode==='primary'} onClick={()=>setMode('primary')}>목표 수치</button><button type="button" aria-pressed={activeMode==='power'} onClick={()=>setMode('power')}>저항의 전력</button></div>}
  <div className="pfv-stages" role="tablist" aria-label="수식 읽는 순서">{stages.map((label,index)=><button key={label} ref={button=>{tabs.current[index]=button;}} type="button" role="tab" id={`${uid}-tab-${index}`} aria-selected={phase===index} aria-controls={`${uid}-panel`} tabIndex={phase===index?0:-1} onClick={()=>setPhase(index as Phase)} onKeyDown={event=>{const next=event.key==='ArrowRight'?(phase+1)%3:event.key==='ArrowLeft'?(phase+2)%3:event.key==='Home'?0:event.key==='End'?2:null;if(next!==null){event.preventDefault();selectPhase(next as Phase);}}}><span>{index+1}</span>{label}</button>)}</div>
  <div id={`${uid}-panel`} className="pfv-stage" role="tabpanel" aria-labelledby={`${uid}-tab-${phase}`} tabIndex={0}>
   {phase!==2?<>
    <div className="pfv-equation" role="math" aria-label={spoken}>{equation}</div>
    <p className="pfv-prompt">{phase===0?'아래 부품을 눌러 회로의 자리와 수식의 같은 기호를 찾아보세요.':dynamic?'지금 꽂은 부품 값입니다. 전압·전류 파형은 실제 해석에서 확인합니다.':'기호 자리에 지금 꽂은 부품 값을 넣었습니다. 다음에서 계산 결과를 확인하세요.'}</p>
   </>:dynamic?<div className="pfv-engine-state"><strong>{a.topology_complete?'연결 입력 완료':'부품·핀 연결 필요'}</strong><p>{a.topology_complete?'아래 실제 해석에서 전압과 전류를 확인하세요.':'비어 있는 부품·핀을 연결한 뒤 실제 해석을 준비하세요.'}</p>{a.missing.length>0&&<p className="pfv-missing">{a.missing.join(' · ')}</p>}</div>:<div className="pfv-result" aria-live="polite"><span>{activeMode==='power'?`${powerSlot} 계산 전력`:'현재 배치의 수식 결과'}</span><strong>{hasResult?quantity(result,resultUnit):'아직 계산할 수 없어요'}</strong>{activeMode==='power'&&power&&<p>표기 정격 {quantity(power.rating,'W')} · {power.within_rating?'정격 이내':'정격 부족'}</p>}{!hasResult&&<p>{a.missing.length?`먼저 ${a.missing.join(' · ')} 자리를 채워 주세요.`:s.placements.X1?'OPEN 가지의 부품을 트레이로 옮긴 뒤 확인하세요.':'현재 배치의 연결과 계산 조건을 확인하세요.'}</p>}{hasResult&&activeMode==='primary'&&<p>목표 {quantity(p.target,p.unit)} · {a.target_met?'목표 수치 범위 안':'목표 수치와 차이 있음'}</p>}</div>}
  </div>
  <div className="pfv-parts" role="group" aria-label="수식에서 강조할 부품">{p.slots.filter(slot=>slot.id!=='X1').map(slot=>{const chosen=part(slot.id),kind=chosen?.kind??slot.accepts??'resistor';const nodes=dynamic?slot.pins?.map(pin=>`${pin.pin}: ${s.connections?.[slot.id]?.[pin.pin]||'미연결'}`).join(' · '):slot.nodes.join(' → ');return <button type="button" key={slot.id} className={`pfv-part pfv-${slot.id.toLowerCase()}`} aria-pressed={activeSlot===slot.id} onClick={()=>setFocus(slot.id)}><span className="pfv-part-top"><b>{slot.id}</b><PartMark kind={kind}/></span><strong>{partQuantity(chosen)}</strong><small>{nodes}</small></button>;})}</div>
  {p.kind==='rc'&&<p className="pfv-secondary-equation">I<sub>C</sub> = C × dV<sub>C</sub>/dt <span>· 전류의 부호는 C의 +핀 → −핀 기준</span></p>}
  {p.kind==='nmos'&&<p className="pfv-secondary-equation"><b className="pfv-m1">M1</b> · W {quantity(mos?.w_um,'µm')} / L {quantity(mos?.l_um,'µm')} <span>· 실제 연결·모델에서 드레인 전류 확인</span></p>}
  <details className="pfv-scope"><summary>수식의 조건과 결과 출처</summary><p>{dynamic?'이 화면은 현재 부품·핀과 모델 관계를 설명합니다. τ의 수치나 MOS 전류를 새로 계산하지 않으며, 실제 전압·전류는 아래 엔진 기록에만 있습니다.':'전기적 수치·정격 비교는 기존 공통 퍼즐 계산 결과를 그대로 표시합니다. 이 화면은 입력이나 판정을 바꾸지 않습니다.'}</p>{p.conditions.map((condition,index)=><p key={index}>{condition}</p>)}{activeMode==='power'&&<p>전력은 각 저항의 값입니다. 표기 정격과의 비교는 실제 온도·열 방출·안전 검증을 대신하지 않습니다.</p>}<p>{dynamic?'연결 준비와 해석 성공은 별도입니다.':'목표 수치와 정격 조건은 별도입니다.'} DRC / LVS / PEX 결과가 아닙니다.</p></details>
 </section>;
}
