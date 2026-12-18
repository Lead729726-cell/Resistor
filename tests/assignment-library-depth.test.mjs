import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {build} from 'esbuild';

const built=await build({entryPoints:['packages/ui/src/AssignmentLibrary.tsx'],bundle:true,write:false,platform:'node',format:'cjs',loader:{'.css':'empty'},external:['react','react/jsx-runtime','@mos/contracts'],plugins:[{name:'edition-boundary',setup(b){b.onResolve({filter:/^\.\/product-edition$/},()=>({path:'fixture:edition',external:true}));}}]});
const nodes=(tree,visible=false)=>!tree||typeof tree!=='object'?[]:Array.isArray(tree)?tree.flatMap(node=>nodes(node,visible)):visible&&tree.props?.hidden?[]:[tree,...nodes(tree.props?.children,visible)];
const text=tree=>tree==null||typeof tree==='boolean'?'':Array.isArray(tree)?tree.map(text).join(''):typeof tree==='object'?text(tree.props?.children):String(tree);
const button=(tree,label)=>nodes(tree,true).find(n=>n.type==='button'&&text(n).includes(label));
const field=(tree,label)=>nodes(tree,true).find(n=>n.props?.['aria-label']===label);
const list=tree=>field(tree,'과제 목록');
const rowButtons=tree=>nodes(list(tree),true).filter(n=>n.type==='div'&&n.props.className==='assignment-list-row').map(row=>nodes(row).find(n=>n.type==='button'));

function fixture(educationMode=true){
 let slots=[],cursor=0,effects=[],dirty=false;
 const local=new Map(),session=new Map(),calls=[];
 const storage=map=>({getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)});
 const hooks={
  useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],value=>{const next=typeof value==='function'?value(slots[i]):value;if(next!==slots[i]){slots[i]=next;dirty=true;}}];},
  useRef(initial){return hooks.useState(()=>({current:initial}))[0];},
  useMemo(compute){return compute();},
  useEffect(callback,deps){const i=cursor++,old=slots[i];if(!old||deps.some((v,n)=>!Object.is(v,old.deps[n]))){slots[i]={deps};effects.push(callback);}}
 };
 const module={exports:{}};
 runInNewContext(built.outputFiles[0].text,{module,exports:module.exports,console,requestAnimationFrame:callback=>{callback();return 1;},crypto:{randomUUID},structuredClone,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,localStorage:storage(local),sessionStorage:storage(session),require:name=>{
  if(name==='react')return hooks;
  if(name==='react/jsx-runtime')return{jsx:(type,props,key)=>({type,props,key}),jsxs:(type,props,key)=>({type,props,key}),Fragment:Symbol.for('fragment')};
  if(name==='fixture:edition')return{educationMode};
  if(name==='@mos/contracts')return{rpc:async(...args)=>{calls.push(args);throw Error('Unexpected engine call');}};
  throw Error('Unexpected import: '+name);
 }});
 function render(){for(let pass=0;pass<10;pass++){cursor=0;dirty=false;const tree=module.exports.default({project:null,runs:[],doctor:null,busy:false,onProject:async()=>{},onTool:()=>{},onView:()=>{},onGuide:()=>{}});const pending=effects;effects=[];pending.forEach(run=>run());if(!dirty)return tree;}throw Error('Unstable render');}
 return{render,local,calls};
}

test('Edu catalog shows six assignments, paginates all rows and hides record/ZIP fields until requested',()=>{
 const f=fixture();let tree=f.render();
 assert.equal(tree.props['data-page'],'browse');assert.equal(rowButtons(tree).length,6);
 assert.equal(field(tree,'실험 전 예측'),undefined);
 assert.equal(nodes(tree,true).filter(n=>n.type==='input'&&n.props.type==='checkbox').length,0);
 const first=text(rowButtons(tree)[0]);
 button(field(tree,'자료 페이지'),'다음').props.onClick();tree=f.render();assert.equal(rowButtons(tree).length,6);assert.notEqual(text(rowButtons(tree)[0]),first);
 field(tree,'과제·레퍼런스 검색').props.onChange({target:{value:'검색되지않는과제'}});tree=f.render();assert.equal(rowButtons(tree).length,0);assert.equal(field(tree,'자료 페이지'),undefined);
 field(tree,'과제·레퍼런스 검색').props.onChange({target:{value:''}});tree=f.render();assert.equal(text(rowButtons(tree)[0]),first);
 button(tree,'교수자·학생 자료 내려받기').props.onClick();tree=f.render();
 assert.equal(tree.props['data-page'],'package');assert.equal(nodes(tree,true).filter(n=>n.type==='input'&&n.props.type==='checkbox').length,6);
 assert.ok(button(tree,'전체 72개 ZIP'));assert.ok(button(tree,'선택 과제 ZIP'));assert.deepEqual(f.calls,[]);
});

