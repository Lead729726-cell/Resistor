import test from 'node:test';
import assert from 'node:assert/strict';
import {courseMissions,missionDraft} from '../packages/education/src/course-workbook';
import {appendMissionRun} from '../packages/education/src/course-experiments';
import {courseBenchKind,courseBenchParts,courseBenchPreview,courseBenchValue,coursePartChoices,encodeCoursePart,readCoursePartDrop} from '../packages/education/src/course-interactive';
const mission=(id:string)=>courseMissions.find(item=>item.id===id)!;
test('divider preview uses shared known values and never writes a recorded run',()=>{
 const m=mission('divider'),d=missionDraft(m);appendMissionRun(m,d);const original=JSON.stringify(d.runs);
 const before=courseBenchPreview(m,d);assert.equal(before.result?.primaryValue,.9);assert.equal(before.result?.secondary?.[0].value,.00009);
 d.inputs.r2='20000';d.revision++;const after=courseBenchPreview(m,d);assert.equal(after.result?.primaryValue,1.2);assert.equal(after.result?.secondary?.[0].value,.00006);
 assert.equal(JSON.stringify(d.runs),original);assert.equal(after.status,'preview');
});
test('every calculable mission has a supported bench and real calculator preview',()=>{
 for(const m of courseMissions.filter(item=>item.calculator)){assert.notEqual(courseBenchKind(m),'unavailable');assert.equal(courseBenchPreview(m,missionDraft(m)).status,'preview');}
});
test('RC C and R changes use SI units; no voltage or current is inferred',()=>{
 for(const id of ['rc-c','rc-r']){const m=mission(id),d=missionDraft(m);let result=courseBenchPreview(m,d).result!;assert.equal(result.primaryValue,.00001);assert.ok(result.secondary?.every(item=>!['A','V'].includes(item.unit??'')));d.inputs[id==='rc-c'?'capacitance':'resistance']=id==='rc-c'?'5e-9':'20000';result=courseBenchPreview(m,d).result!;assert.equal(result.primaryValue,id==='rc-c'?.00005:.00002);}
 assert.equal(courseBenchValue('1e-9','F'),'1 nF');assert.equal(courseBenchValue('10000','Ω'),'10 kΩ');assert.equal(courseBenchValue(.00001,'s'),'10 µs');
});
test('series sums only active resistance and never invents source-dependent values',()=>{
 const m=mission('series'),d=missionDraft(m),result=courseBenchPreview(m,d).result!;assert.equal(result.primaryValue,3000);assert.ok(result.secondary?.every(item=>!['A','V'].includes(item.unit??'')));assert.ok(coursePartChoices(m,'r3').includes(0));d.inputs.r1='0';d.inputs.r2='0';assert.equal(courseBenchPreview(m,d).status,'invalid');
});
test('empty slots, negative resistance, nonnumbers and out-of-range inputs block preview',()=>{
 const m=mission('divider');for(const bad of ['', '-1','Infinity','NaN','word','1e999']){const d=missionDraft(m);d.inputs.r2=bad;const result=courseBenchPreview(m,d);assert.equal(result.status,'invalid',bad);assert.equal(result.result,null);}
 const rc=missionDraft(mission('rc-c'));rc.inputs.capacitance='0';assert.equal(courseBenchPreview(mission('rc-c'),rc).status,'invalid');
});
test('drag payload preserves units and rejects unknown, malformed and nonfinite values',()=>{
 const divider=mission('divider'),rc=mission('rc-c');assert.equal(readCoursePartDrop(encodeCoursePart('Ω',20000),divider,'r2'),'20000');assert.equal(readCoursePartDrop(encodeCoursePart('F',1e-9),rc,'capacitance'),'1e-9');
 for(const raw of ['{',encodeCoursePart('F',1e-9),encodeCoursePart('Ω',-1),encodeCoursePart('Ω',123456),JSON.stringify({unit:'Ω',value:10000})])assert.equal(readCoursePartDrop(raw,divider,'r1'),null);
 assert.equal(readCoursePartDrop(encodeCoursePart('Ω',10000),divider,'missing'),null);
});
test('fault mission keeps unit mistake observable; unsupported lessons remain unavailable',()=>{
 // The existing common calculator rounds this small voltage to 6 decimal places.
 const fault=mission('fault'),d=missionDraft(fault);assert.equal(courseBenchPreview(fault,d).result?.primaryValue,.001798);assert.equal(courseBenchParts(fault,d)[1].value,'10');
 for(const id of ['nmos','report']){const m=mission(id),p=courseBenchPreview(m,missionDraft(m));assert.equal(p.status,'unavailable');assert.equal(p.result,null);assert.equal(courseBenchParts(m,missionDraft(m)).length,0);}
});
