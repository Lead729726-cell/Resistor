import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {build} from 'esbuild';
import {courseLectures,emptyLectureProgress,lectureStorageKey} from '../packages/education/src/course-lecture.ts';
import {eduResumeKey} from '../packages/ui/src/edu-navigation.ts';

// Exercise actual App navigation without mounting engines, browsers or online services.
const built=await build({entryPoints:['packages/ui/src/App.tsx'],bundle:true,write:false,platform:'node',format:'cjs',loader:{'.css':'empty'},external:['react','react/jsx-runtime'],plugins:[{name:'shell-boundaries',setup(builder){builder.onResolve({filter:/.*/},args=>{
 if(!/[\\/]App\.tsx$/.test(args.importer)||args.path.endsWith('.css')||['react','react/jsx-runtime','./edu-workspace-flow','./edu-navigation','../../education/src/course-lecture'].includes(args.path))return;
 return {path:'fixture:'+args.path,external:true};
});}}]});
const nodes=tree=>!tree||typeof tree!=='object'?[]:Array.isArray(tree)?tree.flatMap(nodes):[tree,...nodes(tree.props?.children)];
const text=tree=>tree==null||typeof tree==='boolean'?'':Array.isArray(tree)?tree.map(text).join(''):typeof tree==='object'?text(tree.props?.children):String(tree);
const button=(tree,label)=>nodes(tree).find(node=>node.type==='button'&&text(node).includes(label));
const dialog=tree=>nodes(tree).find(node=>node.type?.name==='EduDepthDialog'&&node.props.open);
const component=(tree,name)=>nodes(tree).find(node=>node.type?.name===name);

function fixture(hash='#home',saved={}){
 let slots=[],cursor=0,effects=[],dirty=false;
 const storage=new Map(Object.entries(saved)),calls=[],listeners=new Map(),frames=[];
 const hooks={
  useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>{const next=typeof value==='function'?value(slots[i]):value;if(next!==slots[i]){slots[i]=next;dirty=true;}}];},
  useMemo(compute){return compute();},
  useCallback(callback){return callback;},
  useReducer(reducer,initial,init){const [value,set]=hooks.useState(()=>init?init(initial):initial);return [value,action=>set(old=>reducer(old,action))];},
  useRef(initial){return hooks.useState(()=>({current:initial}))[0];},
  useEffect(callback,deps){const i=cursor++,old=slots[i];if(!old||!deps||deps.some((value,n)=>!Object.is(value,old.deps[n]))){slots[i]={deps,cleanup:old?.cleanup};effects.push(()=>{slots[i].cleanup?.();slots[i].cleanup=callback();});}}
 };
 const components=new Map();
 const stub=name=>{if(!components.has(name))components.set(name,{[name]:()=>null}[name]);return components.get(name);};
 const location={pathname:'/eda',search:'',hash};
 const localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
 const scope={exports:{},location,history:{pushState(_a,_b,next){location.hash=next;},replaceState(_a,_b,next){location.hash=next;}},document:{title:'',activeElement:null,querySelector:()=>null},HTMLElement:class{},localStorage,requestAnimationFrame:fn=>{frames.push(fn);return frames.length;},cancelAnimationFrame:()=>{},window:{addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name),dispatchEvent:()=>{},mos:undefined},URLSearchParams,require:name=>{
  if(name==='react')return hooks;
  if(name==='react/jsx-runtime')return {jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props}),Fragment:Symbol.for('fragment')};
  if(name==='fixture:./product-edition')return {educationMode:true,productEdition:{name:'Resistor Edu'},editionStorageKey:key=>'resistor.edu.'+key};
  if(name==='fixture:./edu-lecture-context')return {EduLectureContext:{Provider:stub('EduLectureProvider')}};
  if(name==='fixture:./Collaboration')return Object.assign(stub('Collaboration'),{useCollaborationStatus:()=>({status:null,error:null,refresh:()=>{}})});
  if(name==='fixture:@mos/cloud')return {cloud:{isRemoteClient:()=>false}};
  if(name==='fixture:./useDialogFocus')return {useDialogFocus:()=>{}};
  if(name==='fixture:./shortcuts')return {shortcutLabel:key=>key,appleKeyboard:()=>false};
  if(name==='fixture:./ui-preferences')return {readPreference:localStorage.getItem,writePreference:(key,value)=>{localStorage.setItem(key,value);return true;}};
  if(name==='fixture:@mos/contracts')return {isLocalWorkbench:()=>true,rpc:async(...args)=>{calls.push(args);throw Error('Unexpected engine call');}};
  if(name==='fixture:../../calculators/src')return {calculatorPaths:[]};
  const short=name.split('/').pop();return Object.assign(stub(short),{RegisterMark:stub('RegisterMark')});
 }};
 const module={exports:{}};runInNewContext(built.outputFiles[0].text,{...scope,module});
 const app=module.exports.default();const Workspace=nodes(app).find(node=>node.type?.name==='EduWorkspace').type;
 slots=[];effects=[];cursor=0;dirty=false;
 function render(){let tree;for(let pass=0;pass<15;pass++){dirty=false;cursor=0;tree=Workspace({onViewer:()=>{}});const pending=effects;effects=[];pending.forEach(effect=>effect());frames.splice(0).forEach(fn=>fn());if(!dirty)return tree;}throw Error('Unstable shell render');}
 return {render,calls,storage,location,storageChange(key){listeners.get('storage')?.({key});return render();},pop(next){location.hash=next;listeners.get('popstate')?.();return render();},editor(){
  const shell=render(),Design=component(shell,'DesignWorkspace').type;
  slots=[];effects=[];cursor=0;dirty=false;
  // Render design controls only. Engine lifecycle effects are deliberately not run.
  return ()=>{cursor=0;effects=[];return Design({active:true,guidedStep:1,onGuidedStep:()=>{},onViewer:()=>{calls.push(['viewer']);}});};}};
}