test('selected task and student draft survive forward/back, save, and reopen without engine claims',()=>{
 const f=fixture();let tree=f.render();rowButtons(tree)[0].props.onClick();tree=f.render();
 assert.equal(tree.props['data-page'],'detail');assert.equal(list(tree),undefined);assert.equal(field(tree,'실험 전 예측'),undefined);
 const mounted=nodes(tree).find(n=>n.props?.className==='assignment-student');assert.ok(mounted);assert.equal(mounted.props.hidden,true);
 button(tree,'다음 · 내 예측과 결과 기록').props.onClick();tree=f.render();
 field(tree,'실험 전 예측').props.onChange({target:{value:'저항을 바꾸면 전류가 달라질 것 같다.'}});tree=f.render();
 button(tree,'← 실습으로').props.onClick();tree=f.render();assert.equal(tree.props['data-page'],'detail');
 assert.equal(nodes(tree).find(n=>n.props?.['aria-label']==='실험 전 예측').props.value,'저항을 바꾸면 전류가 달라질 것 같다.');
 button(tree,'다음 · 내 예측과 결과 기록').props.onClick();tree=f.render();assert.equal(field(tree,'실험 전 예측').props.value,'저항을 바꾸면 전류가 달라질 것 같다.');
 button(tree,'학생 기록 저장').props.onClick();tree=f.render();
 const saved=JSON.parse(f.local.get('resistor.edu.assignment-records.v1'));assert.equal(saved.length,1);assert.equal(saved[0].student.prediction,'저항을 바꾸면 전류가 달라질 것 같다.');assert.equal(saved[0].evidence,null);
 button(tree,'← 실습으로').props.onClick();tree=f.render();button(tree,'← 과제 선택').props.onClick();tree=f.render();
 button(tree,'저장 기록').props.onClick();tree=f.render();button(tree,'기록 다시 열기').props.onClick();tree=f.render();
 assert.equal(tree.props['data-page'],'record');assert.equal(field(tree,'실험 전 예측').props.value,'저항을 바꾸면 전류가 달라질 것 같다.');assert.deepEqual(f.calls,[]);
});

test('Industry retains full catalog and its side-by-side student controls',()=>{
 const f=fixture(false),tree=f.render();
 assert.equal(tree.props['data-page'],undefined);assert.equal(rowButtons(tree).length,72);
 assert.ok(field(tree,'실험 전 예측'));assert.equal(nodes(tree,true).filter(n=>n.type==='input'&&n.props.type==='checkbox').length,73);
 assert.equal(field(tree,'자료 페이지'),undefined);assert.deepEqual(f.calls,[]);
});


test('page navigation scrolls only its dialog and filter reset keeps typing focus',()=>{
 const f=fixture();let tree=f.render();
 const focus=[],container={scrollTop:140};
 const heading=nodes(tree).find(n=>n.type==='h3');
 heading.props.ref.current={focus:options=>focus.push(options),closest:selector=>{assert.match(selector,/\.modal/);return container;},scrollIntoView:()=>{throw Error('Must not scroll outer page');}};
 button(field(tree,'자료 페이지'),'다음').props.onClick();tree=f.render();
 assert.equal(focus.length,1);assert.equal(focus[0].preventScroll,true);assert.equal(container.scrollTop,0);
 container.scrollTop=90;
 field(tree,'과제·레퍼런스 검색').props.onChange({target:{value:'저항'}});tree=f.render();
 assert.equal(focus.length,1);assert.equal(container.scrollTop,90);
 field(tree,'과제·레퍼런스 검색').props.onChange({target:{value:''}});tree=f.render();
 rowButtons(tree)[0].props.onClick();tree=f.render();assert.equal(focus.length,2);assert.equal(container.scrollTop,0);
});

test('Edu reads a related reference inside the assignment and browses the reference catalog by title',()=>{
 const f=fixture();let tree=f.render();
 field(tree,'과제·레퍼런스 검색').props.onChange({target:{value:'분압비와 전류 비용'}});tree=f.render();
 rowButtons(tree)[0].props.onClick();tree=f.render();
 const related=nodes(tree,true).find(node=>node.props?.className==='assignment-related-readings');
 const readings=nodes(related,true).filter(node=>node.type==='details');
 assert.ok(readings.length>0);
 assert.ok(readings.every(item=>nodes(item,true).some(node=>node.type==='summary')&&nodes(item,true).some(node=>node.type?.name==='ReferenceContents')));
 assert.equal(nodes(related,true).filter(node=>node.type==='button').length,0);
 button(tree,'← 과제 선택').props.onClick();tree=f.render();
 assert.equal(field(tree,'과제·레퍼런스 검색').props.value,'분압비와 전류 비용');
 field(tree,'과제·레퍼런스 검색').props.onChange({target:{value:''}});tree=f.render();
 button(tree,'레퍼런스 40').props.onClick();tree=f.render();
 assert.equal(text(nodes(tree,true).find(node=>node.type==='h3')),'학생 레퍼런스');
 assert.equal(nodes(tree,true).filter(node=>node.props?.className==='assignment-reading').length,6);
 assert.deepEqual(f.calls,[]);
});
