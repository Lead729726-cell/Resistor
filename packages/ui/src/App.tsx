import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { rpc, isLocalWorkbench, type CurrentFlow, type Device, type Doctor, type LayoutCommand, type Marker, type Project, type Run, type Scene, type SchematicCommand } from '@mos/contracts';
import { LayoutViewer, DesignReviewPanel, type ViewerFocus, type ViewerDisplay, type ExtractedMapping } from '@mos/viewer';
import Schematic from './SchematicEditor';
import {makePlacedDevice} from './schematic-drawing';
import {ShapeInspector} from './ShapeInspector';
import TestbenchEditor from './TestbenchEditor';
import Experiments from './Experiments';
import WorkspaceBrowser from './WorkspaceBrowser';
import Collaboration, { useCollaborationStatus } from './Collaboration';
import { cloud } from '@mos/cloud';
import { formatNumber } from './WavePlot';
import WaveformWorkbench from './WaveformWorkbench';
import { comparableRuns } from '../../analysis/src/waveform';
import DigitalVerification from './DigitalVerification';
import ChipReferenceResults from './ChipReferenceResults';
import './styles.css';
import StandaloneViewer from './StandaloneViewer';
import PdkSetupWizard from './PdkSetupWizard';
import CurrentPathEditor from './CurrentPathEditor';
import CommercialBackendPanel from './CommercialBackendPanel';
import InterchangePanel from './InterchangePanel';
import NativeDatabasePanel from './NativeDatabasePanel';
import ProcessPanel, { type ProcessDocument } from './ProcessPanel';
import IntegratedTools from './IntegratedTools';
import DesignAssistant from './DesignAssistant';
import SemiconductorStarters from './SemiconductorStarters';
import DigitalWorkbench, {UnitResults} from './DigitalWorkbench';
import HierarchyTransfer, {copyHierarchy} from './HierarchyTransfer';
import RuntimeDiagnostics from './RuntimeDiagnostics';
import DesktopUpdates from './DesktopUpdates';
import Brand, {RegisterMark} from './Brand';
import AppearanceControl from './AppearanceControl';
import CalculatorHub from './CalculatorHub';
import { calculatorPaths } from '../../calculators/src';
import {editingText,deleteDesignKey,shortcutLabel,appleKeyboard,resolveShortcut,dispatchMenuHistory} from './shortcuts';
import ShortcutHelp from './ShortcutHelp';
import Status from './RunStatus';
import WorkbenchMenu from './WorkbenchMenu';
import NewProject from './NewProject';
import ExecutionReadiness from './ExecutionReadiness';
import {useDialogFocus} from './useDialogFocus';
import {freshnessExplanation,currentFlowFreshness} from './run-status';
import {productEdition,educationMode,editionStorageKey} from './product-edition';
import EducationLab from './EducationLab';
import InverterLesson from './InverterLesson';
import SelfStudy from './SelfStudy';
import LearningDashboard from './LearningDashboard';
import CoursePractice from './CoursePractice';
import EduCircuitFigure from './EduCircuitFigure';
import EduLectureGuide from './EduLectureGuide';
import {EduLectureContext} from './edu-lecture-context';
import {courseLectures,lectureStorageKey,readLectureProgress,type LectureTarget} from '../../education/src/course-lecture';
import SpatialWorkbench from './SpatialWorkbench';
import EduDepthDialog from './EduDepthDialog';
import EduLegalGuide from './EduLegalGuide';
import {eduLaunchGroups,eduLaunchActivities,eduLearningTools,eduSettingsTools,eduWorkspaceFlow,initialEduWorkspaceFlow,eduWorkspaceChoice,eduWorkspaceTarget,eduWorkspaceToolTarget,type EduWorkspaceAction,type EduLearningTool} from './edu-workspace-flow';
import './edu-modes.css';
import {readEduRoute,eduHash,eduResumeKey,eduDesignResumeKey,readEduResume,initialEduDesignRoute,eduRouteLabel,type EduRoute,type EduResume} from './edu-navigation';
import {linkedObservation} from '../../education/src/inverter';
import {readPreference,writePreference,removePreference,readRecentProjects} from './ui-preferences';
import type {EducationCourse} from './education-courses';
import './workbench-usability.css';
import './precision-workbench.css';
import { applyPdk, parsePdkLayers, type PdkDisplay } from '@mos/importer';

type WorkspaceTab = 'schematic' | 'layout2d' | 'layout3d' | 'simulation';
type PanelTab = 'jobs' | 'logs' | 'drc' | 'lvs' | 'pex' | 'measurements';
type Modal = 'new' | 'open' | 'import' | 'artifact' | 'doctor' | 'workspace' | 'collaboration' | 'testbench' | 'experiments' | 'via' | 'pdk-setup' | 'current-path' | 'commercial-backend' | 'interchange' | 'native-database' | 'design-review' | 'integrated-tools' | 'assistant' | 'process' | 'semiconductor-starters' | 'digital-workbench' | 'hierarchy-transfer' | 'readiness' | 'inverter-lesson' | 'education' | null;
const workspaceLabels: Record<WorkspaceTab, string> = { schematic: '회로도 / Schematic', layout2d: 'Layout 2D', layout3d: 'Layout 3D', simulation: '시뮬레이션 / Simulation' };
const panelLabels: Record<PanelTab, string> = { jobs: '작업 / Jobs', logs: 'Logs', drc: 'DRC', lvs: 'LVS', pex: 'PEX', measurements: '측정 / Measurements' };
const kindLabels: Record<Device['kind'], string> = { nmos: 'NMOS', pmos: 'PMOS', resistor: '저항 / Resistor', capacitor: '커패시터 / Capacitor', voltage: '전압원 / Voltage', current: '전류원 / Current', ground: 'Ground', port: 'Port', block: 'Hierarchical block' };
const executionLabels: Record<string, string> = { queued: '대기', running: '실행 중', completed: '완료', failed: '실행 실패', canceled: '취소' };
const activeRun = (run: Run) => run.execution_status === 'queued' || run.execution_status === 'running';
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
const fileBase64=(file:File)=>new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(file);});
const stored = <T,>(key: string, fallback: T): T => { try { return JSON.parse(readPreference(key) || 'null') ?? fallback; } catch { return fallback; } };
function Icon({ name, size = 16 }: { name: string; size?: number }) {
  const paths: Record<string, string> = { save: 'M4 3h12l4 4v14H4z M7 3v7h9V3 M7 21v-7h10v7', play: 'M7 4l13 8-13 8z', grid: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z', cube: 'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10', circuit: 'M3 6h5v12H3 M8 9h8 M8 15h8 M16 4v16 M16 6h5 M16 18h5', wave: 'M2 12h4l3-8 6 16 3-8h4', folder: 'M3 6h7l2 3h9v11H3z', plus: 'M12 4v16 M4 12h16', undo: 'M9 5L3 11l6 6 M3 11h11a6 6 0 016 6', redo: 'M15 5l6 6-6 6 M21 11H10a6 6 0 00-6 6', refresh: 'M20 8a8 8 0 10.3 7 M20 3v5h-5', check: 'M4 12l5 5L20 6', tool: 'M14 3a6 6 0 00-7 8l-5 7 4 4 7-5a6 6 0 008-7l-4 4-4-4 4-4z', file: 'M5 2h9l5 5v15H5z M14 2v6h5 M8 13h8 M8 17h8', close: 'M5 5l14 14 M5 19L19 5', sun: 'M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2 M16 12a4 4 0 11-8 0 4 4 0 018 0', down: 'M6 9l6 6 6-6', warning: 'M12 2l10 19H2z M12 8v6 M12 17v1', export: 'M12 15V2 M7 7l5-5 5 5 M4 13v8h16v-8', stop: 'M5 5h14v14H5z', layers: 'M12 2l10 5-10 5L2 7z M2 12l10 5 10-5 M2 17l10 5 10-5' };
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name] || paths.file}/></svg>;
}
function DeviceInspector({ device, revision, onCommand, readOnly = false }: { device: Device; revision: number; readOnly?: boolean; onCommand: (command: SchematicCommand) => Promise<void> }) {
  const [parameters, setParameters] = useState(device.parameters);
  const modeledPassive = !!device.model && (device.kind === 'resistor' || device.kind === 'capacitor');
  const [pins, setPins] = useState(device.pins);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [draftRevision, setDraftRevision] = useState(revision);
  const editingId = useRef(device.id);
  useEffect(() => {
    if (editingId.current === device.id && dirty) return;
    editingId.current = device.id; setParameters(device.parameters); setPins(device.pins); setDraftRevision(revision); setDirty(false);
  }, [device, revision, dirty]);
  const resetDraft = () => { setParameters(device.parameters); setPins(device.pins); setDraftRevision(revision); setDirty(false); };
  const apply = async () => {
    setSaving(true);
    try {
      if (JSON.stringify(parameters) !== JSON.stringify(device.parameters)) await onCommand({ type: 'update_device', id: device.id, parameters });
      for (const [pin, net] of Object.entries(pins)) if (device.pins[pin] !== net) await onCommand({ type: 'set_pin', id: device.id, pin, net });
      setDirty(false);
    } catch { /* The transport displays the typed worker error in the shared banner. */ } finally { setSaving(false); }
  };
  return <><div className="inspector-device"><span className={`device-symbol ${device.kind}`}>{device.kind === 'nmos' || device.kind === 'pmos' ? 'M' : device.kind.slice(0, 1).toUpperCase()}</span><div><strong>{device.name}</strong><span>{kindLabels[device.kind]}</span></div><span className="tag">IR</span></div><label className="field-label">Model / subcircuit</label><code className="model-name">{device.model || 'Primitive / native'}</code><div className="inspector-subhead">PARAMETERS <span>실제 netlist에 적용</span></div><div className="parameter-list">{Object.entries(parameters).map(([key, value]) => <label key={key}><span>{key}<small>{key.endsWith('_um') ? 'µm' : ''}</small></span><input disabled={readOnly || (modeledPassive && key === 'value')} title={modeledPassive && key === 'value' ? '초기 목표 SI 값 · 실제 PDK 모델은 W/L로 계산합니다.' : undefined} aria-label={`${device.name} ${key}`} value={value} onChange={event => { setDirty(true); setParameters(current => ({ ...current, [key]: typeof value === 'number' ? Number(event.target.value) : event.target.value })); }} type={typeof value === 'number' ? 'number' : 'text'} step="any"/></label>)}</div><div className="inspector-subhead">PIN → NET <span>정확한 연결 graph</span></div><div className="parameter-list pin-list">{Object.entries(pins).map(([pin, net]) => <label key={pin}><span className="pin-name">{pin}</span><input disabled={readOnly} aria-label={`${device.name} pin ${pin}`} value={net} placeholder="floating" onChange={event => { setDirty(true); setPins(current => ({ ...current, [pin]: event.target.value })); }}/></label>)}</div><div className="inspector-draft-note" data-testid="inspector-draft">{dirty ? <><span>{draftRevision !== revision ? `입력 유지 · 원본 r${draftRevision}, 현재 r${revision}` : '저장하지 않은 입력'}</span><button className="text-button" onClick={resetDraft}>서버 값으로 되돌리기</button></> : null}</div><button className="button primary full" disabled={saving || readOnly || !dirty} onClick={() => void apply()}><Icon name="check"/>{saving ? '적용 중…' : '변경 적용 / Apply'}</button><p className="inspector-note">{modeledPassive ? 'PDK R/C는 W/L로 정의된 공정 모델로 계산합니다. value는 초기 목표 SI 값이며 읽기 전용입니다. 레이아웃 수정 후 LVS를 다시 확인하세요.' : 'W/L 변경은 시뮬레이션에 적용됩니다. 지원하는 PCell만 layout에서 재생성할 수 있습니다.'}</p><button className="button danger full" disabled={readOnly} onClick={() => void onCommand({ type: 'delete_device', id: device.id }).catch(() => {})}>소자 삭제 / Delete</button></>;
}

