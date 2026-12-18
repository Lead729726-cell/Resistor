import test from 'node:test';
import assert from 'node:assert/strict';
import {puzzleRunStatus,type PuzzleRunStatusInput} from '../packages/ui/src/puzzle-run-status';
const run=(status:string,board_revision=4,id=status):PuzzleRunStatusInput=>({id,status,board_revision});
test('connection readiness never invents an actual run',()=>{
 assert.deepEqual(puzzleRunStatus([],4,true),{state:'not_run',label:'해석 미실행',badge:'연결 준비됨 · 해석 미실행',run_revision:null,run_id:null,current:false});
 assert.equal(puzzleRunStatus([],4,false).badge,'연결 필요 · 해석 미실행');
});
test('current actual simulation status replaces connection-only badge independently of check freshness',()=>{
 const expected={completed:'해석 완료',failed:'엔진 실패',unavailable:'해석 사용 불가',running:'해석 중',queued:'해석 대기',submitting:'엔진 요청 중',error:'데이터·실행 오류',canceled:'해석 취소됨'};
 for(const [status,label]of Object.entries(expected)){
  const result=puzzleRunStatus([run(status)],4,true);
  assert.equal(result.state,status);assert.equal(result.label,label);assert.equal(result.current,true);assert.match(result.badge,/현재 배치/);assert.doesNotMatch(result.badge,/미실행|PASS|퍼즐 조건 충족/);
 }
});
test('editing a board preserves historical results but makes current execution stale',()=>{
 for(const status of ['completed','failed','running','unavailable']){
  const trials=[run(status)],original=JSON.stringify(trials),result=puzzleRunStatus(trials,5,true);
  assert.equal(result.state,'stale');assert.equal(result.current,false);assert.equal(result.run_revision,4);assert.match(result.badge,/재해석 필요/);assert.match(result.label,/현재 배치 해석 미실행/);assert.equal(JSON.stringify(trials),original);
 }
});
test('latest attempt at the current revision wins over older successes and unrelated history',()=>{
 const trials=[run('completed',4,'before'),run('failed',4,'retry'),run('completed',3,'other-revision')];
 const result=puzzleRunStatus(trials,4,true);assert.equal(result.state,'failed');assert.equal(result.run_id,'retry');assert.equal(result.run_revision,4);
});
test('unrecognized engine status is unknown rather than a success',()=>{
 const result=puzzleRunStatus([run('new-status')],4,true);assert.equal(result.state,'unknown');assert.equal(result.label,'해석 상태 확인 필요');assert.doesNotMatch(result.badge,/완료|PASS/);
});
