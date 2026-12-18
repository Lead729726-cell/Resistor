import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {courseLectures,emptyLectureProgress,lectureRevision,lectureStorageKey,moveLecture,readLectureProgress,reviewLecture} from '../packages/education/src/course-lecture';
import {courseMissions} from '../packages/education/src/course-workbook';
import {circuitPuzzles} from '../packages/education/src/circuit-puzzles';

test('all 28 course lessons point to supported existing activities without rehearsal hosts',()=>{
 assert.equal(courseLectures.length,28);assert.equal(new Set(courseLectures.map(l=>l.id)).size,28);
 assert.deepEqual(courseLectures.map(l=>l.id),Array.from({length:28},(_,i)=>'L'+String(i+1).padStart(2,'0')));
 for(const lesson of courseLectures){
  assert.ok(lesson.steps.length>=3);assert.ok(lesson.steps.every(s=>s.body.trim()&&s.observe.trim()));
  if(lesson.target.activity==='workbook')assert.ok(courseMissions.some(m=>m.id===lesson.target.missionId),lesson.id);
  if(lesson.target.activity==='puzzles')assert.ok(circuitPuzzles.some(p=>p.id===lesson.target.puzzleId),lesson.id);
  if(lesson.target.activity==='design')assert.ok(lesson.target.designStep!>=1&&lesson.target.designStep!<=7,lesson.id);
 }
 assert.ok(!JSON.stringify(courseLectures).includes('127.0.0.1'));
 assert.match(lectureStorageKey,/resistor\.edu\./);
});

test('lecture reading position is edition and course scoped, and malformed state cannot invent lesson completion',()=>{
 const fresh=emptyLectureProgress();
 for(const raw of [null,'{',JSON.stringify({...fresh,edition:'indust'}),JSON.stringify({...fresh,course_revision:'old'}),JSON.stringify({...fresh,lesson_id:'L99'})])assert.deepEqual(readLectureProgress(raw),fresh);
 const stored={...fresh,lesson_id:'L14',step:2,started:true,reviewed:{L01:true,L02:'PASS',L99:true},run_status:'PASS'};
 const restored=readLectureProgress(JSON.stringify(stored));assert.equal(restored.lesson_id,'L14');assert.equal(restored.step,2);assert.deepEqual(restored.reviewed,{L01:true});assert.equal((restored as any).run_status,undefined);
 assert.equal(readLectureProgress(JSON.stringify({...stored,step:Infinity})).step,0);
});

test('step and self-review changes preserve other positions and have no engine side effects',()=>{
 const original=emptyLectureProgress(),moved=moveLecture(original,'L07',999);
 assert.equal(moved.course_revision,lectureRevision);assert.equal(original.started,false);assert.equal(moved.step,courseLectures.find(l=>l.id==='L07')!.steps.length-1);
 const reviewed=reviewLecture(moved,true);assert.equal(reviewed.reviewed.L07,true);assert.equal(moved.reviewed.L07,undefined);
 const next=moveLecture(reviewed,'L14',-1);assert.equal(next.step,0);assert.equal(next.reviewed.L07,true);
 assert.equal(moveLecture(next,'unknown'),next);
 assert.deepEqual(Object.keys(next).sort(),['course_revision','edition','lesson_id','reviewed','schema_version','started','step'].sort());
});

test('dated reading positions coexist with earlier records and never create progress from an unopened lesson',()=>{
 const initial=emptyLectureProgress(),position=moveLecture(initial,'L14',2),updated_at='2026-11-18T03:26:07.491Z';
 assert.deepEqual(readLectureProgress(JSON.stringify(position)),position);
 assert.deepEqual(readLectureProgress(JSON.stringify({...position,updated_at})),{...position,updated_at});
 for(const invalidTime of [false,null,'yesterday','2026-02-31T03:26:07.491Z',1]){
  assert.deepEqual(readLectureProgress(JSON.stringify({...position,updated_at:invalidTime})),position);
 }
 assert.deepEqual(readLectureProgress(JSON.stringify({...position,updated_at,started:false})),initial);
});

test('guide follows the filming plan order and separates actual engine runs from self review',async()=>{
 const plan=JSON.parse(await readFile(new URL('./fixtures/course/20261115-lesson-order.json',import.meta.url),'utf8'));
 assert.deepEqual(courseLectures.map(l=>l.id),plan.sections.flatMap((s:any)=>s.lessons.map((l:any)=>l.id)));
 const rc=courseLectures.find(l=>l.id==='L14')!,nmos=courseLectures.find(l=>l.id==='L18')!;
 assert.match(JSON.stringify(rc),/run ID/);assert.match(JSON.stringify(nmos),/실행 전/);
 assert.match(JSON.stringify(courseLectures.find(l=>l.id==='L20')),/자동으로 들어가지는 않습니다/);
});
