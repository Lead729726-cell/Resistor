import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {getCalculator} from '../packages/calculators/src/index';
import {recordingCourse,recordingLessons,recordingSections,recordingStudentGuides,courseQuestions} from '../packages/education/src/recording-course';
const calculate=(id:string,inputs:Record<string,number|string>)=>getCalculator(id)!.calculate(inputs);
const answer=(id:string)=>courseQuestions.find(q=>q.id===id)!.expected!;
test('recording plan preserves 12 core lessons, isolates 4 proposed clinics and links all 40 questions',()=>{
 const core=recordingLessons.filter(l=>l.kind==='core'),clinics=recordingLessons.filter(l=>l.kind==='clinic');assert.equal(core.length,12);assert.equal(clinics.length,4);assert.equal(core.reduce((n,l)=>n+l.minutes,0),recordingCourse.core_minutes);assert.equal(clinics.reduce((n,l)=>n+l.minutes,0),recordingCourse.clinic_minutes);
 const ids=recordingLessons.flatMap(l=>l.question_ids);assert.equal(new Set(ids).size,40);assert.deepEqual([...ids].sort(),courseQuestions.map(q=>q.id).sort());assert.equal(new Set(courseQuestions.map(q=>q.id)).size,40);assert.equal(recordingCourse.edition,'edu');assert.equal(recordingCourse.price_krw,250000);assert.equal(recordingCourse.recording_status,'not_recorded');
});
test('teacher divider, loaded output and low-current answers agree with the shared calculators',()=>{
 const before=calculate('voltage-divider',{vin:1.8,r1:10000,r2:10000}),after=calculate('voltage-divider',{vin:1.8,r1:10000,r2:20000});assert.equal(before.primaryValue,answer('Q11'));assert.equal(Number(before.secondary!.find(s=>s.label==='Divider current')!.value)*1e6,answer('Q12'));assert.equal(after.primaryValue,answer('Q13'));assert.equal(Number(after.secondary!.find(s=>s.label==='Divider current')!.value)*1e6,answer('Q14'));
 const parallel=calculate('parallel-resistor',{r1:10000,r2:10000,r3:0,r4:0});assert.equal(parallel.primaryValue,answer('Q33'));assert.equal(calculate('voltage-divider',{vin:1.8,r1:10000,r2:Number(parallel.primaryValue)}).primaryValue,answer('Q34'));
 const low=calculate('voltage-divider',{vin:1.8,r1:100000,r2:100000});const current=Number(low.secondary!.find(s=>s.label==='Divider current')!.value);assert.equal(current*1e6,answer('Q35'));assert(Math.abs(1.8*current*1e6-answer('Q36'))<1e-10);
});
test('RC workbook and actual puzzle conditions remain distinct and step limits are explicit',()=>{
 for(const [r,c,id]of [[10000,1e-9,'Q17'],[10000,5e-9,'Q18'],[1000,1e-9,'Q19']] as const)assert.equal(Number(calculate('rc-time-constant',{resistance:r,capacitance:c}).primaryValue)*1e6,answer(id));
 assert(Math.abs((1-Math.exp(-5))*100-answer('Q22'))<.001);assert(Math.abs(-Math.log(.1)*10-answer('Q37'))<.001);
 assert.match(recordingLessons.find(l=>l.id==='07')!.script.join(''),/1킬로옴/);assert.match(recordingLessons.find(l=>l.id==='08')!.script.join(''),/상승 시간/);
});