test('first screen exposes two modes and selecting an activity does not navigate before Open',()=>{
 const f=fixture();let tree=f.render();
 const home=nodes(tree).find(node=>node.props?.['data-testid']==='edu-home');
 const modes=nodes(home).find(node=>node.props?.['aria-label']==='학습 방식');
 assert.equal(nodes(modes).filter(node=>node.type==='button').length,2);
 assert.ok(button(home,'첫 강의 시작'));
 assert.match(text(nodes(home).find(node=>node.type==='h1')),/저항을 바꾸면 전압/);
 assert.ok(text(home).includes(courseLectures[0].title));
 assert.ok(component(home,'EduCircuitFigure'));
 assert.ok(button(home,'퀴즈·공부'));assert.ok(button(home,'설계·시뮬레이션'));
 assert.equal(dialog(tree),undefined);assert.equal(component(tree,'SelfStudy'),undefined);
 button(tree,'퀴즈·공부').props.onClick();tree=f.render();assert.equal(dialog(tree).props.step.total,2);
 const radios=nodes(dialog(tree)).filter(node=>node.type==='input'&&node.props.type==='radio');assert.equal(radios.length,3);
 radios[2].props.onChange();tree=f.render();assert.equal(f.location.hash,'#home');
 const note=nodes(dialog(tree)).find(node=>node.props?.id==='edu-activity-note');
 assert.match(text(note),/소자를 꽂고 연결/);assert.match(text(note),/실제 엔진/);
 assert.equal(nodes(dialog(tree)).filter(node=>node.type==='small').length,0);
 assert.equal(component(tree,'SelfStudy'),undefined);dialog(tree).props.footer.props.onClick();tree=f.render();
 assert.equal(f.location.hash,'#quiz/puzzles');assert.equal(component(tree,'SelfStudy').props.active,true);assert.deepEqual(f.calls,[]);
});
test('returning home and opening another mode keeps opened quiz and workbook components mounted',()=>{
 const f=fixture('#quiz/questions');let tree=f.render();const study=component(tree,'SelfStudy').type;
 button(tree,'← 홈').props.onClick();tree=f.render();assert.equal(component(tree,'SelfStudy').type,study);assert.equal(component(tree,'SelfStudy').props.active,false);
 button(tree,'퀴즈·공부').props.onClick();tree=f.render();dialog(tree).props.footer.props.onClick();tree=f.render();
 assert.equal(f.location.hash,'#workbook');const workbook=component(tree,'CoursePractice').type;
 button(tree,'← 홈').props.onClick();tree=f.render();assert.equal(component(tree,'CoursePractice').type,workbook);assert.equal(component(tree,'CoursePractice').props.active,false);
 assert.equal(component(tree,'SelfStudy').type,study);assert.equal(component(tree,'SelfStudy').props.active,false);
 assert.ok(button(tree,'이어서 열기'));assert.deepEqual(f.calls,[]);
});

