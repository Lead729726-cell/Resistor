import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {registerHooks} from 'node:module';
import {getPuzzle,assessPuzzle,type Placement} from '../packages/education/src/circuit-puzzles';
import type {Connections} from '../packages/education/src/dynamic-puzzles';
import {courseMissions,missionDraft} from '../packages/education/src/course-workbook';
import {courseBenchPreview} from '../packages/education/src/course-interactive';

// SSR verifies semantics; CSS has no execution or visual-layout role in these tests.
const cssHook=registerHooks({load(url,context,nextLoad){return url.endsWith('/puzzle-formula-visual.css')?{format:'module',source:'export {};',shortCircuit:true}:nextLoad(url,context);}});
const {default:PuzzleFormulaVisual}=await import('../packages/ui/src/PuzzleFormulaVisual');
cssHook.deregister();
function render(id:string,placements:Placement,connections:Connections={}){
 const puzzle=getPuzzle(id),assessment=assessPuzzle(puzzle,placements,connections),session={placements,connections,board_revision:7},original=JSON.stringify({puzzle,assessment,session});
 const html=renderToStaticMarkup(<PuzzleFormulaVisual puzzle={puzzle} session={session} assessment={assessment}/>);
 assert.equal(JSON.stringify({puzzle,assessment,session}),original,'display must not mutate placements, assessment or revision');
 assert.doesNotMatch(html,/NaN|Infinity/);
 return {html,assessment};
}
const rcPlacement={R1:'r1k',C1:'c1n'};
const rcConnections:Connections={R1:{'+':'IN','-':'OUT'},C1:{'+':'OUT','-':'GND'}};
const nmosPlacement={R1:'r10k',C1:'c100f',M1:'mn-small'};
const nmosConnections:Connections={R1:{'+':'VCC','-':'OUT'},C1:{'+':'OUT','-':'GND'},M1:{D:'OUT',G:'IN',S:'GND',B:'GND'}};

test('divider and series present the correct distinct equations for existing assessment values',()=>{
 const divider=render('half-voltage',{R1:'r1k-a',R2:'r1k-b'});
 assert.equal(divider.assessment.value,2.5);assert.equal(divider.assessment.current_A,.0025);
 assert.match(divider.html,/aria-label="Vout = Vin 곱하기 R2 나누기 R1 더하기 R2"/);
 const series=render('series-current',{R1:'r1k-a',R2:'r1k-b'});
 assert.equal(series.assessment.value,.0025);
 assert.match(series.html,/aria-label="I = Vin 나누기 R1 더하기 R2"/);
 assert.match(series.html,/1 kΩ/);
});
test('parallel and LED show their own equations and retain correct current and per-resistor power assessments',()=>{
 const parallel=render('parallel-resistance',{R1:'r1k-a',R2:'r2k'});
 assert.match(parallel.html,/aria-label="1 나누기 Req = 1 나누기 R1 더하기 1 나누기 R2"/);
 assert.equal(parallel.assessment.powers[0].watts,.025);assert.equal(parallel.assessment.powers[1].watts,.0125);
 const led=render('led-current',{R1:'r1k-a'});
 assert.match(led.html,/LED 순방향 전압 일정 가정/);
 assert.equal(led.assessment.value,.003);assert.equal(led.assessment.output_V,2);assert.ok(Math.abs(led.assessment.powers[0].watts-.009)<1e-12);
 assert.match(led.html,/실제 I–V/);
});
test('all static mission variants preserve scope and finite part quantities',()=>{
 for(const id of ['one-third','repair-divider','power-rating','thermal-trap']){
  const puzzle=getPuzzle(id),placements=id==='thermal-trap'?{R1:'r50-small',R2:'r50-a'}:id==='power-rating'?{R1:'r300',R2:'r100-small'}:{R1:'r2k',R2:'r1k-a'};
  const {html,assessment}=render(puzzle.id,placements);
  assert.match(html,/수식의 조건과 결과 출처/);assert.match(html,/DRC \/ LVS \/ PEX 결과가 아닙니다/);
  assert.equal(assessment.engine_verification,false);
  if(id==='thermal-trap'){assert.equal(assessment.powers[0].within_rating,false);assert.equal(assessment.status,'needs-change');}
 }
});
test('unsupported OPEN branch and incomplete placements produce no result assessment',()=>{
 for(const placements of [{},{R1:'r1k-a'},{R1:'r1k-a',R2:'r1k-b',X1:'r2k'}]){
  const {assessment}=render('half-voltage',placements);
  assert.equal(assessment.value,null);assert.equal(assessment.current_A,null);assert.equal(assessment.topology_complete,false);
 }
});
test('RC formula remains a hypothesis until pins are present and never pretends to run a simulator',()=>{
 const incomplete=render('rc-charge',rcPlacement);
 assert.match(incomplete.html,/기본 연결/);
 assert.equal(incomplete.assessment.value,null);assert.equal(incomplete.assessment.status,'incomplete');
 const complete=render('rc-charge',rcPlacement,rcConnections);
 assert.match(complete.html,/aria-label="타우 = R1 곱하기 C1; 이상 RC의 예측식"/);
 assert.match(complete.html,/1 nF/);assert.match(complete.html,/실행 전 확인/);
 assert.equal(complete.assessment.status,'ready-to-run');assert.equal(complete.assessment.value,null);assert.equal(complete.assessment.engine_verification,false);
 assert.doesNotMatch(complete.html,/class="pfv-result"|실제 노드 전압 파형|실제 단자 전류 파형/);
});
test('C across ideal input does not assert the OUT time constant tau=RC',()=>{
 const {html,assessment}=render('rc-charge',rcPlacement,{...rcConnections,C1:{'+':'IN','-':'GND'}});
 assert.equal(assessment.status,'ready-to-run');
 assert.match(html,/OUT의 시간 상수에 τ = RC를 적용하지 않습니다/);
 assert.doesNotMatch(html,/aria-label="타우 = R1 곱하기 C1/);
 assert.match(html,/커패시터 전류/);
 assert.equal(assessment.current_A,null);assert.equal(assessment.value,null);
});
test('NMOS shows model geometry and typed pins without inventing current or voltage',()=>{
 const {html,assessment}=render('nmos-switch',nmosPlacement,nmosConnections);
 assert.match(html,/100 fF/);assert.match(html,/0\.65 µm/);assert.match(html,/0\.15 µm/);
 assert.match(html,/G: IN/);assert.match(html,/드레인 전류 확인/);
 assert.match(html,/실행 전 확인/);assert.equal(assessment.value,null);assert.equal(assessment.output_V,null);assert.equal(assessment.current_A,null);
 const grounded=render('nmos-switch',nmosPlacement,{...nmosConnections,M1:{...nmosConnections.M1,G:'GND'}});
 assert.match(grounded.html,/G: GND/);assert.equal(grounded.assessment.status,'ready-to-run');assert.equal(grounded.assessment.engine_verification,false);
});
test('workbook divider retains zero and signed supply results without direction claims or recorded runs',()=>{
 const mission=courseMissions.find(item=>item.id==='divider')!,draft=missionDraft(mission);
 draft.inputs.vin='0';let preview=courseBenchPreview(mission,draft);assert.equal(preview.result?.primaryValue,0);assert.equal(preview.result?.secondary?.[0].value,0);
 draft.inputs.vin='-1.8';preview=courseBenchPreview(mission,draft);assert.equal(preview.result?.primaryValue,-.9);assert.equal(preview.result?.secondary?.[0].value,-.00009);assert.equal(draft.runs.length,0);
});