test('product training preserves lesson identities and maps each lesson once into the editable section manifest',async()=>{
 const stableIds=['01','02','03','04','05','06','07','08','09','10','11','12','C1','C2','C3','C4'];
 assert.deepEqual(recordingLessons.map(lesson=>lesson.id),stableIds);
 assert.equal(recordingSections.length,7);assert.deepEqual(recordingSections.flatMap(section=>section.lesson_ids),stableIds);
 const map=JSON.parse(await readFile('tests/fixtures/course/20261031-course.json','utf8'));
 assert.equal(map.title,recordingCourse.title);assert.equal(map.revision,recordingCourse.revision);assert.equal(map.price_krw,250000);
 assert.equal(map.preserve_existing_lesson_ids,true);assert.equal(map.preserve_attachments,true);assert.equal(map.duration_basis,'estimate-not-recorded');
 const mapped=map.sections.flatMap((section:{lessons:{id:string;student_notes:string}[]})=>section.lessons);
 assert.deepEqual(mapped.map(({student_notes,...lesson}:{student_notes:string})=>lesson),recordingLessons.map(({id,title,minutes,kind,goal,artifact})=>({id,title,minutes,kind,goal,artifact})));
 assert.deepEqual(Object.keys(recordingStudentGuides).sort(),[...stableIds].sort());
 for(const lesson of mapped){const guide=recordingStudentGuides[lesson.id];assert.ok(guide.steps.length>=4);assert.ok(lesson.student_notes.includes(guide.goal));assert.ok(lesson.student_notes.includes(guide.limits));for(const [index,step]of guide.steps.entries())assert.ok(lesson.student_notes.includes(`${index+1}. ${step}`));}
 assert.doesNotMatch(mapped.find((lesson:{id:string})=>lesson.id==='05').student_notes,/0\.9|1\.2|90\s*µA|60\s*µA/,'student divider instructions contain inputs and actions, not instructor numeric answers');
 const manifest=JSON.parse(await readFile('tests/fixtures/course/20261031-manifest.json','utf8'));
 assert.equal(manifest.revision,map.revision);assert.equal(manifest.sections_sha256,createHash('sha256').update(JSON.stringify(map.sections)).digest('hex'));assert.equal(manifest.required_external_ai_calls,0);assert.equal(manifest.optional_external_ai_requires_approval,true);
 assert.equal(manifest.official_activation,'not_verified');assert.equal(manifest.student_answer_generation,false);
});

test('capture guide shows one step at a time and preserves separate instructor notes through back and reload',async()=>{
 const script=await readFile('tests/fixtures/course/20261031-capture.js','utf8');
 const panels=['setup','takes','edit','captions'].map(id=>({dataset:{captureStep:id,title:id},hidden:false}));
 const nodes=Object.fromEntries(['capture-title','capture-count','capture-prev','capture-next','take-note','note-state'].map(id=>[id,{textContent:'',value:'',disabled:false,onclick:undefined as undefined|(()=>void),oninput:undefined as undefined|(()=>void),focus(){}}]));
 const stored=new Map([['resistor.edu.instructor.capture-note.v1','L05_T01 existing manual note'],['resistor.edu.student.private','preserve learner record']]);let fragment='#unknown',storageFails=false;const events:Record<string,()=>void>={};
 const location={get hash(){return fragment;},set hash(value:string){fragment='#'+value.replace(/^#/,'');events.hashchange?.();}};
 const context={document:{querySelectorAll:()=>panels,getElementById:(id:string)=>nodes[id]},location,window:{addEventListener:(event:string,callback:()=>void)=>events[event]=callback},localStorage:{getItem:(key:string)=>stored.get(key)??null,setItem:(key:string,value:string)=>{if(storageFails)throw Error('storage unavailable');stored.set(key,value);}}};
 runInNewContext(script,context);assert.equal(panels.filter(p=>!p.hidden).length,1);assert.equal(panels[0].hidden,false);assert.equal(nodes['capture-prev'].disabled,true);assert.equal(nodes['take-note'].value,'L05_T01 existing manual note');
 nodes['capture-next'].onclick!();assert.equal(panels[1].hidden,false);assert.equal(nodes['capture-count'].textContent,'2 / 4');
 nodes['take-note'].value='L05_T02 / repeat complete sentence';nodes['take-note'].oninput!();assert.equal(stored.get('resistor.edu.instructor.capture-note.v1'),nodes['take-note'].value);assert.equal(stored.get('resistor.edu.student.private'),'preserve learner record');
 nodes['capture-next'].onclick!();nodes['capture-next'].onclick!();assert.equal(panels[3].hidden,false);assert.equal(nodes['capture-next'].disabled,true);assert.equal(panels.filter(p=>!p.hidden).length,1);
 nodes['capture-prev'].onclick!();assert.equal(panels[2].hidden,false);assert.equal(nodes['take-note'].value,'L05_T02 / repeat complete sentence');
 storageFails=true;nodes['take-note'].value='unsaved note stays visible';nodes['take-note'].oninput!();assert.match(nodes['note-state'].textContent,/저장하지 못했습니다/);assert.equal(nodes['take-note'].value,'unsaved note stays visible');assert.equal(stored.get('resistor.edu.instructor.capture-note.v1'),'L05_T02 / repeat complete sentence');
});