test('freshest saved destination is the sole primary action, and a stored design reopens at its exact page',()=>{
 const earlier='2026-01-15T00:01:00.000Z',later='2026-01-15T01:02:00.000Z';
 const id='2e053569-8076-40dc-8016-7056dbbc2c61',hash='#design/6/lesson/'+id;
 const route={schema_version:1,edition:'edu',hash,updated_at:later};
 const progress={...emptyLectureProgress(),started:true,lesson_id:'L13',step:2};
 const primary=tree=>nodes(tree).filter(n=>n.type==='button'&&n.props.className?.includes('edu-home-action'));
 const heading=tree=>text(nodes(tree).find(n=>n.type==='h1'));
 for(const updated_at of [undefined,earlier,later]){
  const f=fixture('#home',{[eduResumeKey]:JSON.stringify(route),[lectureStorageKey]:JSON.stringify({...progress,updated_at})});
  let tree=f.render();assert.equal(primary(tree).length,1);assert.match(heading(tree),/설계 6\/7/);
  assert.equal(component(tree,'EduCircuitFigure'),undefined);assert.ok(button(tree,'강의 따라하기'));
  primary(tree)[0].props.onClick();tree=f.render();assert.equal(f.location.hash,hash);
  assert.equal(component(tree,'DesignWorkspace').props.requestedLessonId,id);assert.deepEqual(f.calls,[]);
 }
 const f=fixture('#home',{[eduResumeKey]:JSON.stringify({...route,updated_at:earlier}),[lectureStorageKey]:JSON.stringify({...progress,updated_at:later})});
 let tree=f.render();assert.equal(primary(tree).length,1);assert.equal(heading(tree),courseLectures[12].title);
 assert.match(text(tree),/설명 3 \/ 5/);assert.equal(component(tree,'EduCircuitFigure'),undefined);
 primary(tree)[0].props.onClick();tree=f.render();assert.equal(component(tree,'EduLectureGuide').props.open,true);assert.equal(f.location.hash,'#home');assert.deepEqual(f.calls,[]);
});

test('legacy reading positions reopen without a route and invalid or deleted pointers fall back to the intro',()=>{
 const badRoute={schema_version:1,edition:'indust',hash:'#quiz/questions',updated_at:'2026-01-01T00:00:00.000Z'};
 const f=fixture('#home',{[eduResumeKey]:JSON.stringify(badRoute),[lectureStorageKey]:JSON.stringify({...emptyLectureProgress(),started:true,lesson_id:'L17',step:3})});
 let tree=f.render();assert.ok(button(tree,'강의 이어보기'));assert.match(text(tree),/D·G·S·B 연결하기/);
 component(tree,'EduLectureGuide').props.onPositionChange(emptyLectureProgress());tree=f.render();assert.ok(button(tree,'첫 강의 시작'));
 f.storage.set(eduResumeKey,JSON.stringify({...badRoute,edition:'edu'}));tree=f.storageChange(eduResumeKey);assert.ok(button(tree,'이어서 열기'));
 f.storage.delete(eduResumeKey);tree=f.storageChange(null);assert.ok(button(tree,'첫 강의 시작'));assert.deepEqual(f.calls,[]);
});
test('tools, preview and settings preserve a deep-linked design and back follows the parent page',()=>{
 const id='2e053569-8076-40dc-8016-7056dbbc2c61',hash='#design/6/lesson/'+id,f=fixture(hash);let tree=f.render();
 button(tree,'학습 도구').props.onClick();tree=f.render();assert.equal(dialog(tree).props.title,'학습 도구');
 button(dialog(tree),'작업대 미리보기').props.onClick();tree=f.render();assert.equal(dialog(tree).props.title,'작업대 미리보기');
 dialog(tree).props.onBack();tree=f.render();assert.equal(dialog(tree).props.title,'학습 도구');
 button(dialog(tree),'다른 학습 선택').props.onClick();tree=f.render();assert.equal(dialog(tree).props.title,'학습 방식 선택');
 dialog(tree).props.onBack();tree=f.render();assert.equal(dialog(tree).props.title,'학습 도구');
 dialog(tree).props.onClose();tree=f.render();assert.equal(f.location.hash,hash);
 const design=component(tree,'DesignWorkspace');assert.equal(design.props.guidedStep,6);assert.equal(design.props.requestedLessonId,id);
 button(tree,'설정').props.onClick();tree=f.render();button(dialog(tree),'화면 스타일').props.onClick();tree=f.render();
 assert.equal(component(tree,'AppearanceControl').props.open,true);component(tree,'AppearanceControl').props.onBack();tree=f.render();assert.equal(dialog(tree).props.title,'앱 설정');
 dialog(tree).props.onClose();tree=f.render();assert.equal(f.location.hash,hash);assert.deepEqual(f.calls,[]);
 tree=f.pop('#home');assert.equal(component(tree,'DesignWorkspace').props.active,false);
 button(tree,'설계·시뮬레이션').props.onClick();tree=f.render();dialog(tree).props.footer.props.onClick();tree=f.render();
 assert.equal(f.location.hash,hash);assert.equal(component(tree,'DesignWorkspace').props.guidedStep,6);
});

