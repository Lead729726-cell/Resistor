import {calculateMission,type Mission,type MissionDraft} from './course-workbook';
import {engineeringValue} from './course-experiments';

export type CourseBenchKind='divider'|'series'|'rc'|'unavailable';
export type CoursePart={inputId:string;label:string;unit:string;kind:'resistor'|'capacitor';value:string};
export const courseBenchKind=(mission:Mission):CourseBenchKind=>mission.calculator==='voltage-divider'?'divider':mission.calculator==='series-resistor'?'series':mission.calculator==='rc-time-constant'?'rc':'unavailable';
export function courseBenchParts(mission:Mission,draft:MissionDraft):CoursePart[]{
 return mission.inputs.filter(input=>input.unit==='Ω'||input.unit==='F').map(input=>({inputId:input.id,label:input.label,unit:input.unit,kind:input.unit==='F'?'capacitor':'resistor',value:draft.inputs[input.id]??''}));
}
export function courseBenchValue(value:number|string,unit:string){
 if(typeof value==='string'&&(!value.trim()||!Number.isFinite(Number(value))))return '빈 자리';
 const formatted=engineeringValue(typeof value==='string'?Number(value):value,unit);
 return `${formatted.value}${formatted.unit?' '+formatted.unit:''}`;
}
/** Teaching choices, not preferred-value tolerance or a physical parts catalogue. SI values only. */
export function coursePartChoices(mission:Mission,inputId:string):number[]{
 const field=mission.inputs.find(input=>input.id===inputId);
 if(!field||!['Ω','F'].includes(field.unit))return [];
 const base=field.unit==='F'?[1e-9,5e-9,10e-9]:[1000,10000,20000,100000];
 const choices=[field.initial,...(field.changed===undefined?[]:[field.changed]),...base];
 if(mission.calculator==='series-resistor')choices.push(0);
 return [...new Set(choices)].filter(value=>Number.isFinite(value)&&value>=0).sort((a,b)=>a-b);
}
export function courseBenchPreview(mission:Mission,draft:MissionDraft){
 if(courseBenchKind(mission)==='unavailable')return {status:'unavailable' as const,result:null,message:mission.diagnosis};
 try{
  const run=calculateMission(mission,draft);
  return {status:'preview' as const,result:run.result,message:'입력값의 수식 미리보기 · 계산 기록에 아직 추가하지 않았습니다.'};
 }catch(error){return {status:'invalid' as const,result:null,message:error instanceof Error?error.message:'입력과 단위를 확인하세요.'};}
}
export const coursePartDragType='application/x-resistor-edu-part';
export function encodeCoursePart(unit:string,value:number){return JSON.stringify({schema_version:1,unit,value});}
/** Only the visible teaching tray can supply a value; malformed drops never become edits. */
export function readCoursePartDrop(raw:string,mission:Mission,inputId:string):string|null{
 try{
  const payload=JSON.parse(raw),field=mission.inputs.find(input=>input.id===inputId);
  if(!field||payload?.schema_version!==1||payload.unit!==field.unit||typeof payload.value!=='number'||!coursePartChoices(mission,inputId).includes(payload.value))return null;
  return String(payload.value);
 }catch{return null;}
}
