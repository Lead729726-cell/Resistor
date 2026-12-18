import {useEffect,useRef,useState} from 'react';
import {courseMissions,missionDraft,newCourseWorkbook,readCourseWorkbook,type CourseWorkbook,type WorkbookRun} from '../../education/src/course-workbook';
import {CourseWorkbookStore,workbookStorageKey,type WorkbookRecovery} from '../../education/src/course-workbook-store';
import {appendMissionRun,compareMissionRuns,suggestedExperiment,engineeringValue,resultLabel} from '../../education/src/course-experiments';
import {workbookProgress,workbookReport,workbookResultLabels} from '../../education/src/course-progress';
import {courseGuidance} from '../../education/src/course-guidance';
import {courseDepthPages,courseDepthIndex,courseFieldValidation} from '../../education/src/course-depth';
import {readCoursePosition,writeCoursePosition} from './course-resume';
import {newCourseProjectId} from './course-project-id';
import {readPreference,writePreference} from './ui-preferences';
import EduDepthDialog from './EduDepthDialog';
import CourseInteractiveBench from './CourseInteractiveBench';
import './course-practice.css';
import './course-depth.css';

const download=(raw:string,name:string)=>{const url=URL.createObjectURL(new Blob([raw],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
const saveLabels={unsaved:'저장 전',saved:'기기에 저장됨',conflict:'다른 탭과 충돌',invalid:'원본 확인 필요',unavailable:'저장 확인 필요'};
type Popup='lesson'|'bench'|'compare'|'missions'|'records'|'export'|'import'|'backup'|'new'|'metadata'|'history'|'runSource'|'report'|null;
function RunCard({run,label,reference}:{run:WorkbookRun;label:string;reference:number}){
 const result=run.result,primary=result?engineeringValue(result.primaryValue,result.primaryUnit,reference):null;
 return <article className="course-run-card"><h4>{label} · r{run.revision}</h4>{primary?<><strong>{primary.value} {primary.unit}</strong><p>{resultLabel(result!.primaryLabel)}</p>{result!.secondary?.map(s=>{const v=engineeringValue(s.value,s.unit);return <p key={s.label}>{resultLabel(s.label)}: <b>{v.value} {v.unit}</b></p>;})}</>:<p>전기적 수치 결과 없음</p>}<small>{run.engine.scope}</small></article>;
}
export default function CoursePractice({active,onAppPractice,requestedMissionId,requestSequence}:{active:boolean;onAppPractice:(quiz:boolean)=>void;requestedMissionId?:string;requestSequence?:number}){
 const [store]=useState(()=>new CourseWorkbookStore(()=>localStorage,newCourseProjectId));
 const [,refresh]=useState(0),[index,setIndex]=useState(()=>readCoursePosition(store.workbook));
 const [popup,setPopup]=useState<Popup>(null),[depth,setDepth]=useState('intro'),[browse,setBrowse]=useState(index);
 const [message,setMessage]=useState(''),[error,setError]=useState(''),[attempted,setAttempted]=useState(false);
 const [candidate,setCandidate]=useState<CourseWorkbook|null>(null),[backups,setBackups]=useState<WorkbookRecovery[]>([]),[backupIndex,setBackupIndex]=useState(0),[runIndex,setRunIndex]=useState(0),[rawBackup,setRawBackup]=useState(false);
 const main=useRef<HTMLElement>(null),inputRef=useRef<HTMLInputElement>(null),unsaved=useRef(false),sequence=useRef(0),popupTrail=useRef<Popup[]>([]);
 const appliedCourseRequest=useRef('');
 const w=store.workbook,m=courseMissions[index],d=w.drafts[m.id]??=missionDraft(m),progress=workbookProgress(w),comparison=compareMissionRuns(m,d),guidance=courseGuidance(m,d);
 const pages=courseDepthPages(m),pageIndex=courseDepthIndex(m,depth),page=pages[pageIndex],field=m.inputs.find(i=>i.id===page.inputId);
 const validation=field?courseFieldValidation(m,d,field.id):guidance.validation;
 const latest=d.runs.at(-1),reference=Math.max(...d.runs.map(r=>Math.abs(Number(r.result?.primaryValue??0))),0);
 const state=!m.calculator?'unavailable':!d.runs.length?'not_run':comparison.fresh?'calculated':'stale';
 const redraw=()=>refresh(n=>n+1);
 const save=()=>{const ok=store.save();unsaved.current=!ok;redraw();return ok;};
 const exportRecord=()=>download(JSON.stringify(w,null,2),'Resistor-Edu-'+w.project_id+'.json');
 const close=()=>{sequence.current++;popupTrail.current=[];setPopup(null);setError('');setMessage('');};
 const move=(id:string)=>{setDepth(id);setAttempted(false);setError('');setMessage('');writePreference('resistor.edu.course-depth.v1',JSON.stringify({edition:'edu',project_id:w.project_id,mission_id:m.id,page_id:id}));};
 const start=()=>{let id='intro';try{const p=JSON.parse(readPreference('resistor.edu.course-depth.v1')||'null');if(p?.edition==='edu'&&p.project_id===w.project_id&&p.mission_id===m.id&&pages.some(page=>page.id===p.page_id))id=p.page_id;}catch{}setDepth(id);setPopup('lesson');setError('');setMessage('');};
 const choose=(next:number)=>{if(next<0||next>=courseMissions.length)return;writeCoursePosition(store.workbook,next);setIndex(next);setBrowse(next);setDepth('intro');setPopup('lesson');setAttempted(false);setError('');setMessage('');};
 useEffect(()=>{if(!active||!requestedMissionId||requestSequence===undefined)return;const key=requestedMissionId+':'+requestSequence;if(appliedCourseRequest.current===key)return;const next=courseMissions.findIndex(mission=>mission.id===requestedMissionId);if(next<0)return;appliedCourseRequest.current=key;if(next===index)start();else choose(next);},[active,requestedMissionId,requestSequence]);
 const calculate=()=>{setAttempted(true);if(!guidance.validation.valid){setError(guidance.validation.message||'입력 조건을 확인하세요.');return false;}try{const result=appendMissionRun(m,d),ok=save();setError('');setMessage(ok?(result.added?'현재 조건을 계산하고 저장했습니다.':'같은 조건의 기록을 확인했습니다. 중복 저장하지 않습니다.'):'기록이 화면에 있지만 저장하지 못했습니다. 기록 관리에서 JSON으로 보관하세요.');return true;}catch(e){setError((e as Error).message);return false;}};
 const changeBenchInput=(id:string,value:string)=>{if(!m.inputs.some(input=>input.id===id)||d.inputs[id]===value)return;d.inputs[id]=value;d.revision++;setError('');setMessage('');save();};
 const bench=(readOnly=false,focusInput?:string)=><CourseInteractiveBench key={m.id+':'+(focusInput??'all')} mission={m} draft={d} onInput={changeBenchInput} onRecord={popup==='bench'?calculate:undefined} focusInput={focusInput} readOnly={readOnly}/>;
 const next=()=>{if(field&&!validation.valid){setAttempted(true);setError(validation.message||'입력을 확인하세요.');inputRef.current?.focus();return;}move(pages[Math.min(pages.length-1,pageIndex+1)].id);};
 const openRecord=(value:CourseWorkbook)=>{if(store.replace(value)){unsaved.current=false;setCandidate(null);setBackups([]);setDepth('intro');setIndex(readCoursePosition(value));setPopup(null);setError('');setMessage('');redraw();return true;}redraw();return false;};
 const manage=(view:Popup)=>{sequence.current++;if(popup&&popup!==view)popupTrail.current.push(popup);else if(!popup)popupTrail.current=[];setPopup(view);setError('');setMessage('');};
 const manageBack=()=>{sequence.current++;setPopup(popupTrail.current.pop()??null);setError('');setMessage('');};
 const reloadBackups=()=>{try{setBackups(store.recoveryRecords());setBackupIndex(0);setRawBackup(false);setError('');}catch{setError('백업 목록을 읽지 못했습니다. 현재 기록은 유지됩니다.');}};
 useEffect(()=>{const sync=(e:StorageEvent)=>{if(e.key===workbookStorageKey){store.inspectExternalChange();redraw();}};const protect=(e:BeforeUnloadEvent)=>{if(unsaved.current){e.preventDefault();e.returnValue='';}};window.addEventListener('storage',sync);window.addEventListener('beforeunload',protect);return()=>{window.removeEventListener('storage',sync);window.removeEventListener('beforeunload',protect);};},[store]);
 useEffect(()=>{if(!active)return;const key=(e:KeyboardEvent)=>{if(popup==='lesson'&&['baseline','recalculate','scope'].includes(page.kind)&&(e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.repeat&&!e.isComposing&&main.current?.contains(document.activeElement)){e.preventDefault();calculate();}};document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);});
 const numeric=field&&d.inputs[field.id].trim()!==''?Number(d.inputs[field?.id??'']):NaN,unit=field&&Number.isFinite(numeric)?engineeringValue(numeric,field.unit):null;
 const fieldControl=field&&<div className="course-depth-field"><label htmlFor="course-single-input">{field.label} ({field.unit})</label><input ref={inputRef} id="course-single-input" type="number" step="any" value={d.inputs[field.id]} aria-describedby="course-single-help" aria-invalid={attempted&&!validation.valid||undefined} onChange={e=>{if(d.inputs[field.id]===e.target.value)return;d.inputs[field.id]=e.target.value;d.revision++;setError('');setMessage('');save();}}/><p id="course-single-help" className={attempted&&!validation.valid?'course-input-error':'course-unit-hint'}>{attempted&&!validation.valid?validation.message:unit?`${unit.value} ${unit.unit} · 입력 단위는 ${field.unit}입니다.`:`${field.unit} 단위의 숫자를 입력하세요.`}</p></div>;
 const scope=<p className="course-depth-scope">수식 실습 · DRC / LVS / PEX / 실제 시뮬레이션 미실행</p>;
 const savedComparison=<>
  <div className="course-run-cards">
    {d.runs[0]&&<RunCard run={d.runs[0]} label="기준 기록" reference={reference}/>}
    {latest&&d.runs.length>1&&<RunCard run={latest} label="최근 기록" reference={reference}/>}
  </div>
  {comparison.changes.length>0&&<dl className="course-changed-inputs">{comparison.changes.map(change=>{
    const scale=Math.max(Math.abs(change.before),Math.abs(change.after));
    const before=engineeringValue(change.before,change.unit,scale),after=engineeringValue(change.after,change.unit,scale);
    return <div key={change.id}><dt>{change.label}</dt><dd>{before.value} {before.unit} → {after.value} {after.unit}</dd></div>;
  })}</dl>}
  <p><b>관찰한 사실</b><br/>{comparison.observed}</p><p><b>판단 근거</b><br/>{comparison.reason}</p>
 </>;
 let lessonFooter;
 if(page.kind==='finish')lessonFooter=<button className="button primary" onClick={close}>저장 상태 확인하고 닫기</button>;
 else if(['baseline','recalculate'].includes(page.kind)&&state!=='calculated')lessonFooter=<button className="button primary" onClick={calculate}>조건 계산·기록</button>;
 else lessonFooter=<button className="button primary" onClick={next}>{page.kind==='intro'?'실습 시작 →':'다음 →'}</button>;
 const titles:Record<Exclude<Popup,null|'lesson'>,string>={bench:'꽂고 바꾸는 회로 실험',compare:'기준과 최근 계산 비교',missions:'어떤 회로를 배워볼까요?',records:'학습 기록 관리',export:'기록을 파일로 보관',import:'JSON 기록 다시 열기',backup:'이 기기의 백업 복구',new:'새 실험 노트 시작',metadata:'프로젝트 식별 정보',history:'저장한 계산 기록',runSource:'이 계산 기록의 원본',report:'나의 실험 보고서'};
 const backup=backups[backupIndex],candidateMission=courseMissions[browse],candidateProgress=progress.missions[browse];
 return <main ref={main} className="course-practice course-depth-workspace" data-active={active} data-testid="course-practice">
  <header className="course-focus-header"><h1>내 회로 실험 노트</h1></header>
  <section className="course-current-card" aria-label="현재 실습"><div className="course-focus-eyebrow"><span>실습 {index+1} / {courseMissions.length}</span><span>{saveLabels[store.state]}</span></div><h2>{m.title}</h2><p>{m.goal}</p><small>{workbookResultLabels[state]}</small><button className="button primary" onClick={start}>{d.runs.length||d.prediction?'이 실습 이어하기 →':'단계별로 시작하기 →'}</button></section>
  <div className="course-focus-actions">{m.calculator&&<button onClick={()=>manage('bench')}>회로판에서 자유 실험</button>}<button onClick={()=>{setBrowse(index);manage('missions');}}>다른 실습 살펴보기</button><button onClick={()=>manage('records')}>기록·백업</button></div>
  {['conflict','invalid','unavailable'].includes(store.state)&&<div role="alert" className="course-error"><p>{store.message}</p><button onClick={()=>manage('export')}>작성 내용 보관하기</button></div>}
  <small className="course-focus-note">이 기기에 저장 · 외부 AI 호출 없음 · 학습 완료와 엔진 검증은 별개입니다.</small>
  <EduDepthDialog open={active&&popup==='lesson'} title={page.title} subtitle={page.kind==='intro'?undefined:m.title} step={{current:pageIndex+1,total:pages.length}} onClose={close} onBack={pageIndex?()=>move(pages[pageIndex-1].id):undefined} footer={lessonFooter}>
   {page.kind==='intro'&&<><p className="course-depth-lead">{m.goal}</p><p>{m.question}</p>{scope}</>}
   {page.kind==='predict'&&<><p>{m.question}</p><label className="course-depth-label">계산 전 내 예측<textarea placeholder="어느 값이 커질까요? 그렇게 생각한 이유를 한 문장으로 남겨보세요." value={d.prediction} onChange={e=>{d.prediction=e.target.value;save();}}/></label><small>작성 여부를 정답으로 채점하지 않습니다.</small></>}
   {page.kind==='input'&&<>{m.calculator?bench(false,field?.id):fieldControl}<p className="course-depth-callout">이번 페이지에서는 {field?.label}만 설정합니다. 다른 값은 다음 페이지에서 확인합니다.</p></>}
   {['baseline','recalculate'].includes(page.kind)&&<><p>{page.kind==='baseline'?'입력 조건을 확인한 뒤 기준 결과를 기록하세요. 아래는 현재 입력의 수식 미리보기이며 저장된 계산 기록과 구분됩니다.':'한 변수만 바꾼 조건을 기록합니다. 이전 결과는 그대로 남습니다.'}</p>{bench(true)}<p className="course-state" data-state={state}>{workbookResultLabels[state]} · r{d.revision}</p>{latest&&<RunCard run={latest} label={comparison.fresh?'현재 조건':'이전 조건'} reference={reference}/>}<small>계산 단축키: Ctrl+Enter / ⌘+Enter</small>{scope}</>}
   {page.kind==='change'&&<><p>기준 조건을 남겼습니다. {field?.label} 하나만 바꾸고 결과가 어떻게 달라질지 생각해 보세요.</p>{m.calculator?bench(false,field?.id):fieldControl}<button onClick={()=>{const change=suggestedExperiment(m,d);save();setMessage(change.message);setError('');}}>추천 값 적용</button><small>추천 값은 실험 출발점입니다. 최적값이나 정답이 아닙니다.</small></>}
   {page.kind==='compare'&&<><p className="course-state" data-state={state}>{workbookResultLabels[state]}</p>{savedComparison}{state!=='calculated'&&<button onClick={()=>move('recalculate')}>현재 조건 다시 계산하기</button>}{scope}</>}
   {page.kind==='scope'&&<><p className="course-depth-lead">워크북에서 MOS 파형은 실행하지 않습니다.</p><p>{m.diagnosis}</p>{latest&&<p>기록 상태: {latest.engine.status} · 전기적 수치 없음</p>}<button onClick={calculate}>실행 불가 사유 기록</button><button className="button primary" onClick={()=>{close();onAppPractice(m.app.includes('quiz'));}}>실제 앱 실습 열기</button></>}
   {page.kind==='explain'&&<><p>{m.diagnosis}</p><label className="course-depth-label">결과를 본 뒤 내 설명<textarea placeholder="바꾼 조건 → 관찰한 수치 → 이유 → 다음 실험" value={d.explanation} onChange={e=>{d.explanation=e.target.value;save();}}/></label><small>내가 쓴 설명입니다. AI가 작성하거나 자동 채점한 답안이 아닙니다.</small></>}
   {page.kind==='finish'&&<><p className="course-depth-lead">이번 실험의 설명을 남겼나요?</p><label className="course-check"><input type="checkbox" checked={d.complete} onChange={e=>{d.complete=e.target.checked;save();}}/>내 설명까지 작성했습니다 (자기 점검)</label>{guidance.selfCompleteWithoutExplanation&&<p className="course-input-error">설명이 비어 있습니다. 이전 페이지에서 관찰한 내용을 적어보세요.</p>}<div className="course-save" data-state={store.state}><b>{saveLabels[store.state]}</b><span>{store.message}</span></div><p>자기 완료는 엔진 PASS나 정답 인증이 아닙니다.</p>{store.state!=='saved'&&<button onClick={save}>저장 재시도</button>}<button onClick={()=>manage('report')}>보고서 확인</button></>}
   {popup==='lesson'&&message&&<p role="status">{message}</p>}{popup==='lesson'&&error&&<p role="alert" className="course-error">{error}</p>}
  </EduDepthDialog>
  <EduDepthDialog open={active&&popup!==null&&popup!=='lesson'} title={popup&&popup!=='lesson'?titles[popup]:''} subtitle={popup==='missions'?`실습 ${browse+1} / ${courseMissions.length}`:popup==='backup'?`복구 후보 ${backups.length?backupIndex+1:0} / ${backups.length}`:undefined} onClose={close} onBack={popupTrail.current.length?manageBack:undefined}
   footer={popup==='bench'&&d.runs.length>1?<button className="button" onClick={()=>manage('compare')}>기준과 최근 계산 비교 →</button>:popup==='missions'?<button className="button primary" onClick={()=>choose(browse)}>이 실습 선택 →</button>:popup==='import'&&candidate?<button className="button primary" onClick={()=>openRecord(candidate)}>백업 후 기록 열기</button>:popup==='new'?<button className="button primary" onClick={()=>openRecord(newCourseWorkbook(newCourseProjectId()))}>백업하고 새 노트 시작</button>:undefined}>
   {popup==='bench'&&<>{bench()}{d.runs.length===1&&<p>기준 기록을 남겼습니다. 값 하나를 바꾸고 다시 계산하면 두 기록을 비교할 수 있습니다.</p>}</>}
   {popup==='compare'&&<>{savedComparison}{!comparison.fresh&&<p className="course-state">현재 회로판에는 아직 기록하지 않은 변경이 있습니다.</p>}{scope}</>}
   {popup==='missions'&&<><label className="course-depth-label">실습 선택<select value={browse} onChange={event=>setBrowse(Number(event.target.value))}>{courseMissions.map((mission,i)=><option key={mission.id} value={i}>{mission.title}</option>)}</select></label><p>{candidateMission.goal}</p><p>{candidateProgress.self_complete?'자기 완료 표시':candidateProgress.started?'진행 중':'시작 전'} · {workbookResultLabels[candidateProgress.result]}</p><small>다른 실습을 골라도 현재 입력과 기록은 유지됩니다.</small></>}
   {popup==='records'&&<><p>{saveLabels[store.state]} · 자기 완료 {progress.completed}/{courseMissions.length}</p><button className="edu-depth-choice" onClick={()=>manage('export')}><b>내보내기·보고서</b><small>JSON으로 옮기거나 내 설명을 보고서로 보관합니다.</small></button><button className="edu-depth-choice" onClick={()=>manage('import')}><b>이어서 열기·복구</b><small>JSON 원본 또는 이 기기의 백업에서 가져옵니다.</small></button><button className="edu-depth-choice" onClick={()=>manage('metadata')}><b>이 기록 확인·새 노트</b><small>프로젝트 식별 정보와 현재 미션 계산 기록을 확인합니다.</small></button></>}
   {popup==='export'&&<><p>JSON은 다시 열 수 있는 학습 원본입니다. 보고서는 조건과 내 설명을 읽기 좋게 정리합니다.</p><button className="edu-depth-choice" onClick={exportRecord}><b>JSON 내려받기</b></button><button className="edu-depth-choice" onClick={()=>manage('report')}><b>보고서 미리보기</b></button><p className="course-save">{store.message}</p><button onClick={save}>저장 재시도</button></>}
   {popup==='import'&&<><label>JSON 기록 다시 열기<input type="file" accept="application/json,.json" onChange={async e=>{const current=++sequence.current;setCandidate(null);const file=e.target.files?.[0];if(!file)return;try{if(file.size>2e6)throw Error('2 MB 이하 기록을 선택하세요.');const value=readCourseWorkbook(await file.text());if(current===sequence.current){setCandidate(value);setError('');}}catch(err){if(current===sequence.current)setError((err as Error).message);}}}/></label>{candidate?<p>Edu · {Object.keys(candidate.drafts).length}개 실습 · 프로젝트 {candidate.project_id}<br/>현재 노트를 백업한 뒤 전환합니다.</p>:<p>입력·결과가 맞는 Edu 파일만 엽니다. 확인 전에는 현재 노트를 바꾸지 않습니다.</p>}<button onClick={()=>{manage('backup');reloadBackups();}}>이 기기의 백업에서 찾기 →</button></>}
   {popup==='backup'&&<>{backup?<><p>{backup.source}</p><code>{backup.workbook?.project_id||'읽을 수 없는 원본'}</code><div className="course-depth-pager"><button disabled={backupIndex===0} onClick={()=>{setBackupIndex(backupIndex-1);setRawBackup(false);}}>← 앞 기록</button><button disabled={backupIndex===backups.length-1} onClick={()=>{setBackupIndex(backupIndex+1);setRawBackup(false);}}>다음 기록 →</button></div><button className="button primary" disabled={!backup.workbook} onClick={()=>backup.workbook&&openRecord(backup.workbook)}>현재 노트 백업 후 후보 열기</button><button onClick={()=>download(backup.raw,'Resistor-Edu-recovery-original.json')}>선택한 원본 내려받기</button><button onClick={()=>setRawBackup(!rawBackup)}>{rawBackup?'원본 닫기':'원본 확인'}</button>{rawBackup&&<pre>{backup.raw}</pre>}</>:<p>현재 읽을 수 있는 백업이 없습니다. 새로고침하거나 JSON 파일을 선택하세요.</p>}<button onClick={reloadBackups}>백업 목록 새로고침</button></>}
   {popup==='metadata'&&<><p className="course-meta">edition: edu<br/>schema_version: {w.schema_version}<br/>project_id: {w.project_id}<br/>course_revision: {w.course_revision}<br/>현재 미션 revision: {d.revision}</p><button className="edu-depth-choice" onClick={()=>{setRunIndex(Math.max(0,d.runs.length-1));manage('history');}}><b>현재 미션 계산 기록 {d.runs.length}개 확인</b></button><button className="edu-depth-choice" onClick={()=>manage('new')}><b>별도의 새 노트 시작</b><small>현재 노트는 백업한 후 보관합니다.</small></button></>}
   {popup==='history'&&<>{d.runs[runIndex]?<><p>기록 {runIndex+1} / {d.runs.length} · 현재 r{d.revision}</p><RunCard run={d.runs[runIndex]} label="저장한 기록" reference={reference}/><p>{d.runs[runIndex].revision===d.revision?'현재 미션 revision에 저장된 결과입니다.':'이전 revision의 결과입니다. 현재 조건의 결과로 해석하지 마세요.'}</p><button onClick={()=>manage('runSource')}>입력·엔진·원본 JSON 확인 →</button><div className="course-depth-pager"><button disabled={runIndex===0} onClick={()=>setRunIndex(runIndex-1)}>← 앞 기록</button><button disabled={runIndex===d.runs.length-1} onClick={()=>setRunIndex(runIndex+1)}>다음 기록 →</button></div></>:<p>아직 계산·실행 기록이 없습니다.</p>}</>}
   {popup==='runSource'&&<>{d.runs[runIndex]?<><p>기록 {runIndex+1} / {d.runs.length} · 저장 r{d.runs[runIndex].revision} · 현재 r{d.revision}</p><p>저장 당시의 입력과 계산 출처입니다. 원본을 읽어도 계산을 다시 실행하거나 기록을 바꾸지 않습니다.</p><pre>{JSON.stringify(d.runs[runIndex],null,2)}</pre></>:<p>확인할 기록이 없습니다. 이전으로 돌아가 기록을 선택하세요.</p>}</>}
   {popup==='new'&&<><p className="course-depth-lead">현재 노트를 지우지 않고 새로 시작합니다.</p><p>원본과 현재 작성 내용을 백업·저장할 수 있을 때만 전환합니다. 중요한 기록은 먼저 JSON으로 내려받으세요.</p><button onClick={exportRecord}>현재 노트 JSON 내려받기</button></>}
   {popup==='report'&&<><button className="button primary" onClick={()=>{setPopup(null);requestAnimationFrame(()=>requestAnimationFrame(()=>window.print()));}}>보고서 인쇄 / PDF</button><div className="course-report" aria-label="실험 보고서 미리보기" dangerouslySetInnerHTML={{__html:workbookReport(w)}}/></>}
   {popup!=='lesson'&&error&&<p role="alert" className="course-error">{error}</p>}{popup!=='lesson'&&message&&<p role="status">{message}</p>}
  </EduDepthDialog>
  <div className="course-report course-print-report" dangerouslySetInnerHTML={{__html:workbookReport(w)}}/>
 </main>;
}
