import {useEffect, useId, useRef, useState} from 'react';
import {useAppearance} from './appearance';
import {readPreference, writePreference} from './ui-preferences';
import type {SpatialStage} from './spatial-stage';
import './spatial-workbench.css';

// Presentation only: this component never receives a project, netlist or engine result.
export default function SpatialWorkbench({active=true}:{active?:boolean}) {
  const appearance=useAppearance(), id=useId(), host=useRef<HTMLDivElement>(null);
  const stage=useRef<SpatialStage|null>(null);
  const [enabled,setEnabled]=useState(()=>readPreference('resistor.edu.spatial-ui.v1')!=='flat');
  const [renderer,setRenderer]=useState<'static'|'loading'|'webgl'|'unavailable'>('static');
  const [separated,setSeparated]=useState(false), [angle,setAngle]=useState(0);
  useEffect(()=>{
    const sync=()=>setEnabled(readPreference('resistor.edu.spatial-ui.v1')!=='flat');
    const storage=(event:StorageEvent)=>{if(event.key==='resistor.edu.spatial-ui.v1'||event.key===null)sync();};
    window.addEventListener('resistor-edu-spatial-change',sync);window.addEventListener('storage',storage);
    return()=>{window.removeEventListener('resistor-edu-spatial-change',sync);window.removeEventListener('storage',storage);};
  },[]);
  useEffect(()=>{
    if(!active||!enabled||!host.current)return;
    const element=host.current;
    let disposed=false,started=false;
    const start=async()=>{
      if(started||disposed)return;started=true;setRenderer('loading');
      try {
        const {createSpatialStage}=await import('./spatial-stage');
        if(disposed)return;
        stage.current=createSpatialStage(element,()=>{stage.current?.dispose();stage.current=null;setRenderer('unavailable');});
        setRenderer('webgl');
      } catch {if(!disposed)setRenderer('unavailable');}
    };
    // Hidden routes and off-screen panels do not allocate a WebGL context.
    const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))void start();});
    observer.observe(element);
    return()=>{disposed=true;observer.disconnect();stage.current?.dispose();stage.current=null;setRenderer('static');};
  },[active,enabled]);
  useEffect(()=>{if(renderer==='webgl')stage.current?.update({angle,separated});},[angle,separated,renderer,appearance]);
  const live=enabled&&active&&renderer==='webgl';
  return <figure className="spatial-workbench" data-renderer={live?'webgl':'static'} aria-labelledby={id}>
    <div className="spatial-heading"><span id={id}>회로 보드 모형</span><button type="button" aria-pressed={enabled} onClick={()=>{const next=!enabled;setEnabled(next);if(writePreference('resistor.edu.spatial-ui.v1',next?'3d':'flat'))window.dispatchEvent(new Event('resistor-edu-spatial-change'));}}>3D 보기</button></div>
    <div className="spatial-stage" ref={host} role="img" aria-label="회로 보드와 부품을 표현한 학습 UI 개념도. 실제 설계·공정 데이터가 아닙니다.">
      {!live&&<svg className="spatial-fallback" viewBox="0 0 400 220" aria-hidden="true">
        <g stroke="currentColor" strokeLinejoin="round" fill="var(--panel)">
          <path d="m70 122 160-80 105 61-160 83z M70 122l105 64v15L70 137z M175 186l160-83v15l-160 83z"/>
          <g transform={separated?undefined:'translate(0 14)'}><path d="m85 100 146-72 89 50-146 74z" fill="var(--accent-soft)"/></g>
          <g transform={separated?undefined:'translate(0 32)'}>
            <path d="m100 75 130-64 75 42-130 66z" fill="var(--panel-raised)"/>
            <path d="m145 71 46-23 38 22-46 24z" fill="var(--accent-soft)"/><path d="m145 71 38 23v8l-38-22zm38 23 46-24v8l-46 24z"/>
            <path d="m119 77 15 8 17-8m69-14 22 13 21-11" fill="none" stroke="var(--accent)" strokeWidth="2"/>
            <path d="m204 39 18-8 18 10-18 8z" fill="var(--accent)"/>
          </g>
        </g>
      </svg>}
      <span className="spatial-axis" aria-hidden="true">X / Y / Z</span>
    </div>
    <div className="spatial-controls" aria-label="모형 조작">
      {live&&<button type="button" aria-label="모형 왼쪽 회전" onClick={()=>setAngle(a=>a-.35)}>↶</button>}
      <button type="button" aria-pressed={separated} onClick={()=>setSeparated(v=>!v)}>레이어 분리</button>
      {live&&<button type="button" aria-label="모형 오른쪽 회전" onClick={()=>setAngle(a=>a+.35)}>↷</button>}
      {(separated||(live&&angle!==0))&&<button type="button" onClick={()=>{setAngle(0);setSeparated(false);}}>초기화</button>}
    </div>
    <figcaption aria-live="polite">{enabled&&renderer==='unavailable'?'3D 표시를 사용할 수 없어 평면 모형을 표시합니다. ':enabled&&renderer==='loading'?'3D 준비 중 · ':''}층의 배치를 살펴보는 교육용 모형입니다.</figcaption>
  </figure>;
}