export default function App({showLicenseSettings=isLocalWorkbench()}:{showLicenseSettings?:boolean}={}) {
  const calculatorMode = (location.pathname === '/'&&!educationMode) || calculatorPaths.includes(location.pathname);
  const [viewerOnly,setViewerOnly]=useState(()=>new URLSearchParams(location.search).get('mode')==='viewer');
  useEffect(()=>viewerOnly?window.mos?.onMenuCommand?.(command=>{if(command!=='save'&&editingText(document.activeElement))document.execCommand(command);}):undefined,[viewerOnly]);
  return <>{!educationMode&&<DesktopUpdates/>}{calculatorMode && !viewerOnly ? <CalculatorHub/> : viewerOnly ? <StandaloneViewer onExit={()=>setViewerOnly(false)}/> : educationMode ? <EduWorkspace showLicenseSettings={showLicenseSettings} onViewer={()=>setViewerOnly(true)}/> : <DesignWorkspace onViewer={()=>setViewerOnly(true)}/>}</>;
}
function EduWorkspace({onViewer,showLicenseSettings}:{onViewer:()=>void;showLicenseSettings:boolean}){
  useEffect(()=>{document.title=productEdition.name;},[]);
  const [route,setRoute]=useState<EduRoute>(()=>readEduRoute(location.hash));
  const routeRef=useRef(route);routeRef.current=route;
  const [resume,setResume]=useState<EduResume|null>(()=>readEduResume(stored(eduResumeKey,null)));
  const [lastDesignRoute,setLastDesignRoute]=useState(()=>initialEduDesignRoute(route,stored(eduDesignResumeKey,null),resume));
  const [workbookOpened,setWorkbookOpened]=useState(route.mode==='workbook');
  const [lectureOpen,setLectureOpen]=useState(false);
  const [lectureProgress,setLectureProgress]=useState(()=>readLectureProgress(readPreference(lectureStorageKey)));
  const [lectureMission,setLectureMission]=useState<{id:string;sequence:number}>({id:'',sequence:0});
  const [lecturePuzzle,setLecturePuzzle]=useState<{id:string;sequence:number}>({id:'',sequence:0});
  const [quizNavigation,setQuizNavigation]=useState(0);
  const [designOpened,setDesignOpened]=useState(route.mode==='design'),[quizOpened,setQuizOpened]=useState(route.mode==='quiz');
  const [quizPanel,setQuizPanel]=useState<'questions'|'puzzles'|'league'>(route.mode==='quiz'?route.panel:'questions');
  const [updateReady,setUpdateReady]=useState(false);
  const [flow,flowAction]=useReducer(eduWorkspaceFlow,undefined,initialEduWorkspaceFlow);
  const flowPage=useRef(flow.page),lastPanelPage=useRef(flow.page),panelOrigin=useRef<HTMLElement|null>(null);flowPage.current=flow.page;
  const openPanel=(action:EduWorkspaceAction)=>{if(flowPage.current==='closed')panelOrigin.current=document.activeElement instanceof HTMLElement?document.activeElement:null;flowAction(action);};
  const closePanel=()=>flowAction({type:'close'}),backPanel=()=>flowAction({type:'back'});
  const openLauncher=()=>openPanel({type:'open-launcher'});
  useEffect(()=>{const wasOpen=lastPanelPage.current!=='closed';lastPanelPage.current=flow.page;if(flow.page!=='closed'||!wasOpen)return;const frame=requestAnimationFrame(()=>{const target=panelOrigin.current;if(!document.querySelector('dialog[open]')&&target?.isConnected&&target.getClientRects().length)target.focus({preventScroll:true});});return()=>cancelAnimationFrame(frame);},[flow.page]);
  useEffect(()=>{const returned=()=>{if(flowPage.current==='license')flowAction({type:'open-settings'});};window.addEventListener('resistor:license-closed',returned);return()=>window.removeEventListener('resistor:license-closed',returned);},[]);
  useEffect(()=>{if(flow.page!=='license'||!isLocalWorkbench())return;const frame=requestAnimationFrame(()=>{if(flowPage.current==='license')window.dispatchEvent(new Event('resistor:license-open'));});return()=>cancelAnimationFrame(frame);},[flow.page]);
  const navigate=(next:EduRoute)=>{closePanel();routeRef.current=next;if(next.mode==='workbook')setWorkbookOpened(true);if(next.mode==='design'){setDesignOpened(true);setLastDesignRoute(next);}if(next.mode==='quiz'){setQuizOpened(true);setQuizPanel(next.panel);setQuizNavigation(n=>n+1);}const hash=eduHash(next);if(location.hash!==hash)history.pushState(null,'',hash);setRoute(next);};
  useEffect(()=>{const sync=()=>{flowAction({type:'close'});const next=readEduRoute(location.hash);routeRef.current=next;setRoute(next);if(next.mode==='workbook')setWorkbookOpened(true);if(next.mode==='design'){setDesignOpened(true);setLastDesignRoute(next);}if(next.mode==='quiz'){setQuizOpened(true);setQuizPanel(next.panel);}};window.addEventListener('popstate',sync);window.addEventListener('hashchange',sync);return()=>{window.removeEventListener('popstate',sync);window.removeEventListener('hashchange',sync);};},[]);
  const routeHash=eduHash(route);
  useEffect(()=>{if(route.mode==='home')return;const next:EduResume={schema_version:1,edition:'edu',hash:routeHash,updated_at:new Date().toISOString()};setResume(next);try{localStorage.setItem(eduResumeKey,JSON.stringify(next));}catch{/* Navigation remains available without browser storage. */}},[routeHash]);
  useEffect(()=>{
    const syncResume=(event:StorageEvent)=>{
      if(event.key===eduResumeKey||event.key===null)setResume(readEduResume(stored(eduResumeKey,null)));
    };
    window.addEventListener('storage',syncResume);
    return ()=>window.removeEventListener('storage',syncResume);
  },[]);
  useEffect(()=>{if(!designOpened)return;const next:EduResume={schema_version:1,edition:'edu',hash:eduHash(lastDesignRoute),updated_at:new Date().toISOString()};writePreference(eduDesignResumeKey,JSON.stringify(next));},[lastDesignRoute,designOpened]);
  const launchOpen=flow.page.startsWith('launch-');
  const launchStep=flow.page==='launch-goal'?1:2;
  const launchChoice=eduWorkspaceChoice(flow);
  const launchGroup=eduLaunchGroups.find(group=>group.id===flow.group)!;
  const designStarted=!!lastDesignRoute.lessonId||lastDesignRoute.step>1;
  const firstDesign=flow.group==='design'&&!designStarted;
  const launchLabel=firstDesign?'설계 실습 시작':{
    workbook:'워크북 열기',questions:'문제 열기',puzzles:'퍼즐 열기',
    'resume-design':'설계 이어가기','new-design':'실습 선택 화면 열기',
  }[launchChoice.id];
  const launch=()=>{const next=eduWorkspaceTarget(flow,lastDesignRoute);if(next)navigate(next);};
  const changeDesignStep=(step:number)=>{
    const current=routeRef.current;
    if(current.mode==='design')navigate({...current,step});
  };
  const openLearningTool=(tool:EduLearningTool)=>{if(tool==='preview'){flowAction({type:'open-preview'});return;}const next=eduWorkspaceToolTarget(flow,tool);if(next)navigate(next);};
  const launchLecture=(target:LectureTarget)=>{
    if(target.activity==='updates'){openPanel({type:'open-tool',tool:'updates'});return;}
    if(target.activity==='home'){navigate({mode:'home'});return;}
    if(target.activity==='workbook'){if(target.missionId)setLectureMission(current=>({id:target.missionId!,sequence:current.sequence+1}));navigate({mode:'workbook'});return;}
    if(target.activity==='puzzles'){if(target.puzzleId)setLecturePuzzle(current=>({id:target.puzzleId!,sequence:current.sequence+1}));navigate({mode:'quiz',panel:'puzzles'});return;}
    if(target.activity==='questions'){navigate({mode:'quiz',panel:'questions'});return;}
    navigate({mode:'design',step:target.designStep??1,...(lastDesignRoute.lessonId?{lessonId:lastDesignRoute.lessonId}:{})});
  };
  const lectureIndex=courseLectures.findIndex(lesson=>lesson.id===lectureProgress.lesson_id);
  const homeLecture=courseLectures[lectureIndex];
  // Older guides stored the reading position without a time. Keep a dated activity ahead of it.
  const newerLecture=lectureProgress.started && lectureProgress.updated_at && resume && Date.parse(lectureProgress.updated_at)>Date.parse(resume.updated_at);
  const recentActivity=resume && !newerLecture ? readEduRoute(resume.hash) : null;
  const showDividerPreview=!recentActivity && (lectureIndex===0 || homeLecture.target.missionId==='divider');
  const firstVisit=!recentActivity && !lectureProgress.started;
  return <EduLectureContext.Provider value={()=>setLectureOpen(true)}><div className="edu-workspace edu-focused-workspace">
    <header className="edu-mode-header edu-focused-header" data-edu-mode-controls>
      <button className="edu-home-brand" aria-label="Resistor Edu 학습 홈" title="학습 홈으로" onClick={()=>navigate({mode:'home'})}><RegisterMark size={28}/><span>Resistor <small>Edu</small></span></button>
      <div className="edu-current-location">{route.mode!=='home'&&<><button className="edu-back-home" onClick={()=>navigate({mode:'home'})}>← 홈</button><span className="edu-current-activity">{eduRouteLabel(route)}</span></>}</div>
      <div className="edu-header-actions"><button className="button" aria-haspopup="dialog" onClick={()=>openPanel({type:'open-tools'})}>학습 도구</button><button className="button" aria-haspopup="dialog" aria-description={updateReady?'업데이트 설치 준비 완료':undefined} title={updateReady?'버전·다운로드에서 업데이트를 설치하세요':undefined} onClick={()=>openPanel({type:'open-settings'})}>설정{updateReady&&<span aria-hidden="true" className="edu-update-dot"/>}</button></div>
    </header>
    <EduLectureGuide open={lectureOpen} onOpenChange={setLectureOpen} onPositionChange={setLectureProgress} onLaunch={launchLecture} showDock={route.mode!=='home'}/>
    {route.mode==='home'&&<main className="edu-start edu-home-focus edu-home-simple" data-testid="edu-home">
      <section className="edu-home-feature" data-destination={recentActivity?'activity':'lecture'} aria-labelledby="edu-home-title">
        <div className="edu-home-copy">
          <p className="edu-home-kicker">{firstVisit?`첫 강의 · ${homeLecture.title}`:recentActivity?'마지막으로 연 화면':`강의 따라하기 · ${lectureIndex+1} / ${courseLectures.length}`}</p>
          <h1 id="edu-home-title">{firstVisit?'저항을 바꾸면 전압은 어떻게 될까?':recentActivity?eduRouteLabel(recentActivity):homeLecture.title}</h1>
          {recentActivity&&resume
            ? <time className="edu-home-description" dateTime={resume.updated_at}>{new Date(resume.updated_at).toLocaleString('ko-KR',{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}에 열었어요</time>
            : <p className="edu-home-description">{lectureProgress.started?`설명 ${lectureProgress.step+1} / ${homeLecture.steps.length} · ${homeLecture.steps[lectureProgress.step].title}`:'회로에서 R2를 바꿔 출력 전압을 비교해 보세요.'}</p>}
          <button type="button" className="button primary edu-home-action" aria-haspopup={recentActivity?undefined:'dialog'} onClick={()=>recentActivity?navigate(recentActivity):setLectureOpen(true)}>
            {recentActivity?'이어서 열기':lectureProgress.started?'강의 이어보기':'첫 강의 시작'} <span aria-hidden="true">→</span>
          </button>
        </div>
        {showDividerPreview&&<EduCircuitFigure/>}
      </section>
      <section className="edu-home-pathways" aria-labelledby="edu-home-paths-title">
        <div className="edu-home-section-heading"><h2 id="edu-home-paths-title">직접 실습하기</h2>{recentActivity&&<button type="button" className="edu-home-course-link" aria-haspopup="dialog" onClick={()=>setLectureOpen(true)}>강의 따라하기 <span aria-hidden="true">→</span></button>}</div>
        <nav className="edu-home-modes" aria-label="학습 방식">{eduLaunchGroups.map(group=><button type="button" key={group.id} aria-haspopup="dialog" onClick={()=>openPanel({type:'open-group',group:group.id})}><span><strong>{group.title}</strong><small>{group.description}</small></span><span aria-hidden="true">→</span></button>)}</nav>
      </section>
    </main>}
    <div className="edu-mode-workbook" hidden={route.mode!=='workbook'}>{workbookOpened&&<CoursePractice active={route.mode==='workbook'} requestedMissionId={lectureMission.id} requestSequence={lectureMission.sequence} onAppPractice={quiz=>navigate(quiz?{mode:'quiz',panel:'puzzles'}:{mode:'design',step:1})}/>}</div>
    {route.mode==='projects'&&<LearningDashboard onNew={()=>navigate({mode:'design',step:1})} onOpen={(lessonId,step)=>navigate({mode:'design',step,lessonId})}/>}
    <main className="edu-mode-quiz" hidden={route.mode!=='quiz'} aria-label="퀴즈·자율학습">{quizOpened&&<SelfStudy active={route.mode==='quiz'} initialPanel={quizPanel} navigationKey={quizNavigation} requestedPuzzleId={lecturePuzzle.id} puzzleRequestSequence={lecturePuzzle.sequence} onPanelChange={panel=>navigate({mode:'quiz',panel})}/>}</main>
    <div className="edu-mode-design" hidden={route.mode!=='design'} aria-label="설계·시뮬레이션 학습">{designOpened&&<DesignWorkspace active={route.mode==='design'} guidedStep={route.mode==='design'?route.step:lastDesignRoute.step} requestedLessonId={lastDesignRoute.lessonId} onLessonId={id=>{setLastDesignRoute(previous=>previous.lessonId===id?previous:{...previous,lessonId:id});const current=routeRef.current;if(current.mode==='design'&&current.lessonId!==id){const next={...current,lessonId:id};routeRef.current=next;history.replaceState(null,'',eduHash(next));setRoute(next);}}} onGuidedStep={changeDesignStep} onViewer={onViewer} onStudyMode={()=>navigate({mode:'quiz',panel:'questions'})}/>}</div>
    <EduDepthDialog open={launchOpen} title={launchStep===1?'학습 방식 선택':launchGroup.title} step={{current:launchStep,total:2}} onClose={closePanel} onBack={backPanel} footer={launchStep===2?<button className="button primary" onClick={launch}>{launchLabel} →</button>:undefined}>
      {launchStep===1&&<div className="edu-launch-choices" aria-label="학습 방식">{eduLaunchGroups.map(option=><button type="button" className="edu-depth-choice" key={option.id} onClick={()=>flowAction({type:'choose-group',group:option.id})}><b>{option.title}</b><small>{option.description}</small></button>)}</div>}
      {launchStep===2&&<>{!firstDesign&&<fieldset className="edu-focused-options edu-launch-options"><legend>활동 선택</legend>{eduLaunchActivities[flow.group].map(option=><label key={option.id}><input type="radio" name="edu-launch-activity" checked={launchChoice.id===option.id} aria-describedby={launchChoice.id===option.id?'edu-activity-note':undefined} onChange={()=>flowAction({type:'choose-activity',activity:option.id})}/><span><strong>{option.title}</strong></span></label>)}</fieldset>}<p className="edu-activity-note" id="edu-activity-note" aria-live="polite">{firstDesign?'실습을 고르고 회로 연결부터 한 단계씩 시작합니다.':launchChoice.id==='resume-design'?eduRouteLabel(lastDesignRoute):launchChoice.description}</p></>}
    </EduDepthDialog>
    <EduDepthDialog hideLectureAction open={flow.page==='tools'} title="학습 도구" onClose={closePanel}>
      <div className="edu-tool-list">{route.mode!=='home'&&<button type="button" className="edu-depth-choice" onClick={openLauncher}><b>다른 학습 선택</b><small>퀴즈·공부와 설계 실습을 전환합니다.</small></button>}{eduLearningTools.map(tool=><button type="button" className="edu-depth-choice" key={tool.id} onClick={()=>openLearningTool(tool.id)}><b>{tool.title}</b><small>{tool.description}</small></button>)}</div>
    </EduDepthDialog>
    <EduDepthDialog hideLectureAction open={flow.page==='settings'} title="앱 설정" onClose={closePanel}>
      <div className="edu-tool-list">{eduSettingsTools.filter(tool=>tool.id!=='license'||showLicenseSettings).map(tool=><button type="button" className="edu-depth-choice" key={tool.id} onClick={()=>flowAction({type:'open-tool',tool:tool.id})}><b>{tool.title}</b><small>{tool.id==='updates'&&updateReady?'새 버전 다운로드 완료 · 설치하고 다시 시작':tool.description}</small></button>)}</div>
    </EduDepthDialog>
    <EduDepthDialog hideLectureAction open={flow.page==='preview'} title="작업대 미리보기" onClose={closePanel} onBack={backPanel}>
      <SpatialWorkbench active={flow.page==='preview'}/>
    </EduDepthDialog>
    <AppearanceControl open={flow.page==='appearance'} onOpenChange={open=>open?openPanel({type:'open-tool',tool:'appearance'}):closePanel()} onBack={backPanel} hideTrigger/>
    <DesktopUpdates inline onReadyChange={setUpdateReady} open={flow.page==='updates'} onOpenChange={open=>open?openPanel({type:'open-tool',tool:'updates'}):closePanel()} onBack={backPanel} hideTrigger/>
    <EduLegalGuide open={flow.page==='legal'} onClose={closePanel} onBack={backPanel}/>
  </div></EduLectureContext.Provider>;
}
function DesignWorkspace({onViewer,active=true,onStudyMode,guidedStep,onGuidedStep,requestedLessonId,onLessonId}:{requestedLessonId?:string;onLessonId?:(id:string)=>void;onViewer:()=>void;active?:boolean;onStudyMode?:()=>void;guidedStep?:number;onGuidedStep?:(step:number)=>void}) {
  const { status: collaboration, error: collaborationError, refresh: refreshCollaboration } = useCollaborationStatus();
  const localProjectBeforeSharing = useRef<string | null>(null);
  const cloudProjectRef = useRef<string | null>(null);
  const cursorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCursor = useRef<{ x: string; y: string; layer_id?: string } | null>(null);
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [bootAttempt,setBootAttempt]=useState(0);
  const [preferenceWarning,setPreferenceWarning]=useState(false);
  const [project, setProject] = useState<Project | null>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [pdkDisplay,setPdkDisplay]=useState<PdkDisplay|null>(null);
  const displayScene=useMemo(()=>scene&&pdkDisplay?applyPdk(scene,pdkDisplay):scene,[scene,pdkDisplay]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [tab, setTab] = useState<WorkspaceTab>('layout3d');
  const [panel, setPanel] = useState<PanelTab>('jobs');
  const [selectedShape, setSelectedShape] = useState<string | null>(null);
  const [viewerFocus, setViewerFocus] = useState<ViewerFocus | undefined>();
  const [schematicCell, setSchematicCell] = useState<string | null>(null);
  const [blockPlacementRequest,setBlockPlacementRequest]=useState(0);
  const remoteClient = cloud.isRemoteClient();
  const [selectedDevice, setSelectedDevice] = useState<string | null>(null);

  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [log, setLog] = useState('');
  const [modal, setModal] = useState<Modal>(educationMode?'inverter-lesson':null);
  const [designToolsOpen,setDesignToolsOpen]=useState(false);
  const designToolOrigin=useRef(false),designToolsTrigger=useRef<HTMLButtonElement>(null);
  const closeDesignTools=useCallback(()=>{setDesignToolsOpen(false);requestAnimationFrame(()=>{const trigger=designToolsTrigger.current;if(trigger?.isConnected&&!document.querySelector('dialog[open]'))trigger.focus({preventScroll:true});});},[]);
  const closeWorkspaceModal=useCallback(()=>{setModal(null);if(educationMode&&designToolOrigin.current){designToolOrigin.current=false;setDesignToolsOpen(true);}},[]);
  useEffect(()=>{if(!active||modal)setDesignToolsOpen(false);if(!active||!modal||modal==='inverter-lesson')designToolOrigin.current=false;},[active,modal]);
  useEffect(()=>{if(active&&guidedStep)setModal('inverter-lesson');},[active,guidedStep]);
  const [shortcutHelpOpen,setShortcutHelpOpen]=useState(false);
  const [integratedInitialTab, setIntegratedInitialTab] = useState<'pvt'|'routing'|'design'|'verification'>('pvt');
  const [processDocument,setProcessDocument] = useState<ProcessDocument|null>(null);
  const [projectName, setProjectName] = useState('내 첫 회로');
  const [example, setExample] = useState('schematic');
  const [importPath, setImportPath] = useState('');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importSidecar, setImportSidecar] = useState<File | null>(null);
  const [viaType, setViaType] = useState('via1');
  const [viaX, setViaX] = useState('0'), [viaY, setViaY] = useState('0'), [viaNet, setViaNet] = useState('');
  const [viaWidth, setViaWidth] = useState(''), [viaHeight, setViaHeight] = useState('');
  const [artifact, setArtifact] = useState<unknown>(null);
  const [netlister, setNetlister] = useState('native');
  const [analysis, setAnalysis] = useState('tran');
  const [dcSweep, setDcSweep] = useState('vgs'), [vgsBias, setVgsBias] = useState(1.8);
  const [postLayout, setPostLayout] = useState(false);
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [simulationId, setSimulationId] = useState<string | null>(null);
  const [currentPathOverrides, setCurrentPathOverrides] = useState<Record<string, CurrentFlow>>({});
  const [display, setDisplay] = useState<ViewerDisplay | undefined>(() => stored(editionStorageKey('mos.display'), undefined));
  const editViewRef=useRef({scene,display});editViewRef.current={scene,display};
  const [split, setSplit] = useState(false);
  const [explorerOpen, setExplorerOpen] = useState(() => stored(editionStorageKey('register.explorer-open'), window.innerWidth > 820));
  const [inspectorOpen, setInspectorOpen] = useState(() => stored(editionStorageKey('register.inspector-open'), !educationMode&&window.innerWidth > 1120));
  const [resultsOpen, setResultsOpen] = useState(() => stored(editionStorageKey('register.results-open'), !educationMode));
  useEffect(() => {
    try { localStorage.setItem(editionStorageKey('register.explorer-open'), JSON.stringify(explorerOpen)); localStorage.setItem(editionStorageKey('register.inspector-open'), JSON.stringify(inspectorOpen)); localStorage.setItem(editionStorageKey('register.results-open'), JSON.stringify(resultsOpen)); } catch { /* Panels remain usable without storage. */ }
  }, [explorerOpen, inspectorOpen, resultsOpen]);
  const [extractedMapping, setExtractedMapping] = useState<ExtractedMapping | undefined>(undefined);
  const [mappingError, setMappingError] = useState<string | null>(null);
  const mounted = useRef(true);
  const sharedLoading = Boolean(collaboration?.room && (!project || cloudProjectRef.current !== project.id));
  const readOnly = collaboration?.room?.role === 'viewer' || sharedLoading || busy.includes('cloud-project');
  const projectRef = useRef(project); projectRef.current = project;
  const dialogRef=useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef,active?modal:null,educationMode?'[data-edu-mode-controls]':undefined);
  const action = useCallback(async <T,>(key: string, operation: () => Promise<T>, propagate = false): Promise<T | undefined> => {
    setBusy(current => [...current, key]); setError(null);
    try { return await operation(); } catch (cause) { if (mounted.current) setError(errorText(cause)); if (propagate) throw cause; return undefined; }
    finally { if (mounted.current) setBusy(current => current.filter(item => item !== key)); }
  }, []);
  const load = useCallback(async (next: Project, preserveSelection = false) => {
    const nextScene = await rpc<Scene>('view.get_scene', { project_id: next.id, max_shapes: next.digital_unit?.datapath_bits === 16 ? 300000 : next.digital_unit ? 100000 : 2000 });
    if (!mounted.current) return;
    if(projectRef.current?.id!==next.id){setTab(nextScene.shapes.length?'layout3d':'schematic');setSelectedRunId(null);setSimulationId(null);setPostLayout(false);setCompareEnabled(false);}
    const sameSelection=preserveSelection&&projectRef.current?.id===next.id&&projectRef.current?.revision===next.revision;
    setProject(next); setScene(nextScene); setRuns(next.runs || []); if(!sameSelection){setSelectedShape(null);setViewerFocus(undefined);setSelectedDevice(null);setSchematicCell(null);} setAnalysis(next.analysis_setup?.analysis || next.testbench?.analysis || 'tran'); setNetlister('native');
    if(next.digital_unit)setDisplay(current=>({...current,renderLimit:1000000,scopeCentre:undefined,highlightNet:undefined}));
    const lastSaved=writePreference(editionStorageKey('mos.last_project'),next.id);
    const previous=readRecentProjects(readPreference(editionStorageKey('mos.recent')));
    const recentSaved=writePreference(editionStorageKey('mos.recent'),JSON.stringify([{id:next.id,name:next.name},...previous.filter(item=>item.id!==next.id)].slice(0,8)));
    if(!lastSaved||!recentSaved)setPreferenceWarning(true);
  }, []);
  const learningLoadQueue=useRef<Promise<void>>(Promise.resolve());
  const loadLearningProject=useCallback((next:Project)=>{
    const task=learningLoadQueue.current.catch(()=>{}).then(()=>load(next,true));
    learningLoadQueue.current=task;return task;
  },[load]);
  const refresh = useCallback(async () => {
    const current = projectRef.current; if (!current) return;
    const [next, nextScene] = await Promise.all([rpc<Project>('project.snapshot', { project_id: current.id }), rpc<Scene>('view.get_scene', { project_id: current.id, max_shapes: current.digital_unit?.datapath_bits === 16 ? 300000 : current.digital_unit ? 100000 : 2000 })]);
    if (mounted.current && projectRef.current?.id === current.id) { setProject(next); setScene(nextScene); setRuns(next.runs || []); }
  }, []);
  useEffect(() => {
    mounted.current = true; let canceled = false;
    void action('boot', async () => {
      const collaborationSession = await cloud.status();
      if (canceled) return;
      if (collaborationSession.room) {
        const sharedProject = await rpc<Project>('project.snapshot'); cloudProjectRef.current = sharedProject.id;
        await load(sharedProject); setDoctor(await rpc<Doctor>('toolchain.doctor')); return;
      }
      if (remoteClient) { setModal('collaboration'); return; }
      const nextDoctor = await rpc<Doctor>('toolchain.doctor'); if (canceled) return; setDoctor(nextDoctor);
      // The selected lesson owns its project. Do not race it with the editor's last-project restore.
      if(educationMode&&guidedStep)return;
      const last = readPreference(editionStorageKey('mos.last_project'));
      if (last) { try { const previous = await rpc<Project>('project.open', { project_id: last }); if (!canceled) await load(previous); return; } catch { removePreference(editionStorageKey('mos.last_project')); } }
      if(educationMode)return;
      const initial = await rpc<Project>('project.create', educationMode ? {name:'[Edu] 첫 실습 · 빈 회로',example:'schematic'} : nextDoctor.pdk.available ? { name: 'CMOS inverter', example: 'inverter' } : {name:'새 회로 · 직접 설계',example:'schematic'}); if (!canceled) {await load(initial);if(!nextDoctor.pdk.available)setTab('schematic');}
    });
    return () => { canceled = true; mounted.current = false; };
  }, [action, load, remoteClient,bootAttempt]);
  useEffect(() => { document.title = productEdition.name; }, []);
  useEffect(() => { if (display&&!writePreference(editionStorageKey('mos.display'),JSON.stringify(display)))setPreferenceWarning(true); }, [display]);
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(null), 4500); return () => clearTimeout(timer); }, [notice]);
  const runningIds = runs.filter(activeRun).map(run => run.id).join('|');
  useEffect(() => {
    if (!runningIds) return; let canceled = false, pending = false;
    const poll = async () => {
      if (pending) return; pending = true;
      try { const statuses = await Promise.all(runningIds.split('|').map(run_id => rpc<Run>('job.status', { run_id })));
        if (!canceled) setRuns(current => current.map(run => statuses.find(next => next.id === run.id) || run));
      } catch (cause) { if (!canceled) setError(errorText(cause)); } finally { pending = false; }
    };
    const interval = window.setInterval(() => void poll(), 1200); void poll(); return () => { canceled = true; clearInterval(interval); };
  }, [runningIds]);
  const selectedRun = runs.find(run => run.id === selectedRunId) || runs.at(-1);
  useEffect(() => {
    if (panel !== 'logs' || !selectedRun) return; let canceled = false; setLog('로그 읽는 중…');
    if (selectedRun.id.startsWith('local-import-')) { setLog('브라우저에서 읽은 외부 파일 수치입니다. Native/vendor 도구 실행 로그가 없습니다.'); return; }
    const read = async () => { try { const result = await rpc<{ text: string }>('job.logs', { run_id: selectedRun.id }); if (!canceled) setLog(result.text || '아직 로그가 없습니다.'); } catch (cause) { if (!canceled) setLog(errorText(cause)); } };
    void read(); const timer = activeRun(selectedRun) ? window.setInterval(() => void read(), 1500) : null;
    return () => { canceled = true; if (timer) clearInterval(timer); };
  }, [panel, selectedRun?.id, selectedRun?.execution_status]);
  const schematicCommand = useCallback(async (command: SchematicCommand) => { const current = projectRef.current; if (!current) return; if (readOnly) throw new Error('공유 프로젝트 Viewer 권한은 편집할 수 없습니다.'); await action('edit', async () => { await rpc('schematic.apply_command', { project_id: current.id, expected_revision:current.revision, command, ...(schematicCell ? { cell_name: schematicCell } : {}) }); await refresh(); if(command.type==='configure_logic_transient')setAnalysis('tran'); else if(command.type==='update_testbench'&&command.settings.analysis)setAnalysis(command.settings.analysis); }, true); }, [action, refresh, schematicCell, readOnly]);
  const layoutCommand = useCallback(async (command: LayoutCommand) => { const current = projectRef.current; if (!current) return; if (readOnly) throw new Error('공유 프로젝트 Viewer 권한은 편집할 수 없습니다.'); const view=editViewRef.current;const target='id' in command?view.scene?.shapes.find(s=>s.id===command.id):undefined;const layers=[target?.layer_id,...('layer_id' in command?[command.layer_id]:[])].filter((v):v is string=>!!v);if(layers.some(id=>view.display?.layers?.[id]?.locked)){setNotice('잠긴 레이어입니다. 잠금을 해제한 뒤 편집하세요.');throw new Error('잠긴 레이어입니다.');} await action('edit', async () => { await rpc('layout.apply_command', { project_id: current.id, expected_revision:current.revision, command }); await refresh(); }, true); }, [action, refresh, readOnly]);
  const save = useCallback(async () => { const current = projectRef.current; if (!current) return; await action('save', async () => { await rpc('project.save', { project_id: current.id }); setNotice(`저장됨 / Saved · ${current.name} · revision ${current.revision}`); }); }, [action]);
  const undo = useCallback((redo = false) => { void (tab === 'schematic' ? schematicCommand({ type: redo ? 'redo' : 'undo' }) : layoutCommand({ type: redo ? 'redo' : 'undo' })).catch(() => {}); }, [tab, schematicCommand, layoutCommand]);
  useEffect(()=>window.mos?.onMenuCommand?.(command=>{
    if(!active)return;
    if(command==='updates'||document.querySelector('[data-update-dialog]'))return;
    if(document.querySelector('dialog[open]')){if((command==='undo'||command==='redo')&&editingText(document.activeElement))document.execCommand(command);return;}
    if(command==='shortcuts'){if(!modal)setShortcutHelpOpen(true);return;}
    if(command==='new'||command==='open'){if(!modal&&!shortcutHelpOpen&&!editingText(document.activeElement)&&!collaboration?.room&&!remoteClient)setModal(command);return;}
    if(command==='save'){if(!modal&&!shortcutHelpOpen)void save();return;}
    if(editingText(document.activeElement)){document.execCommand(command);return;}
    if(modal||shortcutHelpOpen||readOnly||busy.includes('edit'))return;
    if(command!=='undo'&&command!=='redo')return;
    if(!dispatchMenuHistory(command))undo(command==='redo');
  }),[active,save,undo,modal,shortcutHelpOpen,readOnly,busy,collaboration?.room,remoteClient]);
  useEffect(()=>{const guard=(event:KeyboardEvent)=>{
    if(!active||document.querySelector('dialog[open]')||(event.target instanceof Element&&event.target.closest('[data-edu-mode-controls]')))return;
    if(!(modal||shortcutHelpOpen)||!(event.target instanceof Element)||event.target.closest('[role="dialog"]'))return;
    event.preventDefault();event.stopImmediatePropagation();
    if(event.key==='Escape'){closeWorkspaceModal();setShortcutHelpOpen(false);}
  };window.addEventListener('keydown',guard,true);return()=>window.removeEventListener('keydown',guard,true);},[active,modal,shortcutHelpOpen,closeWorkspaceModal]);
  useEffect(() => { const handler = (event: KeyboardEvent) => {
    if(!active||document.querySelector('dialog[open]')||(event.target instanceof Element&&event.target.closest('[data-edu-mode-controls]')))return;
    if(event.defaultPrevented||event.isComposing)return;
    if(modal||shortcutHelpOpen){if(event.key==='Escape'){event.preventDefault();closeWorkspaceModal();setShortcutHelpOpen(false);}return;}
    const shortcut=resolveShortcut('global',event,{apple:appleKeyboard(),textEditing:editingText(event.target),readOnly,pending:busy.includes('edit')});
    if(shortcut){event.preventDefault();
      if(shortcut.id==='help')setShortcutHelpOpen(true);
      else if(shortcut.id==='new'||shortcut.id==='open'){if(!collaboration?.room&&!remoteClient)setModal(shortcut.id);}
      else if(shortcut.id==='save')void save();
      else if(shortcut.id==='undo'||shortcut.id==='redo')undo(shortcut.id==='redo');
      else if(shortcut.id==='logs')setResultsOpen(value=>!value);
      else if(shortcut.id.startsWith('tab_')){setTab(shortcut.id.slice(4) as WorkspaceTab);requestAnimationFrame(()=>document.querySelector<HTMLElement>('.primary-viewport canvas,.schematic-svg')?.focus());}
      return;
    }
    if(editingText(event.target)||event.repeat)return;
    if (event.key === 'Escape') { setModal(null); setSelectedShape(null); setViewerFocus(undefined); setSelectedDevice(null); }
    if(!readOnly&&!busy.includes('edit')&&deleteDesignKey(event)){event.preventDefault();if(tab==='schematic'&&selectedDevice)void schematicCommand({type:'delete_device',id:selectedDevice}).catch(()=>{});else if(tab.startsWith('layout')&&selectedShape)void layoutCommand({type:'delete_shape',id:selectedShape}).catch(()=>{});}
  }; window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler); }, [active,save,undo,selectedDevice,selectedShape,tab,schematicCommand,layoutCommand,modal,shortcutHelpOpen,readOnly,busy,collaboration?.room,remoteClient,closeWorkspaceModal]);
  useEffect(() => {
    if (collaboration?.room && cloudProjectRef.current === project?.id && (collaboration.room.revision !== project.revision || collaboration.sync.sequence) && collaboration.sync.state === 'synced') void refresh().catch(cause => setError(errorText(cause)));
  }, [collaboration?.room?.revision, collaboration?.sync.sequence, collaboration?.room?.id, collaboration?.sync.state, project?.id, project?.revision, refresh]);
  useEffect(() => () => { if (cursorTimer.current) clearTimeout(cursorTimer.current); }, []);
  const cloudProject = async (next: Project) => { await action('cloud-project', async () => {
    if (!cloudProjectRef.current && project) { localProjectBeforeSharing.current = project.id; if(!writePreference(editionStorageKey('mos.last_local_project'),project.id))setPreferenceWarning(true); }
    const sameProject = cloudProjectRef.current === next.id && projectRef.current?.id === next.id;
    cloudProjectRef.current = next.id;
    if (sameProject) { const nextScene = await rpc<Scene>('view.get_scene', { project_id: next.id, max_shapes: 2000 }); setProject(next); setScene(nextScene); setRuns(next.runs || []); }
    else await load(next);
    setDoctor(await rpc<Doctor>('toolchain.doctor'));
    }, true);
  };
  const restoreLocalProject = async () => {
    cloudProjectRef.current = null; const id = localProjectBeforeSharing.current || readPreference(editionStorageKey('mos.last_local_project'));
    if (remoteClient) { setProject(null); setScene(null); setRuns([]); setDoctor(null); setSelectedDevice(null); setSelectedShape(null); setModal('collaboration'); return; }
    const nextDoctor = await rpc<Doctor>('toolchain.doctor'); setDoctor(nextDoctor);
    if (id) await load(await rpc<Project>('project.open', { project_id: id }));
    else await load(await rpc<Project>('project.create', { name: 'Local workspace', example: nextDoctor.pdk.available ? 'inverter' : 'fixture' }));
  };
  const broadcastSelection = (selection: string | null) => { if (collaboration?.room && collaboration.capabilities.presence) void Promise.resolve(cloud.updatePresence({ selection })).catch(() => {}); };
  const broadcastCursor = (cursor: { x: string; y: string; layer_id?: string } | null) => {
    if (!collaboration?.room || !collaboration.capabilities.presence) return; pendingCursor.current = cursor;
    if (!cursorTimer.current) cursorTimer.current = setTimeout(() => { cursorTimer.current = null; void Promise.resolve(cloud.updatePresence({ cursor: pendingCursor.current })).catch(() => {}); }, 120);
  };
  const tool = (name: string) => doctor?.tools.find(item => item.name.toLowerCase().includes(name));
  const cap = (name: string) => Boolean(doctor?.pdk.capabilities[name]);
  const reason = (kind: string): string | undefined => {
    if (!project) return '프로젝트를 먼저 생성하거나 여세요.';
    if (readOnly) return '공유 프로젝트 Viewer 권한은 분석을 실행할 수 없습니다.';
    if (collaboration?.room && !collaboration.capabilities.remoteRuns) return '현재 협업 서버는 원격 EDA job을 지원하지 않습니다.';
    if (project.active_backend === 'commercial' && project.backend_setup) return project.backend_setup.operation !== kind ? '상용 Backend에서 현재 작업 입력을 저장하세요.' : undefined;
    if(kind==='simulation'&&project.example==='schematic'&&!project.schematic.devices.length&&!project.analysis_setup)return '빈 회로입니다. 소자를 배치하고 핀·전원·접지를 연결하세요.';
    if (project.analysis_setup) {
      if (kind === 'simulation') return !tool('ngspice')?.available ? 'ngspice 엔진 연결이 필요합니다.' : undefined;
      if (kind === 'lvs' && !project.analysis_setup.reference_spice?.trim()) return 'PDK·해석 설정에 실제 reference SPICE를 저장하세요.';
      if (kind === 'lvs' && !tool('netgen')?.available) return 'Netgen 비교 도구를 설치하거나 WSL 엔진을 연결하세요.';
      return !tool('magic')?.available ? 'Magic 추출 엔진 연결이 필요합니다.' : undefined;
    }
    if (project.design_template) { if (kind !== 'simulation' && !scene?.shapes.length) return '회로 템플릿의 실제 레이아웃을 생성한 뒤 물리 검증을 실행하세요.'; return !tool(kind === 'simulation' ? 'ngspice' : kind === 'lvs' ? 'netgen' : 'magic')?.available ? '실제 해석·검증 엔진이 필요합니다.' : undefined; }
    if (project.example === 'layout' && kind !== 'drc' && !project.analysis_setup) return '파일·PDK → PDK·해석 설정에서 실제 회로와 해석 조건을 연결하세요.';
    if (project.source === 'fixture' && project.example !== 'schematic') return '교육용 geometry fixture에는 검증된 회로 / PDK profile이 없습니다. 공개 PDK 예제를 열어 주세요.';
    if (kind === 'simulation') return !tool('ngspice')?.available ? tool('ngspice')?.reason || 'ngspice를 찾을 수 없습니다.' : project.source === 'pdk' && !cap('simulation') && !(project.example === 'schematic' && project.schematic.devices.every(d => !d.model) && !Object.keys(project.schematic.cells || {}).length) ? '이 PDK의 SPICE model이 지원되지 않습니다.' : undefined;
    if (kind === 'drc') return !tool('magic')?.available ? 'Magic 검증 도구를 설치하거나 WSL 엔진을 연결하세요.' : !tool('klayout')?.available ? 'KLayout worker를 찾을 수 없습니다.' : project.source === 'pdk' && !cap('drc') ? '등록된 PDK DRC deck이 없습니다.' : undefined;
    if (kind === 'lvs') return !tool('magic')?.available || !tool('netgen')?.available ? 'Magic·Netgen 검증 도구를 설치하거나 WSL 엔진을 연결하세요.' : !cap('lvs') ? doctor?.pdk.reason || '검증된 LVS profile이 없습니다.' : undefined;
    return !tool('magic')?.available ? 'Magic 추출 도구를 설치하거나 WSL 엔진을 연결하세요.' : !cap('pex') ? doctor?.pdk.reason || '검증된 PEX profile이 없습니다.' : undefined;
  };
  const runJob = async (kind: string, overrides: {analysis?:'op'|'dc'|'ac'|'tran'} = {}) => {
    if (!project) return;
    setResultsOpen(true);
    if (project.active_backend === 'commercial' && project.backend_setup) { await action(kind, async () => { const run = await rpc<Run>('backend.run', { project_id: project.id, operation: kind, expected_revision: project.revision, command_id: crypto.randomUUID() }); await acceptSetupRun(run); }); return; }
    if (project.analysis_setup) { await action(kind, async () => { const run = await rpc<Run>(kind === 'simulation' ? 'analysis.run' : 'analysis.verify', { project_id: project.id, expected_revision: project.revision, command_id: crypto.randomUUID(), ...(kind === 'simulation' ? {} : { kind }) }); setRuns(current => [...current.filter(item => item.id !== run.id), run]); setSelectedRunId(run.id); if (kind === 'simulation') { setSimulationId(run.id); setTab('layout3d'); } setPanel('jobs'); }); return; }
    const methods: Record<string, string> = { simulation: 'simulation.run', drc: 'verification.run_drc', lvs: 'verification.run_lvs', pex: 'extraction.run_pex' };
    await action(kind, async () => { const run = await rpc<Run>(methods[kind], { project_id: project.id, ...(kind === 'simulation' ? { ...(project.testbench || {}), analysis, netlister, post_layout: postLayout, ...(project.example === 'mosfet' && analysis === 'dc' ? { dc_sweep: dcSweep, vgs_V: vgsBias } : {}), ...overrides } : {}) }); setRuns(current => [...current.filter(item => item.id !== run.id), run]); setSelectedRunId(run.id); if (kind === 'simulation') { setSimulationId(run.id); } if (kind === 'simulation') setTab('simulation'); setPanel('jobs'); });
  };
  const latest = (kind: string) => runs.filter(run => run.kind.toLowerCase().includes(kind)).at(-1);
  const simulationRuns = runs.filter(run => run.kind==='simulation' || run.waveforms?.length);
  const simulation = simulationRuns.find(run => run.id === simulationId) || simulationRuns.at(-1);
  const selectResult=(id:string)=>{setSelectedRunId(id);const run=runs.find(item=>item.id===id);if(run?.kind==='simulation'||run?.waveforms?.length)setSimulationId(id);};
  const currentViewerFlow = useMemo(() => simulation?.current_flow ? { ...(currentPathOverrides[simulation.id] || simulation.current_flow), freshness: currentFlowFreshness(simulation,project?.revision) } : undefined, [simulation?.current_flow, simulation?.id, simulation?.freshness, simulation?.execution_status, simulation?.analysis_result, currentPathOverrides[simulation?.id || ''],project?.revision]);
  const acceptSetupRun = async (run: Run) => { if (projectRef.current?.id !== run.project_id) return; setRuns(current => [...current.filter(item => item.id !== run.id), run]); setSelectedRunId(run.id); if (run.kind === 'simulation') setSimulationId(run.id); setTab('layout3d'); setPanel('jobs'); };
  const compareRun = simulation ? [...simulationRuns].reverse().find(run => comparableRuns(run, simulation)) : undefined;
  const currentPEX = latest('pex');
  useEffect(() => {
    setExtractedMapping(undefined); setMappingError(null); let canceled = false;
    if (project && currentPEX?.workflow !== 'commercial-backend' && currentPEX?.workflow !== 'imported-results' && currentPEX?.execution_status === 'completed' && currentPEX.analysis_result === 'pass') void rpc<ExtractedMapping>('extraction.get_net_mapping', { project_id: project.id, run_id: currentPEX.id }).then(mapping => { if (!canceled) setExtractedMapping(mapping); }).catch(cause => { if (!canceled) setMappingError(errorText(cause)); });
    return () => { canceled = true; };
  }, [project?.id, currentPEX?.id, currentPEX?.execution_status, currentPEX?.analysis_result]);
  const postReady = currentPEX?.workflow !== 'imported-results' && currentPEX?.execution_status === 'completed' && currentPEX.analysis_result === 'pass' && currentPEX.revision === project?.revision && currentPEX.freshness !== 'stale';
  useEffect(() => { if (!postReady) setPostLayout(false); }, [postReady]);
  const shape = scene?.shapes.find(item => item.id === selectedShape);
  const schematicDocument = schematicCell ? project?.schematic.cells?.[schematicCell] || project?.schematic : project?.schematic;
  const device = schematicDocument?.devices.find(item => item.id === selectedDevice || item.id === shape?.device_id);
  const markers = latest('drc')?.markers || [];
  const mosLibraryAvailable = project?.pdk_id === 'sky130A' || (doctor?.pdk.id === 'sky130A' && doctor.pdk.available);
  const selectShape = (id: string | null) => { setSelectedShape(id); broadcastSelection(id); const item = scene?.shapes.find(candidate => candidate.id === id); setSelectedDevice(item?.device_id || null); };
  const selectDevice = (id: string | null) => { setSelectedDevice(id); broadcastSelection(id); const item = scene?.shapes.find(candidate => candidate.device_id === id); setSelectedShape(item?.id || null); };
  const markerSelect = (marker: Marker) => {
    const [x1, y1, x2, y2] = marker.bbox.map(BigInt);
    const matching = scene?.shapes.find(item => {
      if (marker.layer_id && marker.layer_id !== item.layer_id || !item.polygon.length) return false;
      const xs = item.polygon.map(([x]) => BigInt(x)), ys = item.polygon.map(([, y]) => BigInt(y));
      const minimum = (values: bigint[]) => values.reduce((a, b) => a < b ? a : b);
      const maximum = (values: bigint[]) => values.reduce((a, b) => a > b ? a : b);
      return maximum(xs) >= x1 && minimum(xs) <= x2 && maximum(ys) >= y1 && minimum(ys) <= y2;
    });
    selectShape(matching?.id || null); setTab('layout2d');
  };
  const addDevice = async (kind: Device['kind']) => {
    if (!project || readOnly) return; if (kind === 'block') { setTab('schematic'); setBlockPlacementRequest(value=>value+1); return; } const currentDevices = schematicDocument?.devices || project.schematic.devices;
    const next=makePlacedDevice(kind,currentDevices,[100+currentDevices.length*30,360],`device-${crypto.randomUUID()}`);
    await schematicCommand({ type: 'add_device', device: next }); setSelectedDevice(next.id); setTab('schematic');
  };
  const openLearningGuide = (id:string) => { const url='https://resistor-downloads.vercel.app/tutorial/learn/'+id+'/'; if(window.mos)void rpc('desktop.learning.guide',{lesson_id:id}).catch(e=>setError(errorText(e)));else window.open(url,'_blank','noopener'); };
  const createLearningProject = async (course:EducationCourse):Promise<Project> => { let next:Project|undefined; await action('create',async()=>{next=await rpc<Project>('project.create',{name:'[Edu] '+course.title,example:course.example});await load(next);setTab(course.example==='layout'?'layout2d':'schematic');setNotice('기존 설계를 보존하고 새 실습 프로젝트를 생성했습니다.');},true);if(!next)throw Error('실습 프로젝트 생성이 확인되지 않았습니다.');return next; };
  const createProject = async () => { await action('create', async () => { await load(await rpc<Project>('project.create', { name: projectName, example })); setModal(null); setTab(example==='layout'?'layout2d':example==='schematic'?'schematic':'layout3d'); }); };
  const downloadFile = (file: { blob: Blob; name: string }) => { const url = URL.createObjectURL(file.blob), anchor = document.createElement('a'); anchor.href = url; anchor.download = file.name; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1500); setNotice(`파일 다운로드 시작 · ${file.name}`); };
  const exportLayout = async (format: 'gds' | 'oas') => { if (!project) return; await action('export', async () => { setArtifact(await rpc('layout.export', { project_id: project.id, format })); if (collaboration?.room) downloadFile(await cloud.downloadExport({ format })); setModal('artifact'); }); };
  const downloadArtifact = async (run: Run, key: string) => { await action('download', async () => {
    const file = await cloud.downloadArtifact({ run_id: run.id, key });
    downloadFile(file);
  }); };
  const requestSceneScope = async (bounds: [string,string,string,string] | undefined, maxShapes: number) => { if (!project) return; await action('scene-scope', async () => { setScene(await rpc<Scene>('view.get_scene', { project_id: project.id, max_shapes: maxShapes, ...(bounds ? { bounds } : {}) })); }, true); };
  const isBusy = (key: string) => busy.includes(key);
  const lastUpdated = selectedRun?.ended_at || selectedRun?.started_at;
  const inverterPanel=<InverterLesson onReconnect={()=>setBootAttempt(n=>n+1)} active={active} requestedLessonId={requestedLessonId} onLessonId={onLessonId} onDiagnostics={()=>setModal('doctor')} currentStep={guidedStep} onStep={onGuidedStep} disabledReason={readOnly||collaboration?.room||remoteClient?'\uc5f0\uacb0 \uc2e4\uc2b5\uc740 Edu \ub85c\uceec \uc791\uc5c5 \uacf5\uac04\uc5d0\uc11c \uc9c4\ud589\ud569\ub2c8\ub2e4. \uacf5\uc720 \uc124\uacc4\uc640 \uae30\ub85d\uc744 \ubcf4\uc874\ud558\uace0 \ub85c\uceec \uc791\uc5c5\uc73c\ub85c \ub3cc\uc544\uc624\uc138\uc694.':undefined} project={project} selectedDeviceId={selectedDevice} selectedShapeId={selectedShape} onProject={loadLearningProject} onInspect={(deviceId,shapeId)=>{setSelectedDevice(deviceId);setSelectedShape(shapeId||null);if(shapeId)setViewerFocus({shapeId,sequence:Date.now()});}} onCourses={()=>setModal('education')} onView={(view,runId)=>{if(runId){setSimulationId(runId);setSelectedRunId(runId);setCompareEnabled(false);}setTab(view==='section'?'layout3d':view);if(view==='section'||view==='layout3d'||view==='layout2d')setDisplay(d=>({...d,clip:{axis:view==='section'?'x':'none',fraction:view==='section'?.5:1}}));if(view==='simulation'&&!(educationMode&&guidedStep))setResultsOpen(true);setModal(null);}}/>;
  if(educationMode&&guidedStep&&modal==='inverter-lesson')return <main className="edu-design-flow" data-testid="edu-design-flow">{inverterPanel}</main>;
  return <div className="app-shell" data-explorer-open={explorerOpen} data-inspector-open={inspectorOpen} data-results-open={resultsOpen} data-selected-device={selectedDevice || ''} data-project-id={project?.id} data-cloud-project-ready={!!collaboration?.room && !sharedLoading && !isBusy('cloud-project')} data-testid={doctor && project && !isBusy('boot') && !sharedLoading && !isBusy('cloud-project') ? "app-ready" : "app-loading"}>
    <header className={`app-header${educationMode?' edu-design-header':''}`}>
      {educationMode?<>
        <div className="project-breadcrumb" title={`${project?.name || '실습 프로젝트'} · ${project?.cell || '—'} · r${project?.revision ?? '—'}`}><Icon name="folder"/><strong>{project?.name || '실습 프로젝트'}</strong><span>›</span><span>{project?.cell || '프로젝트 준비'}</span></div>
        <div className="header-right">
          {onGuidedStep&&<button className="button primary small" data-testid="open-connected-lesson" onClick={()=>setModal('inverter-lesson')}>← 실습 {guidedStep||1}/7</button>}
          <button className={`toolchain-chip ${doctor?'connected':''}`} data-testid="open-runtime-diagnostics" onClick={()=>setModal('doctor')}><span className={`live-dot ${!doctor?'offline':''}`}/>{doctor?`설계 엔진 · 도구 ${doctor.tools.filter(tool=>tool.available).length}/${doctor.tools.length}`:error?'설계 엔진 연결 실패':'설계 엔진 확인 중'}<Icon name="down" size={12}/></button>
          {(collaboration?.room||collaborationError)&&<button className={`collaboration-chip ${collaboration?.room?'shared':''}`} title={collaborationError||collaboration?.room?.name} onClick={()=>setModal('collaboration')}><span>{collaborationError?'공유 연결 오류':`공동 설계 · ${collaboration?.presence.length||0}명`}</span><span className={`sync-orb ${collaboration?.sync.state||'local'}`}/></button>}
          <button className="button small" aria-haspopup="dialog" aria-expanded={designToolsOpen} ref={designToolsTrigger} onClick={()=>setDesignToolsOpen(true)}>작업 도구</button>
        </div>
      </>:<><Brand/><div className="header-divider"/><div className="project-breadcrumb" title={`${project?.name || "Workspace"} · ${project?.cell || "—"} · r${project?.revision ?? "—"}`}><Icon name="folder"/><strong>{project?.name || 'Workspace'}</strong><span>›</span><span>{project?.cell || '프로젝트 준비'}</span></div><div className="header-right">{educationMode&&onGuidedStep&&<button className="button primary small" onClick={()=>setModal('inverter-lesson')}>← 설계 학습 {guidedStep||1}/7로 돌아가기</button>}{location.protocol !== "file:" && <a className="button small" href="/voltage-divider" target="_blank" rel="noopener">전자공학 계산기</a>}<button className="button small" data-testid="open-standalone-viewer" onClick={onViewer}>GDS 뷰어</button><button className={`collaboration-chip ${collaboration?.room ? 'shared' : ''}`} data-testid="open-collaboration" onClick={() => setModal('collaboration')}><span className="collaboration-chip-icon">⇄</span><span>{collaboration?.room ? collaboration.room.name : '공동 설계'}</span>{collaboration?.room && <span className="collaboration-peer-count">{collaboration.presence.length}</span>}<span className={`sync-orb ${collaboration?.sync.state || 'local'}`}/></button><button className={`toolchain-chip ${doctor ? 'connected' : ''}`} data-testid="open-runtime-diagnostics" onClick={() => setModal('doctor')}><span className={`live-dot ${!doctor ? "offline" : ""}`}/>{doctor ? `Worker · 도구 ${doctor.tools.filter(tool => tool.available).length}/${doctor.tools.length}` : error ? "Worker 연결 실패" : "Worker 확인 중"}<Icon name="down" size={12}/></button><AppearanceControl/></div></>}
    </header>
    {educationMode&&<EduDepthDialog open={designToolsOpen} title="작업 도구" subtitle="현재 회로는 그대로 두고 필요한 도구만 엽니다" onClose={closeDesignTools} onBack={closeDesignTools}>
      <div className="edu-tool-list edu-design-tools">
        <button type="button" className="edu-depth-choice" data-testid="open-education-lab" onClick={()=>{designToolOrigin.current=true;setDesignToolsOpen(false);setModal('education');}}><b>실습 예제</b><small>다른 회로 예제와 단계별 안내를 살펴봅니다.</small></button>
        <button type="button" className="edu-depth-choice" data-testid="open-standalone-viewer" onClick={()=>{setDesignToolsOpen(false);onViewer();}}><b>GDS 뷰어</b><small>설계 파일의 도형과 레이어를 확인합니다.</small></button>
        <button type="button" className="edu-depth-choice" data-testid="open-collaboration" onClick={()=>{designToolOrigin.current=true;setDesignToolsOpen(false);setModal('collaboration');}}><b>{collaboration?.room?`공동 설계 · ${collaboration.room.name}`:'공동 설계'}</b><small>{collaboration?.room?'연결 상태와 참여자를 확인합니다.':'공유할 프로젝트와 연결 상태를 확인합니다.'}</small></button>
        {location.protocol!=='file:'&&<a className="edu-depth-choice" href="/voltage-divider" target="_blank" rel="noopener"><b>전자공학 계산기 ↗</b><small>새 창에서 수식과 단위를 확인합니다.</small></a>}
      </div>
    </EduDepthDialog>}

    <div className="main-toolbar" aria-label="프로젝트와 실제 엔진 실행">
      <div className="project-actions">
        <WorkbenchMenu label="프로젝트 도구" id="project-tools-menu"><button className="button small" data-testid="open-digital-workbench" disabled={!!collaboration?.room || remoteClient} onClick={()=>setModal('digital-workbench')}>가산기·CPU</button><button className="button small" data-testid="open-semiconductor-starters" disabled={!!collaboration?.room || remoteClient} title="미리 만들어보는 내 반도체 · 공개 공정과 시작 설계" onClick={() => setModal('semiconductor-starters')}><Icon name="circuit"/>내 반도체</button><button className="button small" data-testid="workspace-manager" disabled={!!collaboration?.room || remoteClient} title={collaboration?.room || remoteClient ? '공동 설계 패널에서 공유 프로젝트를 관리하세요.' : '저장된 로컬 프로젝트 관리'} onClick={() => setModal('workspace')}><Icon name="grid"/>워크스페이스</button></WorkbenchMenu>
        <button className="button small" disabled={!!collaboration?.room || remoteClient} title={collaboration?.room || remoteClient ? '공유 프로젝트 생성은 공동 설계 패널에서 가능합니다.' : shortcutLabel('N')} onClick={() => setModal('new')}><Icon name="plus"/>새 프로젝트</button><button className="button small" disabled={!!collaboration?.room || remoteClient} title={collaboration?.room || remoteClient ? '공동 설계 패널에서 공유 프로젝트를 여세요.' : shortcutLabel('O')} onClick={() => setModal('open')}><Icon name="folder"/>열기</button><button className="button small" data-testid="project-save" disabled={!project || isBusy('save')} onClick={() => void save()} title={shortcutLabel("S")}><Icon name="save"/>저장</button><button className="icon-button" disabled={!project || readOnly} title={`Undo · ${shortcutLabel("Z")}`} aria-label="Undo" onClick={() => undo()}><Icon name="undo"/></button><button className="icon-button" disabled={!project || readOnly} title={`Redo · ${shortcutLabel("Shift+Z")}`} aria-label="Redo" onClick={() => undo(true)}><Icon name="redo"/></button><button className="button small" data-testid="open-shortcuts" title="단축키 안내 · F1 / ?" onClick={()=>setShortcutHelpOpen(true)}>단축키</button>
      </div>
      <div className="workbench-panel-controls" aria-label="작업 영역 표시">
        <button className="icon-button" data-testid="toggle-explorer" aria-label="프로젝트 탐색 표시" aria-expanded={explorerOpen} aria-controls="project-explorer" onClick={() => setExplorerOpen(value => !value)} title="프로젝트 탐색 표시"><Icon name="folder"/></button>
        <button className="icon-button" data-testid="toggle-inspector" aria-label="속성 표시" aria-expanded={inspectorOpen} aria-controls="property-inspector" onClick={() => setInspectorOpen(value => !value)} title="속성 표시"><Icon name="tool"/></button>
        <button className="icon-button" data-testid="toggle-results" aria-label="결과와 로그 표시" aria-expanded={resultsOpen} aria-controls="results-panel" onClick={() => setResultsOpen(value => !value)} title="결과와 로그 표시"><Icon name="wave"/></button>
      </div>
      <div className="run-actions">
        <WorkbenchMenu label="설계 도구" id="design-tools-menu"><button className="button small" data-testid="open-process" onClick={() => setModal('process')}>공정 3D</button><button className="button small" data-testid="open-design-review" disabled={!scene} onClick={() => setModal('design-review')}>설계 검토</button><button className="button small" data-testid="open-design-assistant" disabled={!project || !!collaboration?.room || remoteClient} onClick={() => setModal('assistant')}>AI 설계 검토</button><button className="button small" data-testid="open-integrated-tools" disabled={!project} onClick={() => setModal('integrated-tools')}>통합 설계</button><button className="button small" data-testid="open-experiments" disabled={!project} onClick={() => setModal('experiments')}>Optimize</button></WorkbenchMenu>
        <WorkbenchMenu label="파일·PDK" id="setup-tools-menu"><button className="button small" data-testid="open-native-database" onClick={() => setModal('native-database')}>원본 DB 읽기</button><button className="button small" data-testid="open-interchange" onClick={() => setModal('interchange')}>EDA 파일 호환</button><button className="button small" data-testid="open-pdk-setup" disabled={!project} onClick={() => setModal('pdk-setup')}>PDK·해석 설정</button><button className="button small" data-testid="open-commercial-backend" disabled={!project} onClick={() => setModal('commercial-backend')}>상용 Backend</button><button className="button small" data-testid="export-viewer-bundle" disabled={!scene} onClick={()=>{if(scene)downloadFile({blob:new Blob([JSON.stringify({schema_version:1,kind:"register-view",name:project?.name,scene:pdkDisplay?applyPdk(scene,pdkDisplay):scene,...(pdkDisplay?{pdk:pdkDisplay}:{}),currentFlow:currentViewerFlow,display,saved_at:new Date().toISOString()},null,2)],{type:"application/json"}),name:(project?.cell||"layout")+".register-view.json"});}}>뷰어 파일 저장</button><label className="button small pdk-file-button">PDK 레이어<input aria-label="설계 PDK 레이어 파일" type="file" accept=".lyp,.json" onChange={event=>{const file=event.target.files?.[0];if(file)void action("pdk-display",async()=>{setPdkDisplay(parsePdkLayers(await file.text(),file.name));setNotice("PDK 표시 레이어를 적용했습니다.");});}}/></label></WorkbenchMenu>
        <button className="next-run-label run-context-button" aria-label="현재 설계 실행 준비 확인" onClick={()=>setModal('readiness')} data-testid="next-run-context" title={reason('simulation') || '현재 프로젝트의 실제 엔진 실행'}><small>다음 실행</small><strong>{project?.active_backend === 'commercial' && project.backend_setup ? project.backend_setup.operation.toUpperCase() : project?.analysis_setup ? project.analysis_setup.analysis?.toUpperCase() || '설정 해석' : analysis.toUpperCase()}{postLayout ? ' · RC' : ''}</strong></button>
        <button className="button primary small" data-testid="run-simulation" disabled={!!reason('simulation') || isBusy('simulation')} title={reason('simulation')} onClick={() => void runJob('simulation')}><Icon name="play"/>Simulate</button>{['drc', 'lvs', 'pex'].map(kind => <button className="button small" key={kind} data-testid={`run-${kind}`} disabled={!!reason(kind) || isBusy(kind)} title={reason(kind) || `실제 ${kind.toUpperCase()} 실행`} onClick={() => void runJob(kind)}>{kind.toUpperCase()}</button>)}
      </div>
    </div>
    {error && !doctor && !remoteClient && !isBusy('boot') && <RuntimeDiagnostics onRetry={()=>setBootAttempt(n=>n+1)} onViewer={onViewer} reconnecting={isBusy('boot')}/>}
    {preferenceWarning&&<div className="error-banner preference-warning" role="status" data-testid="preference-warning">이 브라우저에 화면 설정·최근 프로젝트 목록을 저장하지 못했습니다. 화면 조작은 계속할 수 있습니다. 프로젝트 파일과 학습 기록의 저장 상태는 각 저장 결과에서 확인하세요.</div>}
    {error && <div className="error-banner" role="alert"><Icon name="warning"/><strong>요청 실패</strong><span>{error}</span><button className="icon-button" aria-label="오류 닫기" onClick={() => setError(null)}><Icon name="close"/></button></div>}
    {project?.semiconductor_starter && <div className="starter-project-banner" data-testid="starter-project-summary"><strong>{project.semiconductor_starter.title}</strong><span>{project.semiconductor_starter.technology_id} · 시작 조건 {project.semiconductor_starter.mode_name}</span><span>현재 {project.testbench?.analysis?.toUpperCase()} · {project.testbench?.supply_V}V · {project.testbench?.temperature_C}°C</span><button className="button small" onClick={() => setModal('semiconductor-starters')}>다른 반도체 만들어보기</button></div>}
    {educationMode && project && scene && <div className="edu-selection-context" data-testid="edu-selection-context"><strong>Resistor Edu · {project.id.slice(0,8)} / r{project.revision}</strong>{linkedObservation(project,scene,selectedDevice,selectedShape).reason} · GDS {project.pdk_id} layer mapping · Z 1× · layer extrusion / process simulation not executed{display?.explode?` · explode ${display.explode}µm/layer`:''}</div>}
    <div className="workspace-body"><aside className="project-sidebar" id="project-explorer" aria-label="프로젝트 탐색"><div className="sidebar-heading"><span>PROJECT EXPLORER</span><button className="icon-button" aria-label="새 프로젝트" disabled={!!collaboration?.room || remoteClient} onClick={() => setModal('new')}><Icon name="plus" size={14}/></button></div><div className="project-tree"><div className="tree-project"><Icon name="folder"/><strong>{project?.name || '로컬 프로젝트'}</strong></div><div className="tree-cell"><Icon name="down" size={12}/><Icon name="grid" size={14}/><span>{project?.cell || '—'}</span><span className="tag tiny">CELL</span></div>{(['schematic', 'layout2d', 'layout3d', 'simulation'] as WorkspaceTab[]).map(item => <button key={item} className={`tree-view ${tab === item ? 'active' : ''}`} onClick={() => setTab(item)}><Icon name={item === 'schematic' ? 'circuit' : item === 'layout3d' ? 'cube' : item === 'simulation' ? 'wave' : 'layers'} size={15}/>{item === 'schematic' ? 'Schematic' : item === 'simulation' ? 'Testbench' : item === 'layout3d' ? 'Layer stack 3D' : 'Layout'}</button>)}</div><div className="sidebar-section"><div className="sidebar-heading"><span>DEVICE LIBRARY</span><span className="library-count">{schematicDocument?.devices.length || 0}</span></div><p className="sidebar-subtitle">{project?.pdk_id || 'PDK 미선택'}</p><div className="device-palette">{(Object.keys(kindLabels) as Device['kind'][]).map(kind => <button key={kind} disabled={!project || readOnly || isBusy('edit') || ((kind === 'nmos' || kind === 'pmos') && !mosLibraryAvailable)} onClick={() => void addDevice(kind).catch(() => {})} title={(kind === 'nmos' || kind === 'pmos') && !mosLibraryAvailable ? '검증된 MOS model이 있는 공개 PDK 프로젝트를 열어 주세요.' : `회로도에 ${kindLabels[kind]} 추가`}><span className={`palette-symbol ${kind}`}>{kind === 'nmos' || kind === 'pmos' ? 'M' : kind === 'ground' ? '⏚' : kind.slice(0, 1).toUpperCase()}</span><span>{kindLabels[kind]}</span><Icon name="plus" size={12}/></button>)}</div></div><div className="sidebar-section instance-section"><div className="sidebar-heading"><span>INSTANCES</span><span className="library-count">{scene?.shapes.length || 0} shapes</span></div>{schematicDocument?.devices.map(item => <button key={item.id} className={`instance-item ${selectedDevice === item.id ? 'selected' : ''}`} onClick={() => { selectDevice(item.id); if (!scene?.shapes.some(shape => shape.device_id === item.id)) setTab('schematic'); }}><span className={`instance-dot ${item.kind}`}/><strong>{item.name}</strong><span>{item.kind}</span></button>)}</div><div className="sidebar-footer"><span className="revision-pill">r{project?.revision ?? '—'}</span><div><strong>{!project ? '프로젝트 미선택' : project?.interchange_layout?.reader === 'native-database' ? '원본 DB import 기반' : project?.active_backend === 'commercial' && project.backend_setup ? '상용 Backend 프로젝트' : project?.analysis_setup ? '가져온 GDS · 해석 설정' : project?.design_template ? '회로 템플릿' : project?.source === 'fixture' ? '교육용 기하 fixture' : '공개 PDK 설계'}</strong><span>{!project ? '원본을 열면 출처와 revision을 표시합니다.' : project?.interchange_layout?.reader === 'native-database' ? 'Reader receipt 별도 · 모델/전기 연결 미검증' : project?.active_backend === 'commercial' && project.backend_setup ? '실제 도구 결과 / signoff 별도 확인' : project?.analysis_setup ? '실제 추출 / model 조건 적용' : project?.design_template ? (scene?.shapes.length ? '실제 물리 검증 결과 별도 확인' : '레이아웃 미생성 · 실제 회로 해석 가능') : project?.source === 'fixture' ? 'Physical signoff 사용 불가' : 'Foundry signoff 미포함'}</span></div></div></aside>
      <main className="center-workspace"><div className="workspace-tabs" role="tablist">{(Object.keys(workspaceLabels) as WorkspaceTab[]).map(item => <button role="tab" data-testid={`tab-${item}`} aria-selected={tab === item} key={item} className={tab === item ? 'active' : ''} onClick={() => setTab(item)}><Icon name={item === 'schematic' ? 'circuit' : item === 'layout3d' ? 'cube' : item === 'simulation' ? 'wave' : 'layers'} size={15}/>{workspaceLabels[item]}{tab === item && <span className="tab-dot"/>}</button>)}<button className={`split-button ${split ? 'active' : ''}`} onClick={() => setSplit(value => !value)} title="2D / 3D 분할 표시">Split</button></div><div className="view-context"><span className="pdk-label">{project?.pdk_id || 'PDK'}</span><span>{project?.cell || '—'}</span><span className="context-separator">/</span><span data-testid="current-revision" data-revision={project?.revision}>revision {project?.revision ?? '—'}</span>{tab.startsWith("layout") && simulationRuns.length>0 && <><label className="viewer-run-label">전류 결과<select aria-label="뷰어 전류 결과" value={simulation?.id||""} onChange={event=>setSimulationId(event.target.value)}>{simulationRuns.map(run=><option key={run.id} value={run.id}>{String(run.measurements?.analysis||"analysis")} · r{run.revision} · {run.id.slice(0,6)}{run.current_flow?"":" · 방향 미지원"}</option>)}</select></label><button className="text-button" disabled={!simulation?.current_flow} onClick={()=>{if(simulation?.current_flow)downloadFile({blob:new Blob([JSON.stringify(currentViewerFlow,null,2)],{type:"application/json"}),name:"current-flow-"+simulation.id.slice(0,8)+".json"});}}>전류 JSON 저장</button></>}<button className="text-button" data-testid="open-current-path" disabled={!currentViewerFlow} onClick={() => setModal('current-path')}>전류 경로 편집</button><span className="view-context-right" data-testid="scene-loaded-count" data-count={scene?.shapes.length}>{scene?.total_shape_count?.toLocaleString() || scene?.shapes.length.toLocaleString() || 0} shapes <span>·</span> DBU {project?.dbu_um ?? '—'} µm</span></div>
        <div className={`primary-viewport ${split && tab.startsWith('layout') ? 'split-view' : ''}`}>
          {sharedLoading || isBusy('cloud-project') ? <div className="empty-plot"><div className="spinner"/><h3>공유 설계 원본을 여는 중</h3><p>공유 worker의 실제 snapshot과 geometry를 가져옵니다.</p></div> : isBusy('boot') && !project ? <div className="empty-plot"><div className="spinner"/><h3>로컬 EDA worker와 연결 중</h3><p>도구와 PDK를 확인하고 프로젝트를 엽니다.</p></div> : !project ? <div className="empty-plot"><Icon name="folder" size={42}/><h3>{remoteClient ? '공유 설계에 연결하세요' : '프로젝트를 시작하세요'}</h3><p>{remoteClient ? '로그인한 뒤 공유 프로젝트를 만들거나 초대로 참여하세요.' : '공개 PDK 예제 또는 교육용 fixture를 선택할 수 있습니다.'}</p><button className="button primary" onClick={() => setModal(remoteClient ? 'collaboration' : 'new')}>{remoteClient ? '공동 설계 열기' : '새 프로젝트'}</button></div> : tab === 'schematic' ? <Schematic blockPlacementRequest={blockPlacementRequest} onBlockPlacementRequestHandled={()=>setBlockPlacementRequest(0)} onNewLogic={collaboration?.room||remoteClient?undefined:kind=>void action('create',async()=>{
            const next=await rpc<Project>('project.create',{example:'schematic',name:`로직 조합 · ${kind}`});
            await load(next);
            await rpc('schematic.apply_command',{project_id:next.id,expected_revision:next.revision,command:{type:'initialize_logic_demo',kind}});
            await refresh();setResultsOpen(false);setAnalysis('op');setTab('schematic');setNotice('새 CMOS 조합 실습입니다. 입력 전압을 바꾸고 실제 OP 해석을 실행하세요.');
          })} onRunLogic={(mode='op')=>{setAnalysis(mode);void runJob('simulation',{analysis:mode});}} logicRunReason={reason('simulation')} logicRunBusy={isBusy('simulation')} logicNewBusy={isBusy('create')} onNew={collaboration?.room||remoteClient?undefined:()=>void action('create',async()=>{await load(await rpc<Project>('project.create',{example:'schematic',name:'새 회로 · 직접 설계'}));setTab('schematic');})} onHierarchy={()=>setModal('hierarchy-transfer')} onCopyHierarchy={()=>{copyHierarchy(project,schematicCell);setNotice('현재 계층을 복사했습니다. 계층 가져오기에서 승인 전 배치를 확인하세요.');}} project={project} xschemAvailable={!!tool('xschem')?.available} onXschem={() => void action('xschem', async () => { setArtifact(await rpc('schematic.netlist_xschem', { project_id: project.id })); setModal('artifact'); })} cellName={schematicCell} readOnly={readOnly} onCellChange={name => { setSchematicCell(name); selectDevice(null); }} onTestbench={() => setModal(project.analysis_setup ? 'pdk-setup' : 'testbench')} selection={selectedDevice} onSelect={selectDevice} onCommand={schematicCommand} onValidate={() => void action('validate', async () => { setArtifact(await rpc('schematic.validate', { project_id: project.id, ...(schematicCell ? { cell_name: schematicCell } : {}) })); setModal('artifact'); })} onExport={() => void action('spice', async () => { setArtifact(await rpc('schematic.export_spice', { project_id: project.id })); setModal('artifact'); })}/> : tab === 'simulation' ? <div className="simulation-view"><div className="analysis-toolbar">{project.active_backend === 'commercial' && project.backend_setup ? <><span className="tag">CONFIGURED BACKEND</span><span>{project.backend_setup.profile_id} · {project.backend_setup.operation}</span><button className="button small" onClick={() => setModal('commercial-backend')}>저장된 상용 Backend 입력</button><button className="button primary small" disabled={!!reason('simulation') || isBusy('simulation')} onClick={() => void runJob('simulation')}>실제 Backend 실행</button></> : project.analysis_setup ? <><span className="tag">CONFIGURED GDS</span><span>{project.analysis_setup.analysis.toUpperCase()} · {project.analysis_setup.corner} · {project.analysis_setup.temperature_C} °C · {project.analysis_setup.pex ? 'PEX' : 'Extracted'}</span><button className="button small" onClick={() => setModal('pdk-setup')}>저장된 PDK·해석 조건</button><button className="button primary small" disabled={!!reason('simulation') || isBusy('simulation')} onClick={() => void runJob('simulation')}>실제 설정으로 실행</button></> : <><label>Analysis<select value={analysis} onChange={event => setAnalysis(event.target.value)}><option value="tran">Transient</option>{!(project.example==='sigma_delta8'||project.example?.startsWith('sdm8_'))&&<><option value="dc">DC sweep</option><option value="ac">AC small signal</option><option value="op">Operating point</option></>}</select></label>{project.example === 'mosfet' && analysis === 'dc' && <><label>DC sweep<select aria-label="MOS DC sweep" value={dcSweep} onChange={event => setDcSweep(event.target.value)}><option value="vgs">Id–Vgs</option><option value="vds">Id–Vds</option></select></label>{dcSweep === 'vds' && <label>Vgs (V)<input aria-label="MOS Vgs bias" type="number" min={0} max={1.8} step={.05} value={vgsBias} onChange={event => setVgsBias(Number(event.target.value))}/></label>}</>}<label>Netlister<select value={netlister} onChange={event => setNetlister(event.target.value)}><option value="native">Native IR</option><option value="xschem" disabled={!tool('xschem')?.available || Object.keys(project.schematic.cells || {}).length > 0}>Xschem · flat subset</option></select></label><span className="tag">{String(project.testbench?.corner || 'tt').toUpperCase()} CORNER</span><button className="button small" onClick={() => setModal('testbench')}>Testbench 설정</button><label className="checkbox-label" title={!postReady ? '현재 revision의 완료된 PEX가 필요합니다.' : '추출된 netlist로 실행'}><input type="checkbox" checked={postLayout} disabled={!postReady} onChange={event => setPostLayout(event.target.checked)}/>Post-layout</label><button className="button primary small" disabled={!!reason('simulation') || isBusy('simulation')} onClick={() => void runJob('simulation')}><Icon name="play"/>Run analysis</button></>}</div><div className="simulation-heading"><div><span className="eyebrow">SIMULATION SESSION</span><h2>{simulation ? `${project.cell} · ${String(simulation.measurements?.analysis || simulation.tool || 'analysis')}` : '회로의 응답을 확인하세요'}</h2><p>{simulation ? `${simulation.workflow === 'imported-results' ? '외부 파일 수치 · 엔진 실행 없음' : '실제 엔진 결과'} · revision ${simulation.revision} · ${simulation.tool || '실제 엔진'}` : '시뮬레이터 실행 후 실제 raw 데이터가 표시됩니다.'}</p></div><Status run={simulation} revision={project.revision}/></div>{currentViewerFlow?.geometry_linkage === 'unverified' && <p className="pdk-setup-note">전류와 GDS의 물리적 대응 미검증 · {currentViewerFlow.input_origin || '출처 연결 미지정'} · 사용자 표시 경로는 물리 연결 검증을 대체하지 않습니다.</p>}<div className="simulation-compare-controls"><select aria-label="Simulation result" value={simulation?.id || ''} onChange={event => selectResult(event.target.value)}>{simulationRuns.map(run => <option key={run.id} value={run.id}>{run.measurements?.post_layout === 'true' ? 'Post-layout' : 'Pre-layout'} · {String(run.measurements?.analysis || 'analysis')} · r{run.revision} · {run.id.slice(0, 8)}</option>)}</select><label title={!compareRun ? '같은 revision / analysis / corner의 pre / post 결과가 필요합니다.' : '실제 pre / post raw 파형 비교'}><input type="checkbox" checked={compareEnabled && !!compareRun} disabled={!compareRun} onChange={event => setCompareEnabled(event.target.checked)}/>Compare pre / post</label></div><WaveformWorkbench guided={educationMode&&!!guidedStep} onShowLog={id=>{setSelectedRunId(id);setPanel('logs');setResultsOpen(true);}} key={`${simulation?.id}/${compareEnabled ? compareRun?.id : ""}`} run={simulation} compare={compareEnabled ? compareRun : undefined} revision={project.revision} onSelectDevice={selectDevice}/><DigitalVerification run={simulation} revision={project?.revision}/><UnitResults run={simulation} revision={project.revision}/><ChipReferenceResults run={simulation} revision={project.revision}/>{compareEnabled && compareRun && <div className="comparison-deltas">{Object.entries(simulation?.measurements || {}).filter(([key, value]) => typeof value === 'number' && typeof compareRun.measurements?.[key] === 'number' && !['temperature_C','supply_V','samples'].includes(key)).map(([key, value]) => <div key={key}><span>{key}</span><code>{formatNumber(compareRun.measurements![key] as number)} → {formatNumber(value as number)}</code><strong>Δ {formatNumber((value as number) - (compareRun.measurements![key] as number))}</strong></div>)}</div>}{simulation && <div className="measurement-cards">{Object.entries(simulation.measurements || {}).filter(([, value]) => typeof value === 'number').slice(0, 4).map(([key, value]) => <div key={key}><span>{key}</span><strong>{formatNumber(value as number)}</strong></div>)}</div>}</div> : <><LayoutViewer scene={displayScene} sourceLabel={project.interchange_layout?.reader === 'native-database' ? 'Native DB import 기반 설계' : project.active_backend === 'commercial' ? 'Backend 프로젝트 · 원본 layout' : undefined} currentFlow={currentViewerFlow} mode={tab === 'layout2d' ? '2d' : '3d'} selection={selectedShape} onSelect={selectShape} onCommand={layoutCommand} markers={markers} display={display} onDisplayChange={setDisplay} presence={collaboration?.presence} onCursorMove={broadcastCursor} readOnly={readOnly} focus={viewerFocus} onRequestScope={requestSceneScope} extractedMapping={extractedMapping}/>{split && <LayoutViewer scene={displayScene} sourceLabel={project.interchange_layout?.reader === 'native-database' ? 'Native DB import 기반 설계' : project.active_backend === 'commercial' ? 'Backend 프로젝트 · 원본 layout' : undefined} currentFlow={currentViewerFlow} mode={tab === 'layout2d' ? '3d' : '2d'} selection={selectedShape} onSelect={selectShape} onCommand={layoutCommand} markers={markers} display={display} onDisplayChange={setDisplay} presence={collaboration?.presence} onCursorMove={broadcastCursor} readOnly={readOnly} focus={viewerFocus} onRequestScope={requestSceneScope} extractedMapping={extractedMapping}/>}</>}
        </div>
        <div className="results-panel" id="results-panel" aria-label="작업 결과와 로그"><div className="panel-tabs" role="tablist">{(Object.keys(panelLabels) as PanelTab[]).map(item => <button key={item} className={panel === item ? 'active' : ''} onClick={() => setPanel(item)}>{panelLabels[item]}{item === 'jobs' && <span className="count-badge">{runs.length}</span>}{item === 'drc' && markers.length > 0 && <span className="count-badge alert">{markers.length}</span>}</button>)}<span className="panel-runner" title={doctor ? doctor.runner : "엔진 미연결"}>{runs.filter(activeRun).length ? `${runs.filter(activeRun).length} running` : !doctor && !collaboration?.room ? '엔진 미연결' : collaboration?.room ? 'SHARED WORKER' : 'LOCAL WORKER'}<span className={`live-dot ${!doctor && !collaboration?.room ? 'offline' : ''}`}/></span></div>{selectedRun && <div className="run-evidence" data-testid="selected-run-evidence"><div className="run-evidence-heading"><strong>{selectedRun.kind.toUpperCase()}</strong><Status run={selectedRun} revision={project?.revision}/><code title={selectedRun.id}>r{selectedRun.revision} · {selectedRun.tool || '엔진 미확인'} · {selectedRun.id.slice(0, 8)}</code><button className="text-button" onClick={() => setPanel('logs')}>로그 보기</button>{(selectedRun.kind==='simulation'||!!selectedRun.waveforms?.length)&&<button className="text-button" data-testid="selected-run-waveform" onClick={()=>{selectResult(selectedRun.id);setTab('simulation');}}>이 결과의 파형</button>}<button className="text-button" disabled={!selectedRun.manifest_path && !Object.keys(selectedRun.artifacts || {}).length} onClick={() => { setArtifact({ run_id: selectedRun.id, revision: selectedRun.revision, manifest: selectedRun.manifest_path, artifacts: selectedRun.artifacts }); setModal('artifact'); }}>결과 파일 위치</button></div>{freshnessExplanation(selectedRun,project?.revision)&&<p className="run-freshness-note" data-testid="selected-run-freshness">{freshnessExplanation(selectedRun,project?.revision)}</p>}{selectedRun.message && <p className={selectedRun.execution_status === 'failed' || selectedRun.analysis_result === 'fail' ? 'run-cause' : ''}><span>{selectedRun.execution_status === 'failed' || selectedRun.analysis_result === 'fail' ? '원인' : '엔진 기록'}</span>{selectedRun.message}</p>}</div>}<div className="panel-content">{panel === 'jobs'  ? <><table className="jobs-table"><thead><tr><th>분석 / Analysis</th><th>실행 상태</th><th>분석 결과</th><th>Revision</th><th>Engine / elapsed</th><th/></tr></thead><tbody>{[...runs].reverse().map(run => <tr key={run.id} tabIndex={0} aria-label={`${run.kind} · ${executionLabels[run.execution_status]} · r${run.revision}`} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); selectResult(run.id); } }} data-testid="job-row" data-run-id={run.id} className={selectedRun?.id === run.id ? 'selected' : ''} onClick={() => selectResult(run.id)}><td><span className="job-kind">{run.kind}</span>{run.workflow === 'imported-results' && <small>imported-results · 외부 파일</small>}<small>{run.id.slice(0, 16)}</small></td><td><span className={`execution ${run.execution_status}`}><i/>{executionLabels[run.execution_status]}</span></td><td><Status run={run} revision={project?.revision} analysisOnly/></td><td className="mono">r{run.revision}</td><td><span>{run.tool || '—'}</span><small>{run.elapsed_s === undefined ? '—' : `${run.elapsed_s.toFixed(2)} s`}</small></td><td>{activeRun(run) ? <button className="icon-button" title="작업 취소" aria-label="작업 취소" onClick={event => { event.stopPropagation(); void action('cancel', async () => { await rpc('job.cancel', { run_id: run.id }); const next = await rpc<Run>('job.status', { run_id: run.id }); setRuns(current => current.map(item => item.id === next.id ? next : item)); }); }}><Icon name="stop" size={14}/></button> : <button className="icon-button" title="로그 열기" aria-label="로그 열기" onClick={event => { event.stopPropagation(); selectResult(run.id); setPanel('logs'); }}><Icon name="file" size={14}/></button>}</td></tr>)}</tbody></table>{!runs.length && <div className="empty-panel"><Icon name="tool"/>아직 실행한 job이 없습니다. Simulate, DRC, LVS, PEX를 각각 실행하세요.</div>}</> : panel === 'logs' ? <><div className="log-toolbar"><select value={selectedRun?.id || ''} onChange={event => selectResult(event.target.value)}>{runs.map(run => <option key={run.id} value={run.id}>{run.kind} · r{run.revision} · {run.id.slice(0, 12)}</option>)}</select><span>{lastUpdated || '아직 실행 로그가 없습니다.'}</span></div><pre className="job-log">{selectedRun ? log : '실제 도구를 실행하면 stdout / stderr 로그가 표시됩니다.'}</pre></> : panel === 'drc' ? <>{markers.length ? <div className="marker-list">{markers.map(marker => <button key={marker.id} onClick={() => markerSelect(marker)}><span className="marker-icon">!</span><strong>{marker.rule}</strong><span>{marker.description}</span><code>{marker.bbox.join(', ')}</code></button>)}</div> : <div className="analysis-empty"><Status run={latest('drc')} revision={project?.revision}/><span>{latest('drc')?.message || 'PDK rule deck 실행 후 실제 violation과 위치를 표시합니다.'}</span></div>}</> : panel === 'measurements' ? <div className="measurements-table">{Object.entries(selectedRun?.measurements || simulation?.measurements || {}).map(([key, value]) => <div key={key}><span>{key}</span><code>{value === null ? 'unknown' : typeof value === 'number' ? value.toPrecision(7) : value}</code></div>)}{!Object.keys(selectedRun?.measurements || simulation?.measurements || {}).length && <div className="empty-panel">실제 해석에서 반환한 측정값이 없습니다.</div>}</div> : <div className="analysis-detail"><div><strong>{panel.toUpperCase()} 결과</strong><Status run={latest(panel)} revision={project?.revision}/></div><p>{latest(panel)?.message || reason(panel) || `${panel.toUpperCase()} 엔진을 실행하면 결과가 표시됩니다.`}</p>{panel === 'pex' && latest('pex')?.parasitics && <div className="parasitic-counts"><span>Resistors <strong>{latest('pex')?.parasitics?.resistors}</strong></span><span>Capacitors <strong>{latest('pex')?.parasitics?.capacitors}</strong></span><small>실제 추출 netlist 소자 수</small></div>}{panel === 'pex' && mappingError && <div className="inline-error">R/C parser: {mappingError}</div>}{panel === 'pex' && extractedMapping && <div className="extracted-elements"><p>실제 Magic netlist의 {extractedMapping.elements.length}개 R/C · 정확한 polygon 대응이 없는 요소는 공간 heatmap으로 표시하지 않습니다.</p><table><thead><tr><th>Element</th><th>Nodes</th><th>Value</th></tr></thead><tbody>{extractedMapping.elements.slice(0, 200).map(element => <tr key={element.id}><td>{element.id}</td><td>{element.nodes.join(' ↔ ')}</td><td>{formatNumber(element.value)} {element.unit}</td></tr>)}</tbody></table></div>}{latest(panel)?.artifacts && <div className="artifact-paths">{Object.entries(latest(panel)!.artifacts!).map(([name, path]) => <div key={name}><strong>{name}</strong><code>{path}</code>{collaboration?.room && collaboration.capabilities.remoteRuns && <button className="artifact-download" disabled={isBusy('download')} onClick={() => void downloadArtifact(latest(panel)!, name)}>파일 받기</button>}</div>)}</div>}</div>}</div></div>
      </main>
      <aside className="inspector-sidebar" id="property-inspector" aria-label="선택 속성과 검증"><div className="sidebar-heading"><span>INSPECTOR</span><span className="tag tiny">LIVE REVISION</span></div>{device ? <DeviceInspector device={device} revision={project?.revision || 0} onCommand={schematicCommand} readOnly={readOnly}/> : shape && scene ? <ShapeInspector shape={shape} scene={scene} readOnly={readOnly} lockedLayers={Object.entries(display?.layers??{}).filter(([,v])=>v.locked).map(([id])=>id)} onCommand={layoutCommand}/> : <div className="selection-placeholder"><div className="selection-icon"><Icon name="cube" size={30}/></div><strong>설계 요소를 선택하세요</strong><p>소자, 도형, net의 속성과 연결을 확인합니다.</p><span>2D ↔ 3D selection sync</span></div>}
        <div className="inspector-divider"/><div className="sidebar-heading"><span>VERIFICATION</span><span className="tag tiny">INDEPENDENT</span></div><div className="verification-list">{['drc', 'lvs', 'pex'].map(kind => <div key={kind}><div><strong>{kind.toUpperCase()}</strong><small>{kind === 'drc' ? 'Geometry rule deck' : kind === 'lvs' ? 'Netlist equivalence' : 'Parasitic extraction'}</small></div><div className="verification-status"><Status run={latest(kind)} revision={project?.revision}/></div></div>)}</div><p className="signoff-note">각 결과는 별도 job과 revision을 참조합니다. 공개 deck 결과는 foundry signoff가 아닙니다.</p><div className="inspector-divider"/><div className="sidebar-heading"><span>LAYOUT EXCHANGE</span></div><div className="exchange-actions"><button className="button small" disabled={!project} onClick={() => void exportLayout('gds')}><Icon name="export"/>GDSII</button><button className="button small" disabled={!project} onClick={() => void exportLayout('oas')}><Icon name="export"/>OASIS</button></div><button className="text-button" disabled={!project || readOnly} title={collaboration?.room ? '내 컴퓨터의 실제 GDS/OAS 파일을 공유 worker에 가져옵니다.' : undefined} onClick={() => setModal('import')}>파일 가져오기 / Import layout</button>{collaboration?.room && <button className="text-button" onClick={() => void action('bundle-download', async () => { downloadFile(await cloud.downloadExport({ format: 'bundle' })); })}>공유 프로젝트 bundle 받기</button>}<button className="button small full" data-testid="open-via-pcell" disabled={!project || readOnly || project.pdk_id !== 'sky130A'} onClick={() => setModal('via')}>Via PCell 생성</button><div className="inspector-divider"/><div className="stack-note"><Icon name="layers"/><div><strong>MASK STACK MODE</strong><p>레이어의 표시 높이와 실제 공정 두께를 구분합니다. 미확인 physical stack은 추정하지 않습니다.</p></div></div></aside>
    </div>
    <footer className="status-bar"><span><span className={`live-dot ${!doctor ? 'offline' : ''}`}/>{doctor ? 'Worker connected' : isBusy('boot') ? 'Worker connecting' : 'Worker unavailable'}</span><span>Protocol v{doctor?.protocol_version || 1}</span><span>{collaboration?.room ? `${collaboration.mode === 'local' ? 'LOCAL HUB' : 'CLOUD'} · ${collaboration.room.role} · ${collaboration.sync.state}` : 'LOCAL PROJECT'}</span><span>{project?.active_backend === 'commercial' && project.backend_setup ? 'COMMERCIAL BACKEND · ' + project.backend_setup.profile_id : project?.analysis_setup ? 'CONFIGURED GDS · ' + project.analysis_setup.profile_id : project?.design_template ? 'CIRCUIT TEMPLATE · 실제 회로 / 물리 검증 별도' : project?.source === 'fixture' ? 'FIXTURE · 교육용 / physical verification 제한' : `${project?.pdk_id || 'No PDK'} · open process profile`}</span><span className="status-spacer"/><span>{error ? '요청 실패' : busy.length ? '처리 중…' : project ? '입력 대기' : '프로젝트 미선택'}</span><span>Integer DBU · KLayout authoritative</span></footer>
    {notice && <div className="notice" role="status"><Icon name="check"/>{notice}</div>}
    {shortcutHelpOpen&&<ShortcutHelp context={tab==='schematic'?'schematic':tab.startsWith('layout')?'layout':'global'} readOnly={readOnly} onClose={()=>setShortcutHelpOpen(false)}/>}
    {modal && <div className="modal-overlay" onPointerDown={event => { if (event.target === event.currentTarget) closeWorkspaceModal(); }}><div className={`modal ${modal === 'education' || modal === 'inverter-lesson' ? 'education-modal' : modal === 'semiconductor-starters' || modal === 'digital-workbench' || modal === 'hierarchy-transfer' ? 'starter-modal' : modal === 'process' ? 'process-modal' : modal === 'integrated-tools' || modal === 'assistant' ? 'integrated-tools-modal' : modal === 'native-database' ? 'native-database-modal' : modal === 'design-review' ? 'design-review-modal' : modal === 'interchange' ? 'interchange-modal' : modal === 'commercial-backend' ? 'commercial-backend-modal' : modal === 'pdk-setup' ? 'pdk-setup-modal' : modal === 'experiments' ? 'experiments-modal' : modal === 'doctor' || modal === 'workspace' || modal === 'open' || modal === 'readiness' || modal === 'collaboration' ? 'doctor-modal' : ''}`} ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-header"><h2 id="modal-title">{modal === 'inverter-lesson' ? 'Resistor Edu · CMOS inverter' : modal === 'education' ? 'Resistor Edu · 단계별 실습' : modal === 'readiness' ? '현재 설계 · 실행 준비' : modal === 'assistant' ? 'AI 설계 판단 · 실제 근거와 경고' : modal === 'digital-workbench' ? '가산기·CPU 만들기' : modal === 'hierarchy-transfer' ? '계층 복사 · 전체 영향과 승인' : modal === 'semiconductor-starters' ? '미리 만들어보는 내 반도체' : modal === 'process' ? '공정 3D · 홀 / 단차 / 다층 검토' : modal === 'integrated-tools' ? '통합 EDA 설계 도구' : modal === 'native-database' ? '원본 DB · 실제 Reader / View' : modal === 'design-review' ? '설계 검토 · 검색 / 거리 / 북마크 / 비교' : modal === 'interchange' ? '다른 EDA 파일 가져오기 / 내보내기' : modal === 'commercial-backend' ? '상용 Backend 설정 / 실행' : modal === 'pdk-setup' ? 'PDK·GDS 해석 설정' : modal === 'current-path' ? '전류 표시 경로 편집' : modal === 'new' ? '새 프로젝트 / New project' : modal === 'open' ? '프로젝트 열기 / Open project' : modal === 'import' ? 'Layout 가져오기' : modal === 'workspace' ? '워크스페이스 / Projects' : modal === 'collaboration' ? '클라우드 공동 설계 / Collaboration' : modal === 'experiments' ? '후보 탐색 / Optimization' : modal === 'via' ? 'Via PCell 생성' : modal === 'testbench' ? 'Testbench 설정' : modal === 'doctor' ? '로컬 도구 진단 / Toolchain doctor' : '내보내기 결과 / Export artifacts'}</h2><button className={educationMode&&designToolOrigin.current?"button small":"icon-button"} aria-label={educationMode&&designToolOrigin.current?"작업 도구로 돌아가기":"닫기"} disabled={isBusy('cloud-project')} onClick={closeWorkspaceModal}>{educationMode&&designToolOrigin.current?"← 작업 도구":<Icon name="close"/>}</button></div>{modal === 'inverter-lesson' ? inverterPanel : modal === 'education' ? <EducationLab onStudyMode={onStudyMode} doctor={doctor} onProject={async p=>{await load(p);setTab("schematic");}} project={project} runs={runs} busy={isBusy('create')||isBusy('boot')} disabledReason={readOnly||collaboration?.room||remoteClient?'새 교육 실습은 로컬 Edu 워크스페이스에서 만드세요.':undefined} onCreate={createLearningProject} onGuide={openLearningGuide} onTool={tool=>{setIntegratedInitialTab('design');setModal(tool);}} onView={view=>{setTab(view);if(view==='simulation')setResultsOpen(true);setModal(null);}}/> : modal === 'readiness' ? <ExecutionReadiness project={project} doctor={doctor} reasons={{simulation:reason('simulation'),drc:reason('drc'),lvs:reason('lvs'),pex:reason('pex')}} busy={['simulation','drc','lvs','pex'].some(isBusy)} onSchematic={()=>{setTab('schematic');setModal(null);}} onLayout={()=>{setTab('layout2d');setModal(null);}} onSettings={()=>setModal(project?.active_backend==='commercial'&&project.backend_setup?'commercial-backend':project?.analysis_setup?'pdk-setup':'testbench')} onDoctor={()=>setModal('doctor')} onRun={kind=>{setModal(null);void runJob(kind);}}/> : modal === 'assistant' ? <DesignAssistant project={project} shared={!!collaboration?.room || remoteClient} onCheck={target=>{if(['route_preview','drc','lvs'].includes(target)){setIntegratedInitialTab(target==='route_preview'?'routing':'verification');setModal('integrated-tools');}else{setTab(target==='inspect_schematic'?'schematic':'simulation');setModal(null);}}}/> : modal === 'digital-workbench' ? <DigitalWorkbench disabledReason={collaboration?.room || remoteClient ? '로컬 설계 워크스페이스에서 사용하세요.' : undefined} onProject={async next=>{await load(next);setModal(null);setTab('schematic');setNotice('편집 가능한 실제 디지털 회로를 생성했습니다.');}}/> : modal === 'hierarchy-transfer' && project ? <HierarchyTransfer project={project} cellName={schematicCell} disabledReason={readOnly || collaboration?.room || remoteClient ? '로컬 편집 가능한 설계에서 사용하세요.' : undefined} onProject={async next=>{await load(next);setModal(null);setTab('layout2d');setNotice('미리본 계층 변화를 승인하고 적용했습니다. 검증을 다시 실행하세요.');}}/> : modal === 'semiconductor-starters' ? <SemiconductorStarters project={project} disabledReason={collaboration?.room || remoteClient ? '새 시작 설계는 로컬에서 만들고 공동 설계 패널로 공유하세요.' : undefined} onProject={async next => { await load(next); setTab('schematic'); setModal(null); setNotice('내 반도체의 회로와 실제 해석 조건을 새 프로젝트에 저장했습니다.'); }}/> : modal === 'process' ? <ProcessPanel scene={scene} document={processDocument} onDocument={setProcessDocument} context={project ? {project_id:project.id,revision:project.revision} : undefined}/> : modal === 'integrated-tools' ? <IntegratedTools initialTab={integratedInitialTab} project={project ? {...project,runs} : null} scene={scene} onRun={acceptSetupRun} readOnly={readOnly} shared={!!collaboration?.room || remoteClient} onProject={async(next,nextScene)=>{await load(next);setScene(nextScene);setTab(next.design_template ? 'schematic' : 'layout2d');}} onSelectDevice={id=>{selectDevice(id);setTab('schematic');setModal(null);}} onSelectShape={id=>{selectShape(id);setTab('layout2d');setModal(null);}}/> : modal === 'native-database' ? <NativeDatabasePanel project={project} shared={!!collaboration?.room} readOnly={readOnly} engineUnavailableReason={remoteClient && !collaboration?.room ? '공동 설계에 로그인하고 공유 프로젝트를 여세요. 원본 DB는 서버 operator가 해당 프로젝트에 바인딩한 source로 조회합니다.' : undefined} onOpenWorkspace={() => setModal('collaboration')} onProject={async (next, nextScene) => { await load(next); setScene(nextScene); setTab('layout3d'); }}/> : modal === 'design-review' ? <div className="design-review-host"><DesignReviewPanel scene={displayScene} selection={selectedShape} onSelect={id => { selectShape(id); if (!tab.startsWith('layout')) setTab('layout3d'); }} onFocus={focus => setViewerFocus(current => ({ ...focus, sequence: (current?.sequence || 0) + 1 }))} currentFlow={currentViewerFlow} waveforms={simulation?.waveforms} resultContext={{ project_id: simulation?.project_id, revision: simulation?.revision, source: simulation?.tool, freshness: simulation?.freshness, run_id: simulation?.id }}/></div> : modal === 'interchange' ? <InterchangePanel project={project} scene={scene} shared={!!collaboration?.room} readOnly={readOnly} engineUnavailableReason={remoteClient && !collaboration?.room ? '로컬 파일 검사는 로그인 없이 사용할 수 있습니다. 공유 프로젝트 적용 / Native 변환은 공동 설계에 로그인하고 프로젝트를 먼저 여세요.' : undefined} onOpenWorkspace={() => setModal('collaboration')} onLayers={next => { setPdkDisplay(next); setNotice('가져온 PDK 레이어 표시를 적용했습니다.'); }} onProject={async (next, nextScene) => { await load(next); setScene(nextScene); setTab('layout3d'); }} onNativeProject={load} onRun={acceptSetupRun}/> : modal === 'commercial-backend' ? <CommercialBackendPanel project={project} shared={!!collaboration?.room} readOnly={readOnly} onConfigured={load} onRun={acceptSetupRun} onResult={async (run, nextScene) => { if (projectRef.current?.id === run.project_id) { setScene(nextScene); await acceptSetupRun(run); } }} onLayoutImported={async (next, nextScene) => { if (projectRef.current?.id === next.id) { setScene(nextScene); setRuns(next.runs); setTab('layout3d'); } }}/> : modal === 'pdk-setup' ? <PdkSetupWizard project={project} shared={!!collaboration?.room} readOnly={readOnly} onConfigured={load} onRun={acceptSetupRun} onResult={async (run, nextScene) => { if (projectRef.current?.id === run.project_id) { setScene(nextScene); await acceptSetupRun(run); } }}/> : modal === 'current-path' ? currentViewerFlow && scene && simulation ? <CurrentPathEditor flow={currentViewerFlow} scene={scene} onChange={flow => setCurrentPathOverrides(current => ({ ...current, [simulation.id]: flow }))}/> : <p>실제 전류 결과가 필요합니다.</p> : modal === 'experiments' ? <Experiments project={project} readOnly={readOnly} shared={!!collaboration?.room} onOpenCandidate={async next => { if (collaboration?.room) await cloudProject(next); else await load(next); setModal(null); }} onCreateMos={() => { setProjectName('MOSFET optimization'); setExample('mosfet'); setModal('new'); }}/> : modal === 'testbench' && project ? <TestbenchEditor project={project} readOnly={readOnly} onCommand={schematicCommand} onSaved={setAnalysis}/> : modal === 'collaboration' ? <Collaboration status={collaboration} statusError={collaborationError} project={project} onProject={cloudProject} onLeave={restoreLocalProject} refreshStatus={refreshCollaboration}/> : modal === 'workspace' ? <WorkspaceBrowser currentId={project?.id} onOpen={async next => { await load(next); setModal(null); }} onCreate={() => setModal('new')}/> : modal === 'new' ? <NewProject name={projectName} example={example} doctor={doctor} busy={isBusy('create')} onName={setProjectName} onExample={setExample} onCreate={()=>void createProject()}/> : modal === 'open' ? <WorkspaceBrowser currentId={project?.id} onCreate={()=>setModal('new')} onOpen={async next=>{await load(next);setModal(null);}}/> : modal === 'via' ? <><p className="modal-note">PDK recipe로 cut / enclosure / metal geometry를 생성합니다. 위치는 절대 DBU 정수이며 grid 5를 사용합니다.</p><label className="modal-field">Via recipe<select value={viaType} onChange={event => setViaType(event.target.value)}><option value="via1">via1 · met1 ↔ met2</option><option value="via2">via2 · met2 ↔ met3</option></select></label><div className="via-position-fields"><label className="modal-field">X (DBU)<input aria-label="Via X DBU" value={viaX} onChange={event => setViaX(event.target.value)} pattern="-?[0-9]+"/></label><label className="modal-field">Y (DBU)<input aria-label="Via Y DBU" value={viaY} onChange={event => setViaY(event.target.value)} pattern="-?[0-9]+"/></label></div><div className="via-position-fields"><label className="modal-field">Cut width (DBU)<input aria-label="Via cut width" value={viaWidth} onChange={event => setViaWidth(event.target.value)} placeholder={viaType === 'via1' ? 'default 260' : 'default 280'}/></label><label className="modal-field">Cut height (DBU)<input aria-label="Via cut height" value={viaHeight} onChange={event => setViaHeight(event.target.value)} placeholder={viaType === 'via1' ? 'default 260' : 'default 280'}/></label></div><p className="modal-note">Cut box와 실제 metal enclosure / landing pad 크기는 다릅니다. 실제 생성 geometry를 확인하고 DRC를 실행하세요.</p><label className="modal-field">Net (선택)<input value={viaNet} onChange={event => setViaNet(event.target.value)}/></label><button className="button primary full" disabled={readOnly || isBusy('via') || !/^-?[0-9]+$/.test(viaX) || !/^-?[0-9]+$/.test(viaY)} onClick={() => void action('via', async () => { await rpc('layout.generate_pcell', { project_id: project!.id, kind: 'via', via: viaType, position: [viaX, viaY], ...(viaWidth.trim() ? { width: viaWidth.trim() } : {}), ...(viaHeight.trim() ? { height: viaHeight.trim() } : {}), ...(viaNet.trim() ? { net: viaNet.trim() } : {}) }); await refresh(); setModal(null); setTab('layout2d'); setNotice('실제 via PCell geometry가 생성되었습니다.'); })}>Via 생성</button></> : modal === 'import' ? <>{collaboration?.room ? <><p className="modal-note">내 컴퓨터의 GDSII/OASIS 파일을 인증된 공유 worker에 업로드합니다. 최대 16 MiB, app sidecar 최대 2 MiB입니다.</p><label className="modal-field">GDS / OAS 파일<input data-testid="layout-import-file" type="file" accept=".gds,.oas" onChange={event => setImportFile(event.target.files?.[0] || null)}/></label><label className="modal-field">App sidecar JSON (선택)<input type="file" accept=".json" onChange={event => setImportSidecar(event.target.files?.[0] || null)}/></label><button className="button primary full" disabled={!importFile || readOnly || isBusy('import')} onClick={() => void action('import', async () => { const next = await cloud.importLayout({ file: importFile!, ...(importSidecar ? { sidecar: importSidecar } : {}) }); await cloudProject(next); setImportFile(null); setImportSidecar(null); setModal(null); setNotice('공유 layout 파일을 가져왔습니다.'); })}>파일 업로드 / Import</button></> : <><p>내 컴퓨터의 GDSII/OASIS를 실제 KLayout worker로 가져옵니다. 최대 16 MiB입니다.</p><label className="modal-field">GDS / OAS 파일<input data-testid="local-layout-import-file" type="file" accept=".gds,.oas" onChange={event=>setImportFile(event.target.files?.[0]||null)}/></label><label className="modal-field">App sidecar JSON (선택)<input type="file" accept=".json" onChange={event=>setImportSidecar(event.target.files?.[0]||null)}/></label><button className="button primary full" disabled={!importFile || readOnly || isBusy("import")} onClick={()=>void action("import",async()=>{if(!importFile||importFile.size>16*1024*1024||importSidecar&&importSidecar.size>2*1024*1024)throw new Error("GDS/OAS 16 MiB, sidecar 2 MiB 이하가 필요합니다.");const format=importFile.name.toLowerCase().endsWith(".gds")?"gds":importFile.name.toLowerCase().endsWith(".oas")?"oas":null;if(!format)throw new Error("GDS/OAS 형식만 지원합니다.");await rpc("layout.import",{project_id:project!.id,format,file_base64:await fileBase64(importFile),...(importSidecar?{sidecar_base64:await fileBase64(importSidecar)}:{})});await refresh();setModal(null);setImportFile(null);setImportSidecar(null);setNotice("실제 layout 파일을 가져왔습니다.");})}>파일 가져오기 / Import</button><details><summary>Worker 경로로 가져오기</summary><label className="modal-field">Worker 파일 경로<input autoFocus value={importPath} onChange={event => setImportPath(event.target.value)} placeholder="/workspace/project/layout.gds"/></label><p className="modal-note">Import는 현재 layout에 적용됩니다. backend는 지원 범위와 metadata 보존 결과를 반환합니다.</p><button className="button primary full" disabled={!importPath.trim() || isBusy('import')} onClick={() => void action('import', async () => { const result = await rpc('layout.import', { project_id: project!.id, path: importPath }); await refresh(); setArtifact(result); setModal('artifact'); })}>가져오기 / Import</button></details></>}</> : modal === 'doctor' ? <><RuntimeDiagnostics onRetry={()=>setBootAttempt(n=>n+1)} onViewer={onViewer} reconnecting={isBusy('boot')}/><div className="doctor-summary"><div><span>RUNNER</span><strong>{doctor?.runner || '연결 실패'}</strong></div><div><span>PDK</span><strong>{doctor?.pdk.id || '미등록'}</strong></div><div><span>VERSION / COMMIT</span><code>{doctor?.pdk.version || 'unknown'}</code></div></div>{doctor?.tools.map(item => <div className="tool-row" key={item.name}><span className={`tool-availability ${item.available ? 'available' : ''}`}><Icon name={item.available ? 'check' : 'warning'}/></span><strong>{item.name}</strong><div><span>{item.version || 'version unknown'}</span><code>{item.path || item.reason || 'not found'}</code></div><span className={`status ${item.available ? 'pass' : 'unsupported'}`}>{item.available ? 'AVAILABLE' : 'MISSING'}</span></div>)}<div className="capability-grid">{Object.entries(doctor?.pdk.capabilities || {}).map(([name, available]) => <div key={name}><span>{name}</span><span className={`status ${available ? 'pass' : 'unsupported'}`}>{available ? '지원' : '미지원'}</span></div>)}</div>{doctor?.pdk.reason && <p className="modal-note">{doctor.pdk.reason}</p>}<button className="button full" disabled={isBusy('doctor')} onClick={() => void action('doctor', async () => { setDoctor(await rpc<Doctor>('toolchain.doctor', { refresh: true })); })}><Icon name="refresh"/>다시 진단 / Refresh</button></> : <><pre className="artifact-json">{JSON.stringify(artifact, null, 2)}</pre><p className="modal-note">worker가 반환한 실제 파일과 roundtrip summary입니다. 앱 전용 metadata 보존 범위를 함께 확인하세요.</p><button className="button full" onClick={() => void action('copy', async () => { await navigator.clipboard.writeText(JSON.stringify(artifact, null, 2)); setNotice('내보내기 결과를 복사했습니다.'); })}>결과 복사 / Copy</button></>}</div></div>}
  </div>;
}




