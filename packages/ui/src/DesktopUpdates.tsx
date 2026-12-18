import {useEffect,useRef,useState} from 'react';
import {localRpc} from '@mos/contracts';
import {onlineAccessStatus} from '../../contracts/src/online-access';
import {RELEASES_URL,DOWNLOAD_SITE,type AvailableUpdate} from '../../../apps/desktop/update-feed.mjs';
import metadata from '../../../package.json';
import {productEdition,educationMode} from './product-edition';
import EduDepthDialog from './EduDepthDialog';
import {selectEditionRelease} from '../../../apps/desktop/edition-updates.mjs';
import './desktop-updates.css';
interface UpdateState {edition:string;status:string;currentVersion:string;platform:string|null;packaged:boolean;settings:{automatic:boolean;channel:'preview'|'stable'};update:AvailableUpdate|null;downloadedBytes:number;totalBytes:number;message:string;checkedAt:string|null;receipt?:{status:string;version:string;message?:string;versionVerified?:boolean}}
const labels:Record<string,string>={idle:'확인 전',checking:'버전 확인 중',current:'새 버전 없음',available:'새 버전 사용 가능',downloading:'다운로드 중',ready:'검증 완료 · 설치 준비',installing:'설치 준비 중',offline:'연결 확인 필요',error:'업데이트 실패',unsupported:'지원되지 않는 운영체제'};
const size=(n:number)=>(n/1048576).toFixed(1)+' MiB';
type Props={inline?:boolean;open?:boolean;onOpenChange?:(open:boolean)=>void;onBack?:()=>void;hideTrigger?:boolean;onReadyChange?:(ready:boolean)=>void};
export default function DesktopUpdates({inline=false,open:controlledOpen,onOpenChange,onBack,hideTrigger=false,onReadyChange}:Props={}){
  const native=!!window.mos,[internalOpen,setInternalOpen]=useState(false),[state,setState]=useState<UpdateState|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const open=controlledOpen??internalOpen;
  const [waitingForAccess,setWaitingForAccess]=useState(false);
  useEffect(()=>{
    if(!open||!native||!educationMode)return;
    let request=0;
    const inspect=()=>{
      const id=++request;
      void onlineAccessStatus().then(status=>{if(id===request)setWaitingForAccess(status.required&&!status.acknowledged);})
        .catch(()=>{if(id===request)setWaitingForAccess(false);});
    };
    inspect();window.addEventListener('resistor:online-access-changed',inspect);
    return()=>{request++;window.removeEventListener('resistor:online-access-changed',inspect);};
  },[open,native]);
  const setOpen=(value:boolean)=>{if(controlledOpen===undefined)setInternalOpen(value);onOpenChange?.(value);};
  const [browserPlatform,setBrowserPlatform]=useState(educationMode?'':'windows');
  const dialogRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(!open||educationMode)return;const previous=document.activeElement as HTMLElement|null;dialogRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const guard=(event:KeyboardEvent)=>{
      // Capture before schematic/layout shortcuts, including when focus escapes.
      event.stopPropagation();
      if(event.key==='Escape'){event.preventDefault();setOpen(false);return;}
      if(event.key==='Tab'){
        const controls=Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href]')??[]);
        const first=controls[0],last=controls.at(-1);if(!first)return;
        if(!dialogRef.current?.contains(document.activeElement)||(event.shiftKey&&document.activeElement===first)||(!event.shiftKey&&document.activeElement===last)){event.preventDefault();(event.shiftKey?last:first)?.focus();}
      }
    };
    window.addEventListener('keydown',guard,true);return()=>{window.removeEventListener('keydown',guard,true);previous?.focus();};
  },[open]);
  const refresh=async()=>{if(native)try{setState(await localRpc<UpdateState>('desktop.update.status'));}catch(e){setError((e as Error).message);}};
  const action=async(method:string,params:Record<string,unknown>={})=>{setBusy(true);setError('');try{setState(await localRpc<UpdateState>('desktop.update.'+method,params));}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
  const checkBrowser=async()=>{
    if(!browserPlatform)return;
    setBusy(true);setError('');setState(null);
    try{
      const r=await fetch(RELEASES_URL,{headers:{Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(20000)});
      if(!r.ok)throw Error('버전 서버에 연결할 수 없습니다.');
      const update=selectEditionRelease(await r.json(),{edition:productEdition.edition,currentVersion:metadata.version,platform:browserPlatform,channel:'preview'});
      setState({edition:productEdition.edition,status:update?'available':'current',currentVersion:metadata.version,platform:browserPlatform,packaged:false,settings:{automatic:false,channel:'preview'},update,downloadedBytes:0,totalBytes:0,message:'',checkedAt:new Date().toISOString()});
    }catch(e){setError(e instanceof Error?e.message:'버전 정보를 읽지 못했습니다.');}finally{setBusy(false);}
  };
  useEffect(()=>{
    if(!native)return;void refresh();const timer=setInterval(()=>void refresh(),3000);
    const online=()=>{void localRpc('desktop.update.online').then(()=>refresh()).catch(()=>{});};window.addEventListener('online',online);
    const off=window.mos?.onMenuCommand?.(command=>{if(command==='updates'){setOpen(true);void action('check');}});
    return()=>{clearInterval(timer);window.removeEventListener('online',online);off?.();};
  },[]);
  const updating=busy||['checking','downloading','installing'].includes(state?.status??'');
  useEffect(()=>{onReadyChange?.(!!(native&&state?.packaged&&state.edition==='edu'&&state.status==='ready'));},[native,state?.packaged,state?.edition,state?.status,onReadyChange]);
  const available=['available','ready'].includes(state?.status??'');
  useEffect(()=>{if(open&&controlledOpen!==undefined){if(native)void refresh();else if(!educationMode)void checkBrowser();}},[open]);
  const automaticSettings=state&&<div className="update-settings"><label><input type="checkbox" checked={state.settings.automatic} disabled={updating} onChange={e=>void action('preferences',{...state.settings,automatic:e.target.checked})}/>이 에디션만 자동 확인·다운로드 (시작·인터넷 재연결·6시간 간격)</label><label><input type="checkbox" checked={state.settings.channel==='preview'} disabled={updating} onChange={e=>void action('preferences',{...state.settings,channel:e.target.checked?'preview':'stable'})}/>미리보기 릴리스 포함</label></div>;
  const installationNotes=<><p className="update-note">{productEdition.name} 전용 파일만 확인하고 설치합니다. 다른 에디션의 앱·설계·업데이트 설정을 바꾸지 않습니다. 설치와 재시작은 확인 후 진행합니다.</p><p className="update-note">설치 전에 입력 중인 설정과 뷰어 파일을 저장하세요. 설계 데이터는 앱 밖의 기존 저장 폴더에 유지됩니다. Docker 엔진은 별도로 갱신하며 실행 중인 해석을 강제로 종료하지 않습니다.</p></>;
  const content=<div className="update-body">
      <div className="update-summary"><span>현재 <code>v{state?.currentVersion??metadata.version}</code></span><strong role="status">{!native&&busy?'확인 중…':error?'요청 실패':labels[state?.status??'idle']??state?.status}</strong></div>
      {!native&&<><p>설치할 기기의 운영체제와 칩을 선택한 뒤 최신 파일을 확인하세요.</p><label>운영체제 <select aria-label="업데이트 운영체제" value={browserPlatform} disabled={busy} onChange={e=>{setBrowserPlatform(e.target.value);setState(null);setError('');}}>{educationMode&&<option value="" disabled>설치할 환경 선택</option>}<option value="windows">Windows · Intel / AMD x64</option><option value="windows-arm64">Windows · ARM64</option><option value="macos">Mac · Apple Silicon (M1 이후)</option><option value="macos-intel">Mac · Intel</option><option value="linux">Linux · x64</option></select></label></>}
      {native&&educationMode&&waitingForAccess&&state?.settings.automatic&&<p className="update-note" role="status">자동 다운로드가 대기 중입니다. ‘지금 확인’을 눌러 온라인 이용 확인을 마치면 자동으로 새 버전을 확인합니다.</p>}
      {native&&state&&(educationMode?<details><summary>자동 업데이트 설정</summary>{automaticSettings}</details>:automaticSettings)}
      {state?.update&&<><h3>v{state.update.version} {state.update.preview&&<span className="tag">PREVIEW</span>}</h3><p><code>{state.update.asset.name}</code> · {size(state.update.asset.bytes)}</p><details><summary>변경 내용</summary><pre className="update-notes">{state.update.notes||'릴리스 페이지에서 변경 내용을 확인하세요.'}</pre></details><details><summary>공식 파일 SHA-256</summary><code className="update-hash">{state.update.asset.sha256}</code></details>{!native&&<a className="button primary" href={state.update.asset.url} rel="noreferrer">설치 파일 다운로드</a>}</>}
      {state?.status==='downloading'&&<div className="update-progress"><progress aria-label="업데이트 다운로드 진행률" value={state.downloadedBytes} max={state.totalBytes}/><span>{size(state.downloadedBytes)} / {size(state.totalBytes)} · {state.totalBytes?Math.floor(state.downloadedBytes/state.totalBytes*100):0}%</span></div>}
      {state?.status==='ready'&&<p className="update-verified">GitHub 릴리스의 크기·SHA-256과 다운로드 파일이 일치합니다.</p>}
      {(error||state?.message)&&<p role="alert" className="update-error">{error||state?.message}</p>}
      {state?.receipt?.status==='failed'&&<p role="alert" className="update-error">이전 설치가 완료되지 않았습니다: {state.receipt.message}</p>}
      {state?.receipt?.versionVerified&&<p className="update-verified">v{state.receipt.version} 설치 후 실행 버전까지 확인했습니다.</p>}
      {state?.checkedAt&&<small>마지막 확인: {new Date(state.checkedAt).toLocaleString()}</small>}
      {educationMode?<details><summary>설치 전에 확인할 내용</summary>{installationNotes}</details>:installationNotes}
      {native&&state&&!state.packaged&&<p className="update-note">소스 실행 환경입니다. 다운로드 검증은 가능하며 앱 교체는 설치 버전에서 지원합니다.</p>}
      <div className="update-actions"><button className="button small" disabled={updating||(!native&&!browserPlatform)} onClick={()=>native?void action('check'):void checkBrowser()}>{error?'다시 확인':'지금 확인'}</button>{native&&state?.update&&['available','error','offline'].includes(state.status)&&<button className="button primary small" disabled={updating} onClick={()=>void action('download')}>업데이트 다운로드</button>}{native&&state?.status==='downloading'&&<button className="button small" onClick={()=>void action('cancel')}>다운로드 취소</button>}{native&&state?.status==='ready'&&<button className="button primary small" disabled={updating||!state.packaged} onClick={()=>void action('install')}>설치하고 다시 시작</button>}<a href={productEdition.edition==='edu'?'https://resistor.kr/download/edu/':DOWNLOAD_SITE+'download/industry/'} className="button small" target="_blank" rel="noreferrer" onClick={e=>{if(native){e.preventDefault();void action('website');}}}>다운로드 사이트</a></div>
    </div>;
  return <div className={"desktop-updates"+(inline?" inline":"")}>
    {!hideTrigger&&<button className={`button small update-toggle${available?' update-available':''}`} data-testid="app-updates" onClick={()=>{setOpen(true);if(native)void refresh();else if(!educationMode)void checkBrowser();}}>{available?'새 버전':'업데이트'}</button>}
    {educationMode?<EduDepthDialog hideLectureAction open={open} title="버전과 다운로드" subtitle="설정 · Resistor Edu" onClose={()=>setOpen(false)} onBack={onBack}>{content}</EduDepthDialog>:open&&<div className="modal-overlay update-overlay" onPointerDown={e=>{if(e.target===e.currentTarget)setOpen(false);}}><section ref={dialogRef} data-update-dialog className="modal update-dialog" role="dialog" aria-modal="true" aria-labelledby="update-title"><div className="modal-header"><h2 id="update-title">{productEdition.name} 업데이트</h2><button className="icon-button" aria-label="업데이트 창 닫기" onClick={()=>setOpen(false)}>×</button></div>{content}</section></div>}
  </div>;
}
