import test from 'node:test';import assert from 'node:assert/strict';
import {loadFromFemtoFarads,distinctLessonLoads,matchingTrialRunId,metricsFromRun,linkedObservation,compareTrials,type LearningRecord} from '../packages/education/src/inverter.ts';
import type {Run,Project,Scene} from '../packages/contracts/src/index.ts';
const run:Run={id:'native-run',project_id:'owned-project',revision:1,kind:'simulation',tool:'ngspice',execution_status:'completed',analysis_result:'unknown',freshness:'current',measurements:{analysis:'tran',x_unit:'s'},waveforms:[{name:'A',unit:'V',x:[0,1e-9,2e-9,3e-9],y:[0,0,1,1]},{name:'Y',unit:'V',x:[0,1e-9,2e-9,3e-9],y:[1,1,1,0]}]};
test('legacy engine axis metadata keeps exact seconds and interpolated threshold delay',()=>{const m=metricsFromRun(run,{supply_V:1})!;assert(Math.abs(m.tphl_s!-1e-9)<1e-24);assert(Math.abs(m.fall_s!-.8e-9)<1e-24);assert.equal(m.rise_s,null);assert.equal(m.source,'actual_ngspice_samples');});
test('wrong units, imported or failed waveforms never supply learning metrics',()=>{assert.equal(metricsFromRun({...run,measurements:{x_unit:'ms'}},{supply_V:1}),null);assert.equal(metricsFromRun({...run,native_execution:false},{supply_V:1}),null);assert.equal(metricsFromRun({...run,execution_status:'failed'},{supply_V:1}),null);assert.equal(metricsFromRun({...run,workflow:'imported-results'},{supply_V:1}),null);});
test('a lesson opens its own saved waveform and log even after another revision was simulated',()=>{
 const baseline={run_id:'baseline',project_id:run.project_id,revision:2};
 const changed={...baseline,run_id:'changed',revision:3};
 const project={id:run.project_id,runs:[{...run,id:'baseline',revision:2},{...run,id:'changed',revision:3}]};
 assert.equal(matchingTrialRunId(baseline,project),'baseline');
 assert.equal(matchingTrialRunId(changed,project),'changed');
 for(const missing of [undefined,{...baseline,run_id:null},{...baseline,revision:3},{...baseline,project_id:'other'}])
  assert.equal(matchingTrialRunId(missing,project),undefined);
});
test('fF conversion rejects nonfinite and unbounded capacitance',()=>{assert(Math.abs(loadFromFemtoFarads(50)-50e-15)<1e-28);for(const v of [0,-1,1001,NaN,Infinity])assert.throws(()=>loadFromFemtoFarads(v));});
test('unchanged and unknown loads cannot qualify as a comparison after unit conversion',()=>{
 assert.equal(distinctLessonLoads(5e-15,loadFromFemtoFarads(5)),false);
 assert.equal(distinctLessonLoads(5e-15,loadFromFemtoFarads(5.000001)),true);
 for(const unknown of [undefined,NaN,Infinity,0])assert.equal(distinctLessonLoads(unknown,5e-15),false);
});
const project={id:'p',revision:3,schematic:{devices:[{id:'mn1',name:'MN1',pins:{G:'A',D:'Y'},model:'public-model'}]}} as Project;
const scene={project_id:'p',revision:3,shapes:[{id:'anonymous',layer_id:'67/16',polygon:[]}],pins:[{id:'anonymous',name:'A',net:'A',layer_id:'67/16',cell_path:'inverter',box:['0','0','20','20']}]} as Scene;
test('pin annotations are candidates; missing and foreign mappings remain unknown',()=>{const c=linkedObservation(project,scene,'mn1','anonymous');assert.equal(c.status,'pin_annotation_candidate');assert(c.reason.includes('판정은 아님'));assert.equal(linkedObservation(project,scene,null,'anonymous').status,'unknown');assert.equal(linkedObservation(project,{...scene,revision:2},'mn1','anonymous').status,'unknown');assert.equal(c.candidates[0].net,'A');});
test('one-variable comparison retains historical revisions without certifying current geometry',()=>{
 const m=metricsFromRun(run,{supply_V:1})!,base={project_id:'p',conditions:{supply_V:1,load_F:5e-15},geometry_sha256:'same',geometry_hash_method:'klayout-semantic-v1',circuit_sha256:'same-circuit',input_signature:'fixture-input',execution_status:'completed',freshness:'current',context:{engine:{id:'test-only',code_sha256:'same-engine',tool_versions:{ngspice:'fixture-only'}},process:{id:'test-process',version:'same-process'}},metrics:m};
 const record={project_id:'p',trials:[{...base,slot:'before',revision:2,run_id:'one'},{...base,slot:'after',revision:3,run_id:'two',conditions:{...base.conditions,load_F:50e-15},metrics:{...m,tphl_s:2e-9}}]} as unknown as LearningRecord;
 assert.equal(compareTrials(record,3).available,true);assert.equal(compareTrials(record,4).current_relevance,'historical');assert(Math.abs(compareTrials(record,3).delta!.tphl_s!-1e-9)<1e-24);
 assert.equal(compareTrials({...record,trials:record.trials.map((t,i)=>i?{...t,freshness:'stale'}:t)},3).current_relevance,'historical');
 assert.equal(compareTrials({...record,trials:record.trials.map((t,i)=>i?{...t,geometry_sha256:'changed'}:t)},3).available,false);
 assert.equal(compareTrials({...record,trials:record.trials.map((t,i)=>i?{...t,conditions:{...t.conditions,temperature_C:125}}:t)},3).available,false);
 for(const change of [{input_signature:'changed-model-files'},{input_signature:undefined},{circuit_sha256:'other-circuit'},{geometry_hash_method:undefined},{execution_status:'failed'},{context:{...base.context,engine:{...base.context.engine,code_sha256:null}}},{context:{...base.context,process:{...base.context.process,id:'other-process'}}}])assert.equal(compareTrials({...record,trials:record.trials.map((t,i)=>i?{...t,...change}:t)} as LearningRecord,3).available,false);
});