test('opening a different design and advancing in one event retains the newly selected lesson',()=>{
 const first='90c2afa5-71bb-47bc-b759-10ba50e2a18e',second='65e14b94-79ad-4a0f-8689-714454d06380';
 const f=fixture('#design/1/lesson/'+first);
 const design=component(f.render(),'DesignWorkspace');
 design.props.onLessonId(second);design.props.onGuidedStep(4);
 assert.equal(f.location.hash,'#design/4/lesson/'+second);
 assert.equal(component(f.render(),'DesignWorkspace').props.requestedLessonId,second);
});


test('course guide stays a separate depth and returning to mode choice does not run an engine',()=>{
 const f=fixture();let tree=f.render();
 button(tree,'첫 강의 시작').props.onClick();tree=f.render();
 assert.equal(component(tree,'EduLectureGuide').props.open,true);
 assert.equal(dialog(tree),undefined);assert.equal(f.location.hash,'#home');
 component(tree,'EduLectureGuide').props.onOpenChange(false);tree=f.render();
 button(tree,'설계·시뮬레이션').props.onClick();tree=f.render();
 assert.match(text(nodes(dialog(tree)).find(node=>node.props?.id==='edu-activity-note')),/한 단계씩/);
 dialog(tree).props.onBack();tree=f.render();assert.equal(dialog(tree).props.title,'학습 방식 선택');
 dialog(tree).props.onClose();tree=f.render();assert.equal(f.location.hash,'#home');assert.deepEqual(f.calls,[]);
});


test('Edu design tools open only the selected utility and Back returns to its tool page',()=>{
 const f=fixture('#design/1'),render=f.editor();let tree=render();
 component(tree,'InverterLesson').props.onView('schematic');tree=render();
 const header=nodes(tree).find(node=>node.type==='header'&&node.props.className.includes('edu-design-header'));
 assert.ok(button(header,'설계 엔진 확인 중'));assert.ok(button(header,'실습 1/7'));
 assert.equal(button(header,'GDS 뷰어'),undefined);assert.equal(button(header,'공동 설계'),undefined);
 button(header,'작업 도구').props.onClick();tree=render();
 assert.equal(dialog(tree).props.title,'작업 도구');assert.equal(component(tree,'Collaboration'),undefined);
 button(dialog(tree),'공동 설계').props.onClick();tree=render();
 assert.equal(dialog(tree),undefined);assert.ok(component(tree,'Collaboration'));
 button(tree,'← 작업 도구').props.onClick();tree=render();
 assert.equal(dialog(tree).props.title,'작업 도구');assert.equal(component(tree,'Collaboration'),undefined);
 dialog(tree).props.onBack();tree=render();assert.equal(dialog(tree),undefined);assert.deepEqual(f.calls,[]);
});
