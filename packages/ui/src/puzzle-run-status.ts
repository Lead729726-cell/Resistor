export type PuzzleRunStatusInput={id:string;board_revision:number;status:string};
const labels:Record<string,string>={not_run:'해석 미실행',submitting:'엔진 요청 중',queued:'해석 대기',running:'해석 중',completed:'해석 완료',failed:'엔진 실패',unavailable:'해석 사용 불가',error:'데이터·실행 오류',canceled:'해석 취소됨'};

/** Connection checks and actual engine runs are separate; old runs never verify a new board. */
export function puzzleRunStatus(trials:readonly PuzzleRunStatusInput[],revision:number,connected:boolean){
 const run=[...trials].reverse().find(item=>item.board_revision===revision);
 if(run){
  const known=Object.hasOwn(labels,run.status),state=known?run.status:'unknown',label=known?labels[run.status]:'해석 상태 확인 필요';
  return {state,label,badge:`현재 배치 · ${label}`,run_revision:run.board_revision,run_id:run.id,current:true};
 }
 const previous=trials.at(-1);
 if(previous)return {state:'stale',label:'현재 배치 해석 미실행',badge:'이전 배치 기록 · 재해석 필요',run_revision:previous.board_revision,run_id:previous.id,current:false};
 return {state:'not_run',label:'해석 미실행',badge:connected?'연결 준비됨 · 해석 미실행':'연결 필요 · 해석 미실행',run_revision:null,run_id:null,current:false};
}
