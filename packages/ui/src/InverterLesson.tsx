import {useEffect,useReducer,useRef,useState} from 'react';
import {rpc,type Project,type Scene,type Doctor} from '@mos/contracts';
import {inverterLesson,linkedObservation,loadFromFemtoFarads,distinctLessonLoads,matchingTrialRunId,type LearningRecord,type LearningTrial,compareTrials} from '../../education/src/inverter';
import './inverter-lesson.css';
import {eduDesignSteps} from './edu-navigation';
import {lessonStorageKey,inspectLessonDraft,sameAnswers,type LessonDraft} from './lesson-draft';
import ReadConnection from './ReadConnection';
import EduDepthDialog from './EduDepthDialog';
import {initialLessonDepth,lessonDepthReducer,type LessonDepth} from './lesson-depth';
interface View {schema_version:1;edition:'edu';record:LearningRecord;project:Project;scene:Scene;doctor:Doctor;comparison:ReturnType<typeof compareTrials>;context:LearningRecord['context'];verification:Record<string,{execution_status:string;analysis_result:string;revision:number|null;reason:string}>}
const key=lessonStorageKey;
const steps=eduDesignSteps;
const nano=(value:number|null|undefined)=>value===null||value===undefined?'데이터 없음':(value*1e9).toPrecision(4)+' ns';
const loadLabel=(farads:number|undefined)=>typeof farads==='number' && Number.isFinite(farads)?(farads*1e15).toLocaleString('ko-KR',{maximumSignificantDigits:7})+' fF':'부하 미확인';
const executionLabels:Record<LearningTrial['execution_status'],string>={queued:'해석 대기',running:'해석 중',completed:'해석 완료',failed:'해석 오류',canceled:'해석 취소',unavailable:'해석 사용 불가'};
const verdictLabels:Record<LearningTrial['analysis_result'],string>={pass:'조건 충족',fail:'조건 미충족',unknown:'판정 없음',unsupported:'판정 미지원'};
function trialSummary(trial:LearningTrial){
 return `${executionLabels[trial.execution_status]??trial.execution_status} · ${verdictLabels[trial.analysis_result]??trial.analysis_result} · r${trial.revision}`;
}
const read=(name:string,invalid:unknown=null)=>{try{return JSON.parse(localStorage.getItem(name)||'null');}catch{return invalid;}};
const write=(name:string,value:unknown)=>{try{localStorage.setItem(name,JSON.stringify(value));}catch{/* Server save remains available. */}};
async function openStoredLesson(id:string):Promise<View>{
 for(let attempt=0;;attempt++)try{return await rpc<View>('learning.open',{lesson_id:id});}catch(e){if(attempt>=3||(e as {code?:string}).code!=='LEARNING_BUSY')throw e;await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));}
}
export default function InverterLesson({project,selectedDeviceId,selectedShapeId,onProject,onView,onInspect,onCourses,disabledReason,currentStep,onStep,requestedLessonId,onLessonId,onDiagnostics,onReconnect,active=true}:{requestedLessonId?:string;onLessonId?:(id:string)=>void;onDiagnostics?:()=>void;onReconnect?:()=>void;active?:boolean;currentStep?:number;onStep?:(step:number)=>void;selectedDeviceId:string|null;selectedShapeId:string|null;disabledReason?:string;project:Project|null;onProject:(p:Project)=>Promise<void>;onView:(view:'schematic'|'layout2d'|'layout3d'|'simulation'|'section',runId?:string)=>void;onInspect:(deviceId:string,shapeId?:string)=>void;onCourses:()=>void}){
 const [storedView,setView]=useState<View|null>(null),[records,setRecords]=useState<{id:string;updated_at:string;revision:number;submitted:boolean}[]>([]),[selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[load,setLoad]=useState('50'),[device,setDevice]=useState(selectedDeviceId||'mn1'),[explanation,setExplanation]=useState(''),[pre,setPre]=useState<Record<string,string>>({}),[post,setPost]=useState<Record<string,string>>({}),[saved,setSaved]=useState(false),[localStep,setLocalStep]=useState(1);
 const view=requestedLessonId&&storedView?.record.id!==requestedLessonId?null:storedView;
 const [listReady,setListReady]=useState(false);
 const [connecting,setConnecting]=useState(false),[connectionError,setConnectionError]=useState(''),[connectionTime,setConnectionTime]=useState<string|null>(null),[readAttempt,setReadAttempt]=useState(0),[pollPaused,setPollPaused]=useState(false);
 const [draftIssue,setDraftIssue]=useState<'conflict'|'invalid'|null>(null),[conflictingDraft,setConflictingDraft]=useState<LessonDraft|null>(null),[storageFailed,setStorageFailed]=useState(false);
 const step=currentStep??localStep,setStep=(next:number|((value:number)=>number))=>{const value=typeof next==='function'?next(step):next;if(onStep)onStep(value);else setLocalStep(value);};
 const openSequence=useRef(0),viewRef=useRef<View|null>(null);
 const [lessonOpen,setLessonOpen]=useState(active),[depthState,depthAction]=useReducer(lessonDepthReducer,undefined,initialLessonDepth),[conceptPhase,setConceptPhase]=useState<'pre'|'post'>('pre'),[createSource,setCreateSource]=useState<'example'|'current'>('example');
 const {page:depth,index:detailIndex}=depthState;
 const liveInput=useRef({explanation,pre,post,load});liveInput.current=conflictingDraft?{explanation:conflictingDraft.explanation,pre:conflictingDraft.pre,post:conflictingDraft.post,load:conflictingDraft.load}:{explanation,pre,post,load};
 const list=async()=>{const r=await rpc<{records:typeof records}>('learning.list');setRecords(r.records);setListReady(true);};
 const receive=async(v:View,restore=false,ownSave=false)=>{
  const previous=viewRef.current,baseline=v.record.student.saved_at||v.record.student.submitted_at||null;
  const changedSave=!ownSave&&previous?.record.id===v.record.id&&(previous.record.student.saved_at||previous.record.student.submitted_at||null)!==baseline;
  const memoryDraft=changedSave?{schema_version:1,edition:'edu',lesson_id:v.record.id,draft_only:true,project_id:previous!.project.id,revision:previous!.project.revision,base_saved_at:previous!.record.student.saved_at||previous!.record.student.submitted_at||null,...liveInput.current}:null;
  viewRef.current=v;
  setView(v);setSelected(v.record.id);try{localStorage.setItem(key,v.record.id);}catch{}
  if(restore||changedSave){
   const inspected=inspectLessonDraft(restore?read(key+'.draft.'+v.record.id,{schema_version:-1}):memoryDraft,{lesson_id:v.record.id,project_id:v.project.id,revision:v.project.revision,base_saved_at:baseline}),draft=inspected.status==='restored'?inspected.draft:null;
   setDraftIssue(inspected.status==='conflict'||inspected.status==='invalid'?inspected.status:null);setConflictingDraft(inspected.status==='conflict'?inspected.draft:null);
   const draftDiffers=draft&&(draft.explanation!==v.record.student.explanation||!sameAnswers(draft.pre,v.record.student.pre_answers)||!sameAnswers(draft.post,v.record.student.post_answers));
   setExplanation(draft?draft.explanation:v.record.student.explanation);setPre(draft?draft.pre:v.record.student.pre_answers);setPost(draft?draft.post:v.record.student.post_answers);setLoad(draft?draft.load:'50');setSaved(!!baseline&&!draftDiffers);
   const position=read(key+'.page.'+v.record.id);if(currentStep===undefined&&!onStep)setStep(Number.isInteger(position)&&position>=1&&position<=7?position:1);
  }
  await onProject(v.project);
 };
 const act=async(method:string,params:Record<string,unknown>,restore=false)=>{openSequence.current++;setConnecting(false);setBusy(true);setError('');try{const next=await rpc<View>(method,params);await receive(next,restore,method==='learning.save');if(restore){setConnectionError('');setPollPaused(false);onLessonId?.(next.record.id);}try{await list();}catch(e){setConnectionError(e instanceof Error?e.message:String(e));}return true;}catch(e){setError(e instanceof Error?e.message:String(e));return false;}finally{setBusy(false);}};
 useEffect(()=>{
  if(disabledReason||!active)return;let alive=true;const sequence=++openSequence.current;setConnecting(true);setConnectionError('');setListReady(false);
  void(async()=>{try{
   const result=await rpc<{records:typeof records}>('learning.list');if(!alive||sequence!==openSequence.current)return;setRecords(result.records);setListReady(true);
   let savedId:string|null=null;try{savedId=localStorage.getItem(key);}catch{}
   const id=requestedLessonId||viewRef.current?.record.id||savedId;
   if(id){const next=await openStoredLesson(id);if(!alive||sequence!==openSequence.current)return;await receive(next,viewRef.current?.record.id!==id);if(!alive||sequence!==openSequence.current)return;onLessonId?.(id);}
   if(alive&&sequence===openSequence.current){setConnectionTime(new Date().toISOString());setPollPaused(false);}
  }catch(e){if(alive&&sequence===openSequence.current){setConnectionError(e instanceof Error?e.message:String(e));setPollPaused(true);}}finally{if(alive&&sequence===openSequence.current)setConnecting(false);}})();
  return()=>{alive=false;if(sequence===openSequence.current)openSequence.current++;};
 },[disabledReason,requestedLessonId,readAttempt,active]);
 useEffect(()=>{if(!active||pollPaused||connecting||busy||!view?.record.trials.some(t=>['queued','running'].includes(t.execution_status)))return;let alive=true,inFlight=false;const sequence=openSequence.current;const timer=setInterval(()=>{if(inFlight)return;inFlight=true;void rpc<View>('learning.refresh',{lesson_id:view.record.id}).then(async v=>{if(alive&&sequence===openSequence.current)await receive(v);}).catch(e=>{if(alive&&sequence===openSequence.current){setConnectionError(e instanceof Error?e.message:String(e));setPollPaused(true);}}).finally(()=>{inFlight=false;});},800);return()=>{alive=false;clearInterval(timer);};},[active,pollPaused,connecting,busy,view?.record.id,view?.record.trials.map(t=>t.execution_status).join(',')]);
 const readUnavailable=connecting||!!connectionError;
 const canChooseSource=!busy&&!connecting&&listReady;
 const record=view?.record,base=record?.trials.find(t=>t.slot==='before'&&t.metrics),pending=record?.trials.some(t=>['queued','running'].includes(t.execution_status)),comparison=view?.comparison,observation=view?linkedObservation(view.project,view.scene,device,null):null;
 useEffect(()=>{if(record && step>1)write(key+'.page.'+record.id,step);},[step,record?.id]);
 useEffect(()=>{if(active){setLessonOpen(true);depthAction({type:'stage'});}else setLessonOpen(false);},[active,step]);
 useEffect(()=>{if(draftIssue){depthAction({type:'enter',page:'conflict',fresh:true});if(active)setLessonOpen(true);}},[draftIssue,active]);
 useEffect(()=>{if(!record||draftIssue)return;try{const draft:LessonDraft={schema_version:1,edition:'edu',lesson_id:record.id,draft_only:true,project_id:record.project_id,revision:view!.project.revision,base_saved_at:record.student.saved_at||record.student.submitted_at||null,explanation,pre,post,load};localStorage.setItem(key+'.draft.'+record.id,JSON.stringify(draft));setStorageFailed(false);}catch{setStorageFailed(true);}},[record?.id,record?.student.saved_at,record?.student.submitted_at,view?.project.revision,explanation,pre,post,load,draftIssue]);
 const resolveDraft=(recover:boolean)=>{if(recover&&conflictingDraft){setExplanation(conflictingDraft.explanation);setPre(conflictingDraft.pre);setPost(conflictingDraft.post);setLoad(conflictingDraft.load);setSaved(false);}setDraftIssue(null);setConflictingDraft(null);depthAction({type:'stage'});};
 const openView=async(target:Parameters<typeof onView>[0],shapeId?:string)=>{
  if(!record||readUnavailable||busy)return;
  try{
   const observed=await rpc<View>('learning.observe',{lesson_id:record.id,view:target});
   await receive(observed);
   const runId=target==='simulation'?matchingTrialRunId(latestTrial,observed.project):undefined;
   if(target==='simulation'&&!runId){
    setError('이 단계의 실행 기록을 프로젝트에서 찾을 수 없습니다. 실행 근거에서 기록을 확인하세요.');
    return;
   }
   setError('');
   onInspect(device,shapeId??selectedShapeId??undefined);
   setLessonOpen(false);
   onView(target,runId);
  }catch(e){setError(e instanceof Error?e.message:String(e));}
 };
 const enter=(next:LessonDepth)=>{depthAction({type:'enter',page:next,fresh:!lessonOpen});setLessonOpen(true);};
 const goStage=(next:number)=>{depthAction({type:'stage'});setStep(Math.max(1,Math.min(7,next)));};
 const backDepth=()=>depthAction({type:'previous'});
 const openConcepts=(phase:'pre'|'post')=>{setConceptPhase(phase);enter('concepts');};
 const currentConcept=inverterLesson.concepts[detailIndex],conceptAnswers=conceptPhase==='pre'?pre:post;
 const openRecord=async()=>{const page=read(key+'.page.'+selected);const position=Number.isInteger(page)&&page>=2&&page<=7?page:2;if(await act('learning.open',{lesson_id:selected},true))goStage(position);};
 const changedLoad=distinctLessonLoads(base?.conditions.load_F,view?.project.testbench?.load_F);
 const validLoad=load.trim()!==''&&Number.isFinite(Number(load))&&Number(load)>=1&&Number(load)<=1000;
 const sameLoad=validLoad&&!!view?.project.testbench?.load_F&&!distinctLessonLoads(view.project.testbench.load_F,loadFromFemtoFarads(Number(load)));
 const latestTrial=record?.trials.filter(t=>t.slot===(step===4?'before':'after')).at(-1);
 const runAfterButton=view&&record&&<button data-testid="edu-run-after" className={comparison?.available?'button':'button primary edu-lesson-primary'} disabled={busy||readUnavailable||pending||!base||!changedLoad} onClick={()=>void act('learning.run',{lesson_id:record.id,slot:'after',expected_revision:view.project.revision})}>{comparison?.available?'현재 부하 다시 해석':'변경 후 실제 해석'}</button>;
 const trial=record?.trials[detailIndex],layer=view?.scene.layers[detailIndex],candidate=observation?.candidates[detailIndex],verificationEntry=view?Object.entries(view.verification)[detailIndex]:undefined;
 const titles:Record<LessonDepth,string>={stage:steps[step-1],source:'어떤 회로로 시작할까요?',records:'저장된 실습 다시 열기',context:'이 실습의 출처',conditions:'시작 조건 확인',concepts:conceptPhase==='pre'?'실험 전, 내 생각':'실험 후, 내 생각',mapping:'이 레이어의 높이와 출처',candidates:'선택한 소자의 도형 후보',trials:'실제 실행 기록',verification:'검증 종류별 상태',reasoning:'관찰을 어떻게 설명할까요?',limits:'이 실습으로 알 수 있는 범위',conflict:'어느 설명을 이어서 편집할까요?'};
 const detailCount=depth==='concepts'?inverterLesson.concepts.length:depth==='mapping'?view?.scene.layers.length??0:depth==='candidates'?observation?.candidates.length??0:depth==='trials'?record?.trials.length??0:depth==='verification'?Object.keys(view?.verification??{}).length:0;
 if(disabledReason)return <div className="inverter-lesson"><h3>Resistor Edu · CMOS inverter</h3><p className="edu-caution">{disabledReason}</p></div>;
 return <div className="inverter-lesson" data-testid="inverter-lesson" data-step={step}>
  <div className="edu-lesson-entry">
   <span className="edu-lesson-kicker">{record?.purpose==='qa'?'QA 실습':'CMOS 연결 실습'}</span>
   <h3>{step}. {steps[step-1]}</h3><p>{record?`현재 실습 r${view!.project.revision} · 한 단계씩 관찰하고 실험합니다.`:'기존 설계를 보존하는 별도 실습 사본으로 시작합니다.'}</p>
   <button className="button primary" onClick={()=>{setLessonOpen(true);if(draftIssue)depthAction({type:'enter',page:'conflict',fresh:true});}}>현재 단계 열기 →</button>
   <div className="edu-lesson-entry-links"><button className="button small" onClick={()=>enter('context')}>실습 정보</button><button className="button small" onClick={()=>{setLessonOpen(false);onCourses();}}>다른 과정</button></div>
   {!lessonOpen&&connectionError&&<p className="edu-caution" role="alert">연결 실패 · 현재 단계를 열어 다시 연결하세요.</p>}
   {!lessonOpen&&error&&<p className="inline-error" role="alert">{error}</p>}
  </div>
  <EduDepthDialog open={lessonOpen&&active} title={titles[depth]} subtitle={depth==='stage'?`CMOS 인버터 · ${record?.purpose==='qa'?'검증용 사본 · 학생 제출물 아님':'실제 엔진 연결 실습'}`:`설계 실습 ${step}/7 · ${steps[step-1]}`} step={depth==='stage'?{current:step,total:7}:detailCount?{current:detailIndex+1,total:detailCount}:undefined} onClose={()=>setLessonOpen(false)} onBack={depth==='stage'?(step>1?()=>{if(!busy)goStage(step-1);}:undefined):backDepth} footer={depth==='stage'?<div className="edu-lesson-footer">{step<7?(record&&<button data-testid="edu-step-next" className="button" disabled={busy} onClick={()=>goStage(step+1)}>{steps[step]} →</button>):(record&&<button className="button" disabled={busy||readUnavailable} onClick={()=>void openView('schematic')}>회로 화면으로</button>)}</div>:detailCount>0?<div className="edu-lesson-footer"><button className="button primary" onClick={()=>depthAction({type:'advance',count:detailCount})}>{detailIndex+1<detailCount?'다음 →':'단계로 돌아가기'}</button></div>:undefined}>
   <div className="edu-lesson-screen" data-testid="edu-step-page" data-step={step} data-depth={depth}>
    {depth!=='context'&&(connecting||connectionError)&&<ReadConnection loading={connecting} error={connectionError} checkedAt={connectionTime} cached={!!view} onRetry={()=>{onReconnect?.();setReadAttempt(n=>n+1);}} label="실습 기록 다시 연결"/>}
    {onDiagnostics&&connectionError&&<button className="button small" onClick={onDiagnostics}>설계 엔진 진단 열기</button>}
    {storageFailed&&<p className="edu-caution" role="alert">기기에 초안을 저장하지 못했습니다. 닫기 전에 학생 설명을 서버에 저장하세요.</p>}
    {draftIssue&&depth!=='conflict'&&<button className="button" onClick={()=>enter('conflict')}>초안 충돌을 먼저 확인하세요</button>}
    {depth==='stage'&&<>
     {step>1&&!view&&!connecting&&<div className="edu-lesson-recovery" role="status">
      <p>{connectionError?'이 실습 사본을 열 수 없습니다.':'이 단계에 연결된 실습 사본이 없습니다.'}</p>
      <button type="button" className="button" onClick={()=>goStage(1)}>1단계에서 실습 선택</button>
     </div>}
     {step===1&&<><p className="edu-lesson-lead">입력과 출력이 어떻게 연결되는지 보고, 부하 하나를 바꿔 실제 반응을 비교합니다.</p><div className="edu-lesson-choices"><button className="edu-lesson-choice" disabled={!canChooseSource} onClick={()=>enter('source')}><strong>새 실습 시작</strong><span>기존 기록을 보존하고 별도 사본을 만듭니다.</span></button><button className="edu-lesson-choice" disabled={!canChooseSource||!records.length} onClick={()=>enter('records')}><strong>저장한 실습 이어서</strong><span>{records.length?`${records.length}개 기록에서 선택`:listReady?'아직 저장된 기록이 없습니다.':connectionError?'기록 목록을 확인하지 못했습니다.':'기록 목록 확인 중'}</span></button></div><button className="edu-lesson-text-button" onClick={()=>enter('conditions')}>시작 전에 알아둘 조건 →</button></>}
     {view&&record&&step===2&&<><p className="edu-lesson-lead">소자 하나를 고르고 같은 핀이 어디로 연결되는지 확인하세요.</p><label className="edu-lesson-field">관찰할 트랜지스터<select value={device} onChange={e=>{setDevice(e.target.value);onInspect(e.target.value);}}>{view.project.schematic.devices.filter(d=>['nmos','pmos'].includes(d.kind)).map(d=><option key={d.id} value={d.id}>{d.name} · {d.kind}</option>)}</select></label><p className="edu-lesson-pinline">{observation?.device?Object.entries(observation.device.pins).map(([pin,net])=>`${pin} → ${net}`).join('  ·  '):'현재 소자의 핀 정보를 확인할 수 없습니다.'}</p><div className="edu-lesson-actions"><button className="button primary" disabled={busy||readUnavailable} onClick={()=>void openView('schematic')}>회로도에서 관찰</button><button className="button" disabled={busy||readUnavailable} onClick={()=>void openView('layout2d')}>레이아웃에서 관찰</button></div><p className="edu-lesson-note">같은 net 주석은 후보입니다. 소자 대응이나 LVS 통과를 확정하지 않습니다.</p><button className="edu-lesson-text-button" onClick={()=>enter('candidates')}>대응 도형의 근거 확인 →</button></>}
     {view&&step===3&&<><p className="edu-lesson-lead">같은 레이아웃을 입체 또는 단면으로 살펴보세요.</p><div className="edu-lesson-choices"><button className="edu-lesson-choice" disabled={busy||readUnavailable} onClick={()=>void openView('layout3d')}><strong>입체로 관찰</strong><span>레이어의 겹침을 확인합니다.</span></button><button className="edu-lesson-choice" disabled={busy||readUnavailable} onClick={()=>void openView('section')}><strong>단면으로 관찰</strong><span>표시 적층을 절단해 확인합니다.</span></button></div><p className="edu-caution">Z축 추가 배율 1× · 입력된 레이어 돌출 표현입니다. GDS만으로 실제 두께를 알 수 없으며 공정 시뮬레이션이 아닙니다.</p><button className="edu-lesson-text-button" onClick={()=>enter('mapping')}>레이어별 높이·출처 확인 →</button></>}
     {view&&record&&step===4&&<><p className="edu-lesson-lead">먼저 5 fF 기준 조건을 실제 엔진으로 해석합니다.</p><p>TT · 27°C · 1.8 V · 현재 r{view.project.revision}</p><button className="edu-lesson-text-button" onClick={()=>openConcepts('pre')}>실행 전, 예상한 동작 남기기 →</button><button data-testid="edu-run-before" className="button primary edu-lesson-primary" disabled={busy||readUnavailable||pending||!!base} onClick={()=>void act('learning.run',{lesson_id:record.id,slot:'before',expected_revision:view.project.revision})}>{base?'기준 실행 기록 있음':'변경 전 실제 해석'}</button><p role="status">{latestTrial?`${trialSummary(latestTrial)}${readUnavailable?' · 마지막 조회, 현재성 미확인':''}`:'아직 기준 해석을 실행하지 않았습니다.'}</p>{latestTrial?.message&&!latestTrial.metrics&&!pending&&<p className="edu-caution">{latestTrial.message}</p>}<div className="edu-lesson-actions"><button className="button" disabled={busy||readUnavailable||!latestTrial?.run_id} onClick={()=>void openView('simulation')}>실제 파형과 로그 열기</button><button className="edu-lesson-text-button" onClick={()=>enter('trials')}>실행 근거</button><button className="edu-lesson-text-button" onClick={()=>enter('verification')}>DRC / LVS / PEX 상태</button></div></>}
     {view&&record&&step===5&&<><p className="edu-lesson-lead">외부 ideal CLOAD 하나만 바꿔 봅시다.</p><p>현재 부하 <strong>{(Number(view.project.testbench?.load_F)*1e15).toPrecision(4)} fF</strong> · r{view.project.revision}</p><label className="edu-lesson-field">출력 부하 (fF)<input disabled={!!draftIssue} aria-label="실습 출력 부하 fF" inputMode="decimal" type="number" min="1" max="1000" value={load} onChange={e=>setLoad(e.target.value)}/><small>1–1000 fF · MOS 모델과 마스크는 유지합니다.</small></label><button data-testid="edu-change-load" className="button primary edu-lesson-primary" disabled={busy||readUnavailable||pending||!!draftIssue||!base||!validLoad||sameLoad} onClick={()=>void act('learning.change',{lesson_id:record.id,expected_revision:view.project.revision,load_fF:Number(load)})}>부하 변경 적용</button>{base&&(!validLoad||sameLoad)&&<p role="status" className="edu-lesson-note">{sameLoad?'현재 적용된 부하입니다. 다른 부하값을 입력하세요.':'1–1000 사이의 값을 fF 단위로 입력하세요.'}</p>}<p className="edu-lesson-note">{base?`기준: r${base.revision} · ${(Number(base.conditions.load_F)*1e15).toPrecision(4)} fF. `:'4단계의 기준 해석 결과가 먼저 필요합니다. '}적용하면 revision이 바뀌고 이전 결과는 보존됩니다. 이 부하는 추출한 배선 기생이 아닙니다.</p></>}
     {view&&record&&step===6&&<>
      <p className="edu-lesson-lead">{comparison?.available?'출력 부하를 바꾼 뒤의 신호 변화':'새 부하의 실제 결과를 기준 결과와 비교하세요.'}</p>
      {!comparison?.available&&runAfterButton}
      <p role="status">{latestTrial?trialSummary(latestTrial):'아직 변경 후 해석을 실행하지 않았습니다.'}
       {readUnavailable?' · 마지막 조회, 현재성 미확인':comparison?.current_relevance==='historical'?' · 이전 조건의 비교':''}</p>
      {latestTrial?.message&&!latestTrial.metrics&&!pending&&<p className="edu-caution">{latestTrial.message}</p>}
      {comparison?.available&&<div className="edu-table-scroll"><table data-testid="edu-comparison">
       <thead><tr><th>실제 측정</th><th>변경 전<br/>{loadLabel(comparison.before?.conditions.load_F)}</th><th>변경 후<br/>{loadLabel(comparison.after?.conditions.load_F)}</th><th>차이</th></tr></thead>
       <tbody>{(['rise_s','fall_s','tphl_s','tplh_s'] as const).map(metric=><tr key={metric}>
        <td>{({rise_s:'Y 상승 10–90%',fall_s:'Y 하강 90–10%',tphl_s:'A↑ → Y↓ 50%',tplh_s:'A↓ → Y↑ 50%'})[metric]}</td>
        <td>{nano(comparison.before?.metrics?.[metric])}</td><td>{nano(comparison.after?.metrics?.[metric])}</td><td>{nano(comparison.delta?.[metric])}</td>
       </tr>)}</tbody>
      </table></div>}
      <p className="edu-lesson-note" data-testid="edu-comparison-state">{comparison?.reason}</p>
      <div className="edu-lesson-actions">
       {comparison?.available&&runAfterButton}
       <button className="button" disabled={busy||readUnavailable||!latestTrial?.run_id} onClick={()=>void openView('simulation')}>실제 파형과 로그 열기</button>
       <button className="edu-lesson-text-button" onClick={()=>enter('reasoning')}>변화를 설명하는 방법</button>
       <button className="edu-lesson-text-button" onClick={()=>enter('trials')}>실행 근거</button>
       <button className="edu-lesson-text-button" onClick={()=>enter('verification')}>검증 상태</button>
      </div></>}
     {view&&record&&(step===5||step===6)&&!pending&&(!base||(step===6&&!changedLoad))&&
      <button className="button" disabled={busy} onClick={()=>goStage(base?5:4)}>{base?'5단계에서 부하 변경':'4단계에서 기준 해석 확인'} →</button>}
     {record&&step===7&&<><label className="edu-lesson-field">무엇이 달라졌고, 왜 그랬을까요?<textarea disabled={!!draftIssue} data-testid="edu-explanation" aria-label="변화의 이유와 다음 실험" maxLength={8000} rows={6} value={explanation} onChange={e=>{setExplanation(e.target.value);setSaved(false);}} placeholder="관찰한 사실 → 사용한 모델 → 판단 근거 → 다음 실험. 모르는 부분에는 필요한 데이터를 적으세요."/></label><button data-testid="edu-save-learning" className="button primary edu-lesson-primary" disabled={busy||readUnavailable||pending||!!draftIssue} onClick={()=>void act('learning.save',{lesson_id:record.id,expected_version:record.version,explanation,pre_answers:pre,post_answers:post}).then(ok=>{if(ok)setSaved(true);})}>학생 설명·조건·결과 저장</button><p className="edu-lesson-note" data-testid="edu-save-state">{saved?'저장된 설명을 다시 열 수 있습니다.':draftIssue?'초안 충돌을 먼저 확인하세요.':storageFailed?'기기 임시 저장 실패 · 서버 저장이 필요합니다.':'초안은 이 기기에 보관하며 저장 버튼으로 서버에 확정합니다.'} 설명 정확성은 교수자 검토 대기, 교육 효과는 평가 미실시입니다.</p><div className="edu-lesson-actions"><button className="edu-lesson-text-button" onClick={()=>openConcepts('post')}>사후 개념 문항 풀기</button><button className="edu-lesson-text-button" onClick={()=>openConcepts('pre')}>사전 응답 확인</button><button className="edu-lesson-text-button" onClick={()=>enter('limits')}>설계 고려 사항과 지원 범위</button></div></>}
    </>}
    {depth==='source'&&<><p>실습용 사본의 원본만 선택하세요. 선택한 원본은 수정하지 않습니다.</p><div className="edu-lesson-source" role="radiogroup" aria-label="인버터 실습 원본"><label><input type="radio" name="lesson-source" checked={createSource==='example'} onChange={()=>setCreateSource('example')}/><span><strong>준비된 CMOS 인버터</strong><small>고정 공개 inv_1 + tap 예제 · 첫 실습에 권장</small></span></label>{project?.example==='inverter'&&<label><input type="radio" name="lesson-source" checked={createSource==='current'} onChange={()=>setCreateSource('current')}/><span><strong>현재 인버터의 사본</strong><small>현재 프로젝트 r{project.revision}에서 별도 실습을 만듭니다.</small></span></label>}</div><button data-testid="edu-create-inverter" className="button primary edu-lesson-primary" disabled={!canChooseSource||createSource==='current'&&project?.example!=='inverter'} onClick={()=>void act('learning.create',{command_id:crypto.randomUUID(),...(createSource==='current'&&project?{source_project_id:project.id}:{})},true).then(ok=>{if(ok)goStage(2);})}>사본 만들고 관찰 시작</button><p className="edu-lesson-note">계산·시뮬레이션은 자동 실행하지 않습니다.</p></>}
    {depth==='records'&&<><label className="edu-lesson-field">다시 열 실습<select aria-label="저장된 연결 실습" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">실습 선택</option>{records.map(r=><option value={r.id} key={r.id}>{new Date(r.updated_at).toLocaleString()} · r{r.revision} · {r.submitted?'설명 저장됨':'진행 중'} · {r.id.slice(0,6)}</option>)}</select></label><p className="edu-lesson-note">선택한 기록의 회로·조건·학생 설명을 다시 엽니다. 새 해석은 실행하지 않습니다.</p><button className="button primary edu-lesson-primary" disabled={!selected||!canChooseSource} onClick={()=>void openRecord()}>기록 다시 열기</button></>}
    {depth==='conditions'&&<><p className="edu-lesson-lead">먼저 이 조건 안에서 비교합니다.</p><p>{inverterLesson.conditions}</p><p className="edu-lesson-note">{inverterLesson.prerequisites.join(' · ')}</p><button className="button primary" disabled={!record} onClick={()=>openConcepts('pre')}>실험 전 생각을 한 문항씩 남기기</button><p className="edu-lesson-note">{!record?'먼저 실습 사본을 만든 뒤 응답을 남기세요. ':''}사전·사후 응답을 수집하며 교육 효과를 자동 판정하지 않습니다.</p></>}
    {depth==='concepts'&&currentConcept&&<><p className="edu-lesson-lead">{currentConcept.question}</p><div className="edu-lesson-answer-options" role="radiogroup" aria-label={(conceptPhase==='pre'?'사전':'사후')+' '+currentConcept.id}>{currentConcept.options.map(option=><label key={option}><input type="radio" disabled={!!draftIssue} name={'concept-'+conceptPhase+'-'+currentConcept.id} value={option} checked={conceptAnswers[currentConcept.id]===option} onChange={()=>{const next={...conceptAnswers,[currentConcept.id]:option};if(conceptPhase==='pre')setPre(next);else setPost(next);setSaved(false);}}/><span>{option}</span></label>)}</div><p className="edu-lesson-note">학생의 직접 응답입니다. 정답 자동 판정이 아니며 7단계에서 서버에 저장합니다.</p></>}
    {depth==='mapping'&&<>{layer?<><label className="edu-lesson-field">레이어<select value={detailIndex} onChange={e=>depthAction({type:'select',index:Number(e.target.value),count:detailCount})}>{view!.scene.layers.map((l,i)=><option value={i} key={l.id}>{l.name} · {l.gds.join('/')}</option>)}</select></label><dl className="edu-lesson-facts"><dt>Layer / GDS</dt><dd>{layer.name} · {layer.gds.join('/')}</dd><dt>출처</dt><dd>{layer.source}</dd><dt>표시 Z / 두께 (µm)</dt><dd>{layer.z_display_um} / {layer.thickness_display_um}</dd><dt>공정 Z / 두께 (µm)</dt><dd>{layer.physical_z_um??'미입력'} / {layer.physical_thickness_um??'미입력'}</dd></dl><p className="edu-caution">Z축 추가 배율 1× · 표시값과 공정 입력값을 구분하세요. 이 값은 제조 단면이나 step coverage의 검증 결과가 아닙니다.</p></>:<p>조회된 레이어 정보가 없습니다.</p>}</>}
    {depth==='candidates'&&<>{candidate?<><p className="edu-lesson-lead">{candidate.net||'주석'} · {candidate.layer_id}</p><dl className="edu-lesson-facts"><dt>연결 근거</dt><dd>{candidate.status==='device_annotation'?'원본 소자 주석':'원본 net / pin 주석 후보'}</dd><dt>도형 ID</dt><dd>{candidate.id}</dd></dl><p className="edu-caution">{observation?.reason} · LVS로 전기적 동등성을 확인한 것이 아닙니다.</p><button className="button primary" disabled={busy||readUnavailable} onClick={()=>void openView('layout2d',candidate.id)}>이 후보를 레이아웃에서 관찰</button></>:<p className="edu-caution">대응 도형은 연결 불명입니다. 원본 pin 라벨과 회로 단자를 따로 관찰하세요.</p>}</>}
    {depth==='trials'&&<>{trial?<article className="edu-lesson-evidence" data-testid="edu-trial"><p className="edu-lesson-lead">{trial.slot==='before'?'변경 전':'변경 후'} · {(Number(trial.conditions.load_F)*1e15).toPrecision(4)} fF</p><dl className="edu-lesson-facts"><dt>실행 / 결과</dt><dd>{trial.execution_status} / {trial.analysis_result}</dd><dt>Revision</dt><dd>r{trial.revision} · {readUnavailable?'마지막 조회 · 현재성 미확인':trial.revision===view!.project.revision&&trial.freshness==='current'?'현재 revision':'이전 revision / 의존성'}</dd><dt>실행 ID</dt><dd>{trial.run_id||'실행 없음'}</dd><dt>도구 응답</dt><dd>{trial.message||'추가 메시지 없음'}</dd></dl></article>:<p>아직 저장된 실제 실행 기록이 없습니다.</p>}</>}
    {depth==='verification'&&<>{verificationEntry?<><p className="edu-lesson-lead">{verificationEntry[0].toUpperCase()}</p><dl className="edu-lesson-facts"><dt>실행 / 결과</dt><dd>{verificationEntry[1].execution_status} / {verificationEntry[1].analysis_result}</dd><dt>대상 revision</dt><dd>{verificationEntry[1].revision??'실행 기록 없음'}</dd><dt>근거</dt><dd>{verificationEntry[1].reason}{readUnavailable?' · 마지막 조회, 현재성 미확인':''}</dd></dl><p className="edu-lesson-note">각 검증은 독립적입니다. 한 해석의 성공이 전체 DRC/LVS/PEX 성공을 뜻하지 않습니다.</p></>:<p>조회된 검증 상태가 없습니다. 성공으로 판단하지 않습니다.</p>}</>}
    {depth==='reasoning'&&<><p><strong>관찰 사실</strong><br/>{comparison?.available?`${Number(comparison.before!.conditions.load_F)*1e15} fF와 ${Number(comparison.after!.conditions.load_F)*1e15} fF의 실제 run을 비교합니다. Y 상승 차이 ${nano(comparison.delta?.rise_s)}.`:'변경 전후 실제 완료 수치가 모두 있어야 변화 방향을 말할 수 있습니다. 현재는 알 수 없습니다.'}</p><p><strong>적용 모델</strong><br/>이상 커패시터 Q=C·ΔV. C는 F, 전압은 V, 전하는 C. TT·27°C·1.8V이며 CLOAD는 추출 기생이 아닙니다.</p><p><strong>판단 근거</strong><br/>출력 전류와 부하의 충방전이 전이에 영향을 줍니다. 크기와 방향은 실제 표본으로 확인하며 전체 PVT·잡음·타이밍을 보장하지 않습니다.</p><p><strong>다음 실험</strong><br/>동일한 조건에서 20 fF 또는 100 fF로 재실행하세요. 배선 영향에는 실제 PEX와 모델이 추가로 필요합니다.</p></>}
    {depth==='limits'&&<><p>대칭·간격·소자 방향은 기하로 관찰할 수 있습니다. 매칭·주변 환경·기생 영향에는 공정·모델·추출·통계가 더 필요합니다. common-centroid와 더미가 항상 최적은 아닙니다.</p><p>표준 셀 라이브러리와 P&amp;R은 다릅니다. P&amp;R은 배치와 배선을 포함하고 타이밍·전력·면적 최적화와 연결됩니다. 이번 실습은 독자 P&amp;R을 실행하지 않습니다.</p><p className="edu-caution">{inverterLesson.limits}</p><div className="edu-lesson-references">{inverterLesson.references.map(r=><a key={r.url} href={r.url} target="_blank" rel="noreferrer">{r.title} ↗</a>)}</div></>}
    {depth==='context'&&<><p>{inverterLesson.goal}</p>{record?<p className="edu-context" data-testid="edu-project-context">edition edu · schema {record.schema_version}<br/>project {record.project_id}<br/>{readUnavailable?'마지막 조회':'현재'} revision {view!.project.revision}<br/>엔진 {view!.context.engine.id||'알 수 없음'}<br/>공정 {view!.context.process.id} · {view!.context.process.version||'버전 미확인'}</p>:<p>아직 열린 실습 프로젝트가 없습니다.</p>}<p className="edu-lesson-note">{record?.purpose==='qa'?'검증용 QA 사본 · 학생 제출물 아님':'학생 실습 기록'} · 교육 효과 평가 미실시</p><ReadConnection loading={connecting} error={connectionError} checkedAt={connectionTime} cached={!!view} onRetry={()=>{onReconnect?.();setReadAttempt(n=>n+1);}} label="실습 기록 다시 연결"/></>}
    {depth==='conflict'&&draftIssue&&<aside className="edu-draft-conflict" role="alert" data-testid="edu-draft-conflict"><strong>{draftIssue==='conflict'?'기기 초안과 서버 기록이 다릅니다.':'기기 초안 형식을 확인할 수 없습니다.'}</strong><p>선택 전까지 기기 초안을 덮어쓰거나 제출하지 않습니다.{conflictingDraft&&` 초안 r${conflictingDraft.revision} · 현재 설계 r${view!.project.revision}`}</p>{conflictingDraft&&<dl><dt>서버에 저장된 설명</dt><dd>{record?.student.explanation||'작성된 설명 없음'}</dd><dt>이 기기의 설명 초안</dt><dd>{conflictingDraft.explanation||'작성된 설명 없음'}</dd><dt>기기 부하 초안</dt><dd>{conflictingDraft.load} fF · 적용된 회로 조건 아님</dd></dl>}<div className="edu-lesson-actions">{conflictingDraft&&<button className="button primary" onClick={()=>resolveDraft(true)}>기기 초안을 편집으로 가져오기</button>}<button className="button" onClick={()=>resolveDraft(false)}>서버 기록 사용 · 기기 초안 교체</button></div><p className="edu-lesson-note">초안을 가져와도 회로·해석 결과는 바뀌지 않습니다. 설명 저장과 부하 적용은 별도 동작입니다.</p></aside>}
    {busy&&<p role="status">실제 작업을 진행 중입니다.</p>}{error&&<p className="inline-error" role="alert">{error}</p>}
   </div>
  </EduDepthDialog>
 </div>;
}
