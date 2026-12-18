import {useRef,useState,type DragEvent,type PointerEvent} from 'react';
import type {Mission,MissionDraft} from '../../education/src/course-workbook';
import {courseBenchKind,courseBenchParts,courseBenchPreview,courseBenchValue,coursePartChoices,coursePartDragType,encodeCoursePart,readCoursePartDrop} from '../../education/src/course-interactive';
import {engineeringValue,isCurrentRun,resultLabel} from '../../education/src/course-experiments';
import './course-interactive-bench.css';

type Props={mission:Mission;draft:MissionDraft;onInput:(id:string,value:string)=>void;onRecord?:()=>void;focusInput?:string;readOnly?:boolean};
const value=(number:number|string,unit:string)=>{const v=engineeringValue(number,unit);return `${v.value}${v.unit?' '+v.unit:''}`;};
function Fraction({top,bottom}:{top:string;bottom:string}){return <span className="cib-fraction"><span>{top}</span><span>{bottom}</span></span>;}

export default function CourseInteractiveBench({mission,draft,onInput,onRecord,focusInput,readOnly=false}:Props){
 const firstInput=mission.inputs.find(input=>input.unit==='Ω'||input.unit==='F')?.id??mission.inputs[0]?.id??'';
 const [selection,setSelection]=useState({mission:mission.id,id:focusInput??firstInput}),[notice,setNotice]=useState('');
 const pointerPart=useRef<{pointerId:number;x:number;y:number;unit:string;value:number;moved:boolean}|null>(null),suppressPartClick=useRef(false);
 const kind=courseBenchKind(mission),parts=courseBenchParts(mission,draft),preview=courseBenchPreview(mission,draft),last=draft.runs.at(-1);
 const selectedId=focusInput??(selection.mission===mission.id&&mission.inputs.some(input=>input.id===selection.id)?selection.id:firstInput);
 const field=mission.inputs.find(input=>input.id===selectedId),editable=(id:string)=>!readOnly&&(!focusInput||focusInput===id);
 const number=(id:string)=>courseBenchValue(draft.inputs[id]??'',mission.inputs.find(input=>input.id===id)?.unit??'');
 const choose=(id:string)=>{if(!editable(id))return;setSelection({mission:mission.id,id});setNotice('');};
 const insert=(id:string,raw:string)=>{if(!editable(id))return;onInput(id,raw);setSelection({mission:mission.id,id});setNotice(`${mission.inputs.find(input=>input.id===id)?.label??id}: ${raw.trim()?numberFrom(raw,id):'부품을 뺐습니다. 값을 넣어야 계산할 수 있습니다.'}`);};
 const numberFrom=(raw:string,id:string)=>courseBenchValue(raw,mission.inputs.find(input=>input.id===id)?.unit??'');
 const drop=(event:DragEvent<HTMLButtonElement>,id:string)=>{event.preventDefault();if(!editable(id))return;const next=readCoursePartDrop(event.dataTransfer.getData(coursePartDragType),mission,id);if(next===null){setNotice('이 자리에 맞는 저항 또는 커패시터를 골라 주세요.');return;}insert(id,next);};
 const beginPointerPart=(event:PointerEvent<HTMLButtonElement>,unit:string,partValue:number)=>{
  if(event.button!==0)return;event.currentTarget.setPointerCapture(event.pointerId);event.currentTarget.focus();suppressPartClick.current=false;
  pointerPart.current={pointerId:event.pointerId,x:event.clientX,y:event.clientY,unit,value:partValue,moved:false};
 };
 const movePointerPart=(event:PointerEvent<HTMLButtonElement>)=>{
  const part=pointerPart.current;if(!part||part.pointerId!==event.pointerId)return;
  if(Math.hypot(event.clientX-part.x,event.clientY-part.y)>6&&!part.moved){part.moved=true;setNotice('부품을 회로의 자리에 놓으세요.');}
 };
 const finishPointerPart=(event:PointerEvent<HTMLButtonElement>)=>{
  const part=pointerPart.current;if(!part||part.pointerId!==event.pointerId)return;pointerPart.current=null;
  if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  if(!part.moved)return;suppressPartClick.current=true;
  const slot=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>('[data-cib-slot]');
  const board=event.currentTarget.closest('.course-interactive-bench'),id=slot?.dataset.cibSlot;
  if(id&&board?.contains(slot!)){const next=readCoursePartDrop(encodeCoursePart(part.unit,part.value),mission,id);if(next!==null&&editable(id)){insert(id,next);return;}}
  setNotice('맞는 자리에 놓으세요. 값을 누르면 선택한 자리에 바로 꽂힙니다.');
 };
 if(kind==='unavailable')return <section className="course-interactive-bench cib-unavailable" aria-label="실습 실행 범위"><h3>{mission.id==='nmos'?'트랜지스터는 실제 연결 실습에서':'내 실험을 설명하고 보관하기'}</h3>{mission.id==='nmos'&&<div className="cib-pin-map"><span>D → OUT</span><span>G → IN</span><span>S · B → GND</span></div>}<p>{mission.diagnosis}</p><p className="cib-scope">여기서는 전기적 결과를 만들지 않습니다. 실제 실행 기록 또는 자신의 관찰을 사용하세요.</p></section>;
 const positions:Record<string,{left:string;top:string}> = kind==='divider'?{r1:{left:'43%',top:'29%'},r2:{left:'43%',top:'68%'}}:kind==='rc'?{resistance:{left:'39%',top:'30%'},capacitance:{left:'72%',top:'65%'}}:Object.fromEntries(parts.map((part,index)=>[part.inputId,{left:`${18+index*21}%`,top:'48%'}]));
 const vout=preview.result?.primaryValue,valid=preview.status==='preview'&&preview.result;
 return <section className="course-interactive-bench" aria-label="직접 꽂는 회로판" data-testid="course-interactive-bench" data-kind={kind}>
  <div className="cib-heading"><div><h3>{kind==='divider'?'전압을 나누는 회로':kind==='rc'?'시간을 만드는 R · C':'직렬로 더하는 저항'}</h3></div><span className="cib-status">{readOnly?'현재 조건 관찰':focusInput?`${field?.label??'선택한 값'}만 변경`:'자리 선택 → 값 변경'}</span></div>
  <div className="cib-board" data-kind={kind}>
   <svg viewBox="0 0 720 360" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    {kind==='divider'?<><path d="M100 55H310V305H100V55 M310 175H590"/><circle cx="310" cy="175" r="6"/><circle cx="100" cy="175" r="25" className="cib-source"/><text x="100" y="168" textAnchor="middle">+</text><text x="100" y="191" textAnchor="middle">−</text><path d="M86 315h28m-23 8h18m-13 8h8"/><text x="337" y="168">OUT</text><text x="110" y="349">GND · 0 V</text><text x="120" y="42">IN</text></>:
     kind==='rc'?<><path d="M70 108H518V305H70V108"/><circle cx="70" cy="200" r="24" className="cib-source"/><path d="M54 208h10v-16h16v16h8 M518 108h110"/><circle cx="518" cy="108" r="6"/><text x="540" y="96">OUT</text><text x="36" y="70">입력 조건 미지정</text><text x="88" y="336">이상 1차 RC · 시간 상수만 계산</text></>:
     <><path d="M28 173H692"/><circle cx="28" cy="173" r="5"/><circle cx="692" cy="173" r="5"/><text x="26" y="118">A</text><text x="680" y="118">B</text><text x="360" y="282" textAnchor="middle">전원 없음 · 등가 저항만 계산</text></>}
   </svg>
   {parts.map(part=>{
    const omitted=kind==='series'&&part.value.trim()!==''&&Number(part.value)===0,empty=!part.value.trim(),selected=selectedId===part.inputId;
    return <button key={part.inputId} type="button" className={`cib-slot ${selected?'is-selected':''} ${empty?'is-empty':''} ${omitted?'is-omitted':''}`} style={positions[part.inputId]} data-cib-slot={part.inputId} aria-label={`${part.label} 자리: ${empty?'비어 있음':omitted?'미사용':number(part.inputId)}`} aria-pressed={selected} aria-disabled={!editable(part.inputId)} disabled={!editable(part.inputId)} onClick={()=>choose(part.inputId)} onDragOver={event=>{if(editable(part.inputId)){event.preventDefault();event.dataTransfer.dropEffect='copy';}}} onDrop={event=>drop(event,part.inputId)}>
     <small>{kind==='series'?part.inputId.toUpperCase():part.label}</small><span className={`cib-part-symbol ${part.kind}`} aria-hidden="true">{part.kind==='capacitor'?'─┃ ┃─':'─▰─'}</span><strong>{empty?'빈 자리':omitted?'미사용':number(part.inputId)}</strong>
    </button>;
   })}
   {kind==='divider'&&<><button type="button" className="cib-source-control" disabled={!editable('vin')} onClick={()=>choose('vin')} aria-pressed={selectedId==='vin'} aria-label={`입력 전압 선택: ${number('vin')}`}><small>입력 전압</small><b>{number('vin')}</b></button><div className="cib-meter"><small>OUT · 접지 기준</small><strong>{valid?value(vout!,'V'):'—'}</strong><span>{valid?'수식 미리보기':'입력 확인 필요'}</span></div></>}
  </div>
  {!readOnly&&field&&<div className="cib-controls">
   <div className="cib-input"><label htmlFor={`cib-input-${mission.id}`}>{field.label}<span>입력 단위 {field.unit}</span></label><input id={`cib-input-${mission.id}`} type="number" step="any" inputMode="decimal" value={draft.inputs[field.id]??''} onChange={event=>{onInput(field.id,event.target.value);setNotice('');}} aria-describedby={`cib-unit-${mission.id}`}/><small id={`cib-unit-${mission.id}`}>{number(field.id)}{field.unit==='F'?' · 1 nF = 0.000000001 F':field.unit==='Ω'?' · 1 kΩ = 1000 Ω':''}</small></div>
   {parts.some(part=>part.inputId===field.id)&&<div className="cib-tray" aria-label={`${field.label} 부품 트레이`}><p>값을 누르면 <b>{field.label}</b>에 꽂힙니다. {!focusInput&&' 다른 자리로 끌어 놓을 수도 있습니다.'}</p><div className="cib-part-options">{coursePartChoices(mission,field.id).map(partValue=><button type="button" draggable={false} onKeyDown={()=>{suppressPartClick.current=false;}} onPointerDown={event=>beginPointerPart(event,field.unit,partValue)} onPointerMove={movePointerPart} onPointerUp={finishPointerPart} onPointerCancel={()=>{pointerPart.current=null;suppressPartClick.current=true;}} key={partValue} className={draft.inputs[field.id]?.trim()&&Number(draft.inputs[field.id])===partValue?'is-held':''} aria-pressed={!!draft.inputs[field.id]?.trim()&&Number(draft.inputs[field.id])===partValue} onClick={()=>{if(suppressPartClick.current){suppressPartClick.current=false;return;}insert(field.id,String(partValue));}}>{partValue===0?'미사용 · 0':courseBenchValue(partValue,field.unit)}</button>)}</div><div className="cib-tray-actions"><button type="button" disabled={!draft.inputs[field.id]?.trim()} onClick={()=>insert(field.id,'')}>부품 빼기</button></div></div>}
  </div>}
  {notice&&<p className="cib-notice" role="status">{notice}</p>}
  <div className="cib-formula" aria-label="값을 대입한 공식">
   <small>같은 공식을 입력값에 대입합니다</small>
   {kind==='divider'?<><div className="cib-equation"><span>V<sub>OUT</sub> = V<sub>IN</sub> ×</span><Fraction top="R₂" bottom="R₁ + R₂"/></div><div className="cib-equation cib-substitution"><span>= {number('vin')} ×</span><Fraction top={number('r2')} bottom={`${number('r1')} + ${number('r2')}`}/></div></>:
    kind==='rc'?<><div className="cib-equation">τ = R × C</div><div className="cib-equation cib-substitution">= {number('resistance')} × {number('capacitance')}</div></>:
    <><div className="cib-equation">R<sub>eq</sub> = R₁ + R₂ + R₃ + R₄</div><div className="cib-equation cib-substitution">= {parts.map(part=>number(part.inputId)).join(' + ')}</div></>}
   {valid?<div className="cib-answer"><strong>{value(preview.result!.primaryValue,preview.result!.primaryUnit??'')}</strong><span>{resultLabel(preview.result!.primaryLabel)} · 현재 입력의 수식 값</span></div>:<p className="cib-invalid" role="alert">{preview.message}</p>}
   {valid&&<div className="cib-secondary">{preview.result!.secondary?.map(item=><span key={item.label}>{resultLabel(item.label)} <b>{value(item.value,item.unit??'')}</b></span>)}</div>}
  </div>
  {onRecord&&<div className="cib-record"><p><b>수식 미리보기</b><span>{last?isCurrentRun(last,draft)?`같은 입력의 저장 기록 r${last.revision}가 있습니다.`:`이전 저장 기록 r${last.revision} · 현재 입력 r${draft.revision}. 새 결과는 아직 기록하지 않았습니다.`:'아직 저장한 계산 기록이 없습니다.'}</span></p><button type="button" className="button primary" disabled={!valid} onClick={onRecord}>이 조건 계산·기록</button></div>}
  <p className="cib-scope">{kind==='divider'?'무부하 이상 저항 · IN → R1 → OUT → R2 → GND 고정 연결.':kind==='rc'?'이상 R·C · 입력 전압이 없으므로 전압·전류 파형을 표시하지 않습니다.':'0은 미사용 저항입니다. 전압·전류에는 전원과 실제 연결 조건이 필요합니다.'} 부품 꽂기는 값 변경이며 자유 배선 검사가 아닙니다. DRC·LVS·PEX·실제 시뮬레이션 미실행.</p>
 </section>;
}
