import {readFile,writeFile,mkdir,rename,open,unlink,readdir} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {workerRpc} from './runtime.mjs';
import {getProductEdition} from './edition-workspace.mjs';
import {runtimeIdentity} from './native-worker.mjs';
import {inverterLesson,loadFromFemtoFarads,distinctLessonLoads,metricsFromRun,compareTrials} from '../packages/education/src/inverter.ts';
import {summarizeLearning} from '../packages/education/src/learning-dashboard.ts';
const root=fileURLToPath(new URL('../',import.meta.url)),uuid=/^[a-f0-9-]{36}$/,pid=/^[a-f0-9]{32}$/;
const methods=new Set(['learning.list','learning.dashboard','learning.create','learning.open','learning.change','learning.run','learning.refresh','learning.save','learning.observe']);
const circuitHash=project=>createHash('sha256').update(JSON.stringify({schematic:project.schematic,ports:project.ports,pdk_id:project.pdk_id})).digest('hex');

function strict(params,keys){if(!params||Array.isArray(params)||Object.keys(params).some(k=>!keys.includes(k)))throw Error('지원하지 않는 실습 입력입니다.');}
export async function educationRpc(config,method,params={},options={}){
 try{return {ok:true,result:await execute(config,method,params,options)};}catch(e){return {ok:false,error:{code:e.code||'LEARNING_ERROR',message:e.message}};}
}
async function execute(config,method,params,{invoke=workerRpc,identity=runtimeIdentity,edition=getProductEdition({root}).edition,dashboardTimeoutMs=5000}={}){
 if(edition!=='edu')throw Error('Resistor Edu 작업 공간에서만 실습 기록을 변경할 수 있습니다.');
 if(!methods.has(method))throw Error('지원하지 않는 실습 작업입니다.');
 const directory=path.join(config.workspace,'.runtime/education');await mkdir(directory,{recursive:true});
 const api=async(m,p={})=>{const r=await invoke(config,m,p);if(!r.ok)throw Object.assign(Error(r.error.message),{code:r.error.code});return r.result;};
 const context=async(project,doctor)=>{let instance=null;try{instance=await identity(config);}catch{}return {schema_version:1,edition:'edu',product_id:'resistor.edu',project_id:project.id,data_revision:project.revision,engine:{id:instance?.runtime_kind||doctor.runner||null,code_sha256:instance?.engine_code_sha256||null,tool_versions:Object.fromEntries(doctor.tools.map(t=>[t.name,t.version||null]))},process:{id:project.pdk_id,version:doctor.pdk.version||null,model_scope:'public SKY130 nfet_01v8 / pfet_01v8_hvt · supported application subset'}};};
 const save=async record=>{record.updated_at=new Date().toISOString();record.version++;const temporary=path.join(directory,record.id+'.'+randomUUID()+'.tmp');await writeFile(temporary,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});await rename(temporary,path.join(directory,record.id+'.json'));};
 const withLock=async(id,fn)=>{if(typeof id!=='string'||!uuid.test(id)&&!/^create-[a-f0-9-]{36}$/.test(id))throw Error('Invalid lesson ID');const file=path.join(directory,id+'.lock');let lock;try{lock=await open(file,'wx');}catch(e){if(e.code==='EEXIST')throw Object.assign(Error('이 실습 기록을 저장 중입니다. 잠시 후 다시 시도하세요.'),{code:'LEARNING_BUSY'});throw e;}try{return await fn();}finally{await lock.close();await unlink(file);}};
 const get=async id=>{if(typeof id!=='string'||!uuid.test(id))throw Error('실습 ID가 올바르지 않습니다.');const record=JSON.parse(await readFile(path.join(directory,id+'.json'),'utf8'));if(record.schema_version!==1||record.edition!=='edu'||record.course_id!==inverterLesson.id||record.id!==id||!Array.isArray(record.trials)||!record.student||!record.context||typeof record.updated_at!=='string'||!pid.test(record.project_id))throw Error('이 버전이 지원하는 Edu 실습 기록이 아닙니다.');return record;};
 const view=async record=>{const project=await api('project.snapshot',{project_id:record.project_id}),scene=await api('view.get_scene',{project_id:project.id,max_shapes:2000}),doctor=await api('toolchain.doctor');const ctx=await context(project,doctor);const visibleRecord={...record,trials:record.trials.map(t=>{const run=project.runs.find(r=>r.id===t.run_id&&r.project_id===t.project_id&&r.revision===t.revision);return {...t,freshness:run?.freshness??t.freshness??'stale'};})};return {schema_version:1,edition:'edu',project_id:project.id,data_revision:project.revision,context:ctx,record:visibleRecord,project:{...project,edition:'edu',product_context:ctx},scene,doctor,comparison:compareTrials(visibleRecord,project.revision),definition:inverterLesson,stack:{representation:'layer_extrusion',z_scale:1,physical_process_simulation:false,layers:scene.layers},verification:Object.fromEntries(['drc','lvs','pex'].map(kind=>{const run=[...project.runs].reverse().find(r=>r.kind===kind),needed=kind==='lvs'?['magic','netgen']:['magic'],missing=needed.filter(name=>!doctor.tools.find(t=>t.name.toLowerCase()===name)?.available);return [kind,{run_id:run?.id??null,revision:run?.revision??null,execution_status:run?.execution_status??(missing.length?'unavailable':'not_run'),analysis_result:run?.analysis_result??'unknown',freshness:run?.freshness??null,reason:missing.length?'미설치 도구: '+missing.join(', '):'실제 별도 job 결과만 판정합니다.'}];}))};};
 const readRecords=async()=>{const records=[],warnings=[];for(const name of await readdir(directory)){if(!/^[a-f0-9-]{36}\.json$/.test(name))continue;try{records.push(await get(name.slice(0,-5)));}catch{warnings.push({lesson_id:name.slice(0,-5),reason:'저장 기록 형식을 읽지 못했습니다. 원본 파일은 보존했습니다.'});}}return {records:records.sort((a,b)=>String(b.updated_at).localeCompare(String(a.updated_at))),warnings};};
 if(method==='learning.list'){strict(params,[]);const {records,warnings}=await readRecords();return {schema_version:1,edition:'edu',records:records.map(r=>({id:r.id,project_id:r.project_id,course_id:r.course_id,updated_at:r.updated_at,version:r.version,revision:r.context.data_revision,purpose:r.purpose||'unspecified',submitted:!!(r.student.saved_at||r.student.submitted_at)})),warnings};}
 if(method==='learning.dashboard'){
  strict(params,['include_qa','offset','limit']);const {include_qa=false,offset=0,limit=20}=params;
  if(typeof include_qa!=='boolean'||!Number.isSafeInteger(offset)||offset<0||offset>100000||!Number.isSafeInteger(limit)||limit<1||limit>50)throw Error('대시보드 조회 범위가 올바르지 않습니다.');
  const {records,warnings}=await readRecords(),visible=records.filter(r=>include_qa||r.purpose!=='qa'),page=visible.slice(offset,offset+limit),snapshots=new Map(),deadline=Date.now()+dashboardTimeoutMs;
  const bounded=async(fn)=>{let timer;try{const remaining=deadline-Date.now();if(remaining<=0)throw Error('엔진 조회 시간이 초과되었습니다. 다시 연결하세요.');return await Promise.race([fn(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('엔진 조회 시간이 초과되었습니다. 다시 연결하세요.')),remaining);})]);}finally{clearTimeout(timer);}};
  const tools=page.length?bounded(()=>api('toolchain.doctor')).catch(()=>null):Promise.resolve(null);
  const ids=[...new Set(page.map(r=>r.project_id))];
  for(let i=0;i<ids.length;i+=4)await Promise.all(ids.slice(i,i+4).map(async id=>{
   try{const project=await bounded(()=>api('project.snapshot',{project_id:id}));snapshots.set(id,{project,reason:''});}
   catch(e){snapshots.set(id,{project:null,reason:e.message||'엔진에 연결할 수 없습니다.'});}
  }));
  const doctor=await tools,summaries=[];for(const record of page)try{const {project,reason}=snapshots.get(record.project_id);summaries.push(summarizeLearning(record,project,reason,doctor));}catch{warnings.push({lesson_id:record.id,reason:'실습 요약을 읽지 못했습니다. 원본 기록은 보존했습니다.'});}
  return {schema_version:1,edition:'edu',product_id:'resistor.edu',checked_at:new Date().toISOString(),records:summaries,warnings,total:visible.length,offset,limit,has_more:offset+limit<visible.length,qa_hidden:records.filter(r=>r.purpose==='qa').length,read_only:true};
 }
 if(method==='learning.create'){
  strict(params,['command_id','source_project_id','purpose']);if(params.purpose!==undefined&&!['practice','qa'].includes(params.purpose))throw Error('Invalid lesson purpose');if(!uuid.test(params.command_id||''))throw Error('실습 생성 command_id가 필요합니다.');if(params.source_project_id&&!pid.test(params.source_project_id))throw Error('원본 프로젝트 ID가 올바르지 않습니다.');
  return withLock('create-'+params.command_id,async()=>{
   const receipt=path.join(directory,'create-'+params.command_id+'.json');try{return await view(await get(JSON.parse(await readFile(receipt,'utf8')).lesson_id));}catch(e){if(e.code!=='ENOENT')throw e;}
   const doctor=await api('toolchain.doctor');if(!doctor.pdk.available)throw Error('공개 SKY130 모델·레이아웃 자료가 준비되지 않았습니다. Worker 확인에서 실제 PDK 원인을 확인하세요.');
   if(params.source_project_id){const source=await api('project.snapshot',{project_id:params.source_project_id});if(source.example!=='inverter')throw Error('이 연결 실습은 현재 공개 inverter 예제의 사본만 지원합니다.');}
   let project=await api(params.source_project_id?'project.clone':'project.create',params.source_project_id?{project_id:params.source_project_id,name:'[Edu] CMOS inverter 연결 실습',command_id:params.command_id}:{example:'inverter',name:'[Edu] CMOS inverter 연결 실습',command_id:params.command_id});
   project=await api('schematic.apply_command',{project_id:project.id,expected_revision:project.revision,command_id:params.command_id+'-conditions',command:{type:'update_testbench',settings:{analysis:'tran',corner:'tt',temperature_C:27,supply_V:1.8,duration_s:30e-9,step_s:20e-12,load_F:5e-15}}});
   const now=new Date().toISOString(),record={schema_version:1,edition:'edu',id:randomUUID(),version:0,course_id:inverterLesson.id,purpose:params.purpose||'practice',project_id:project.id,source_project_id:params.source_project_id||null,created_at:now,updated_at:now,context:await context(project,doctor),trials:[],student:{explanation:'',pre_answers:{},post_answers:{},started_at:now,submitted_at:null,saved_at:null,written_for_revision:null,reviewed_run_ids:[]},progress:{observed_views:[]},evaluation:{status:'not_evaluated',education_effect_proven:false,auto_grade:null,explanation_accuracy:'teacher_review_pending'},learning_completion_is_engine_verification:false};await save(record);await writeFile(receipt,JSON.stringify({lesson_id:record.id}),{flag:'wx'});return view(record);
  });
 }
 const allowed={ 'learning.open':['lesson_id'],'learning.refresh':['lesson_id'],'learning.change':['lesson_id','expected_revision','load_fF'],'learning.run':['lesson_id','expected_revision','slot'],'learning.save':['lesson_id','expected_version','explanation','pre_answers','post_answers'],'learning.observe':['lesson_id','view']};strict(params,allowed[method]);
 return withLock(params.lesson_id,async()=>{
  const record=await get(params.lesson_id);let project=await api('project.snapshot',{project_id:record.project_id});
  if(['learning.change','learning.run'].includes(method)&&(!Number.isSafeInteger(params.expected_revision)||project.revision!==params.expected_revision))throw Object.assign(Error('설계 revision이 변경되었습니다. 실습을 다시 읽고 변경 조건을 확인하세요.'),{code:'REVISION_CONFLICT'});
  if(method==='learning.change'){
   if(!record.trials.some(t=>t.slot==='before'&&t.metrics))throw Error('변경 전 실제 해석을 완료하고 수치를 확인한 뒤 부하를 바꾸세요.');if(record.trials.some(t=>['queued','running'].includes(t.execution_status)))throw Error('실행이 끝난 뒤 조건을 바꾸세요.');const load_F=loadFromFemtoFarads(params.load_fF);
   if(!distinctLessonLoads(project.testbench?.load_F,load_F))throw Error('현재 부하를 확인하고 다른 값을 입력하세요.');
   project=await api('schematic.apply_command',{project_id:project.id,expected_revision:project.revision,command_id:randomUUID(),command:{type:'update_testbench',settings:{load_F}}});record.context={...record.context,data_revision:project.revision};await save(record);
  }
  if(method==='learning.run'){
   if(!['before','after'].includes(params.slot))throw Error('변경 전 또는 변경 후 실행을 선택하세요.');if(record.trials.some(t=>['queued','running'].includes(t.execution_status)))throw Error('현재 실습 실행을 먼저 완료하세요.');if(record.trials.length>=16)throw Error('이 실습은 최대 16회 실행합니다. 새 실습을 시작하세요.');if(params.slot==='before'&&record.trials.some(t=>t.slot==='after'||t.slot==='before'&&t.metrics))throw Error('변경 전 결과는 보존합니다. 재실험은 새 사본에서 시작하세요.');
   const before=record.trials.find(t=>t.slot==='before'&&t.metrics);if(params.slot==='after'&&(!before||!distinctLessonLoads(before.conditions.load_F,project.testbench?.load_F)))throw Error('변경 전 수치와 다른 출력 부하를 먼저 설정하세요.');
   const scene=await api('view.get_scene',{project_id:project.id,max_shapes:2000});if(scene.truncated)throw Error('전체 예제 형상 범위가 없으므로 한 변수 비교를 보류합니다.');const doctor=await api('toolchain.doctor'),tool=doctor.tools.find(t=>t.name==='ngspice'),ctx=await context(project,doctor);
   const exported=tool?.available?await api('layout.export',{project_id:project.id,format:'oas'}):null;if(exported&&(!exported.roundtrip.geometry_equal||!/^[a-f0-9]{64}$/.test(exported.roundtrip.before_hash)))throw Error('Native geometry fingerprint unavailable');
   const trial={slot:params.slot,project_id:project.id,revision:project.revision,conditions:{...project.testbench},geometry_sha256:exported?.roundtrip.before_hash||'',geometry_hash_method:exported?'klayout-semantic-v1':undefined,circuit_sha256:circuitHash(project),run_id:null,execution_status:'unavailable',analysis_result:'unknown',tool:'ngspice',message:tool?.reason||'ngspice가 설치되지 않았습니다.',metrics:null,context:ctx};
   if(tool?.available){const run=await api('simulation.run',{project_id:project.id,expected_revision:project.revision,command_id:randomUUID(),analysis:'tran',post_layout:false,...project.testbench});trial.run_id=run.id;trial.input_signature=run.input_signature||null;trial.freshness=run.freshness;trial.execution_status=run.execution_status;trial.analysis_result=run.analysis_result;trial.message=run.message;trial.metrics=metricsFromRun(run,trial.conditions);}record.trials.push(trial);record.context=ctx;await save(record);
  }
  if(method==='learning.refresh'||method==='learning.open'){
   let changed=false;for(const trial of record.trials){if(!trial.circuit_sha256&&trial.revision===project.revision){trial.circuit_sha256=circuitHash(project);changed=true;}if(trial.geometry_hash_method!=='klayout-semantic-v1'&&trial.revision===project.revision){const exported=await api('layout.export',{project_id:project.id,format:'oas'});if(exported.roundtrip.geometry_equal){trial.geometry_sha256=exported.roundtrip.before_hash;trial.geometry_hash_method='klayout-semantic-v1';changed=true;}}if(!trial.run_id||!['queued','running'].includes(trial.execution_status)&&!(trial.execution_status==='completed'&&(!trial.metrics||!trial.input_signature)))continue;const run=await api('job.status',{run_id:trial.run_id});if(run.project_id!==trial.project_id||run.revision!==trial.revision)throw Error('실행의 프로젝트·revision이 기록과 다릅니다.');Object.assign(trial,{input_signature:run.input_signature||null,execution_status:run.execution_status,analysis_result:run.analysis_result,message:run.message,metrics:metricsFromRun(run,trial.conditions)});changed=true;}if(changed)await save(record);
  }
  if(method==='learning.observe'){if(!['schematic','layout2d','layout3d','section','simulation'].includes(params.view))throw Error('지원하지 않는 관찰 화면입니다.');if(!record.progress.observed_views.includes(params.view))record.progress.observed_views.push(params.view);await save(record);}
  if(method==='learning.save'){
   if(params.expected_version!==record.version)throw Object.assign(Error('학습 기록이 다른 창에서 변경되었습니다. 다시 읽은 뒤 저장하세요.'),{code:'LEARNING_CONFLICT'});if(typeof params.explanation!=='string'||params.explanation.length>8000)throw Error('학생 설명은 8000자 이하의 텍스트입니다.');
   for(const key of ['pre_answers','post_answers']){const value=params[key];if(!value||Array.isArray(value)||typeof value!=='object'||Object.keys(value).some(k=>!inverterLesson.concepts.some(c=>c.id===k))||Object.values(value).some(v=>typeof v!=='string'||v.length>1000))throw Error('개념 문항 답변 형식이 올바르지 않습니다.');}
   record.student={...record.student,explanation:params.explanation,pre_answers:params.pre_answers,post_answers:params.post_answers,saved_at:new Date().toISOString(),written_for_revision:project.revision,reviewed_run_ids:record.trials.filter(t=>t.run_id).map(t=>t.run_id)};await save(record);
  }
  return view(record);
 });
}
