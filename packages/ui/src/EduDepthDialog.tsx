import {useContext,useEffect,useId,useRef,type ReactNode} from 'react';
import {EduLectureContext} from './edu-lecture-context';
import './edu-depth-dialog.css';

type Props={open:boolean;title:string;subtitle?:string;step?:{current:number;total:number};onClose:()=>void;onBack?:()=>void;children:ReactNode;footer?:ReactNode;hideLectureAction?:boolean};

/** One native top-layer page. Closing preserves children and parent-owned drafts. */
export default function EduDepthDialog({open,title,subtitle,step,onClose,onBack,children,footer,hideLectureAction=false}:Props){
 const openLecture=useContext(EduLectureContext);
 const dialog=useRef<HTMLDialogElement>(null),heading=useRef<HTMLHeadingElement>(null),body=useRef<HTMLDivElement>(null),trigger=useRef<HTMLElement|null>(null);
 const id=useId();
 useEffect(()=>{
  const element=dialog.current;if(!element)return;
  if(open&&!element.open){trigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;element.showModal();}
  else if(!open&&element.open){element.close();if(!document.querySelector('dialog[open]')&&trigger.current?.isConnected&&trigger.current.getClientRects().length)trigger.current.focus();}
 },[open]);
 useEffect(()=>{if(!open)return;const frame=requestAnimationFrame(()=>{if(body.current)body.current.scrollTop=0;heading.current?.focus({preventScroll:true});});return()=>cancelAnimationFrame(frame);},[open,title,step?.current]);
 return <dialog ref={dialog} className="edu-depth-dialog" role="dialog" aria-modal="true" aria-labelledby={id+'-title'} aria-describedby={subtitle?id+'-subtitle':undefined}
  onCancel={event=>{if(event.target!==event.currentTarget)return;event.preventDefault();event.stopPropagation();(onBack??onClose)();}}
  onClose={event=>{if(open&&!event.currentTarget.open)onClose();}}>
  <header className="edu-depth-heading"><div className="edu-depth-position"><span>Resistor Edu</span>{step&&<span aria-label={`화면 ${step.current} / ${step.total}`}>{step.current} / {step.total}</span>}</div>
   <div className="edu-depth-title"><h2 ref={heading} id={id+'-title'} tabIndex={-1}>{title}</h2><button type="button" className="edu-depth-close" aria-label={title+' 닫기'} onClick={onClose}>×</button></div>
   {subtitle&&<p id={id+'-subtitle'}>{subtitle}</p>}
   {step&&<div className="edu-depth-meter" aria-hidden="true"><i style={{width:Math.max(0,Math.min(100,step.current/Math.max(1,step.total)*100))+'%'}}/></div>}
  </header>
  <div className="edu-depth-body" ref={body}>{children}</div>
  {(onBack||footer||(openLecture&&!hideLectureAction))&&<footer className="edu-depth-footer">{onBack?<button type="button" className="button" aria-label="이전 화면으로 돌아가기" onClick={onBack}>← 뒤로</button>:<span className="edu-depth-hint">Esc로 닫기</span>}<div className="edu-depth-footer-actions">{openLecture&&!hideLectureAction&&<button type="button" className="button" onClick={openLecture}>강의 설명</button>}{footer}</div></footer>}
 </dialog>;
}
