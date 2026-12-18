import {useEffect, useState} from 'react';
import StudyLeague from './StudyLeague';
import {PUBLIC_LEAGUE_CONFIG, validateLeagueConfiguration, type LeagueConfiguration} from './league-connection';
import {requireOnlineAccessFor} from '../../contracts/src/online-access';

export default function ConnectedStudyLeague({active=true}: {active?:boolean} = {}) {
  const [config, setConfig] = useState<LeagueConfiguration|null>(null);
  const [manual, setManual] = useState(false);
  const [state, setState] = useState<'checking'|'waiting'|'ready'|'error'>('checking');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [prompting, setPrompting] = useState(false);
  const checking = state === 'checking' || prompting;

  async function connect() {
    if (checking) return;
    setPrompting(true);
    try {
      await requireOnlineAccessFor('edu');
      setState('checking');
      setAttempt(value => value + 1);
    } catch (cause) {
      if ((cause as {code?:string}).code !== 'ONLINE_ACCESS_CANCELLED') {
        setError(cause instanceof Error ? cause.message : String(cause));
        setState('error');
      }
    } finally {
      setPrompting(false);
    }
  }

  useEffect(() => {
    if (!active || manual) return;
    const abort = new AbortController();
    setState('checking');
    setError('');
    void (async () => {
      try {
        await requireOnlineAccessFor('edu', {prompt:false});
        if (abort.signal.aborted) return;
        const res = await fetch(PUBLIC_LEAGUE_CONFIG, {credentials:'omit', cache:'no-store', signal:AbortSignal.any([abort.signal, AbortSignal.timeout(10000)])});
        if (!res.ok) throw Error('공용 리그 설정 서버 응답 ' + res.status);
        const text = await res.text();
        if (text.length > 16000) throw Error('리그 설정 크기를 확인할 수 없습니다.');
        const next = validateLeagueConfiguration(JSON.parse(text));
        if (!abort.signal.aborted) {
          setConfig(next);
          setState('ready');
        }
      } catch (cause) {
        if (abort.signal.aborted) return;
        if ((cause as {code?:string}).code === 'ONLINE_AGE_CONFIRMATION_REQUIRED') {
          setConfig(null);
          setState('waiting');
        } else {
          setState('error');
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      }
    })();
    return () => abort.abort();
  }, [attempt, manual, active]);

  return <section className="edu-league-connection">
    {manual ? <StudyLeague active={active}/> : config ? <>
      {error && <p role="alert">기존 서버 주소를 사용 중입니다. 주소 갱신 실패 · {error}</p>}
      <StudyLeague active={active} key={config.endpoint} initialEndpoint={config.endpoint} preferInitialEndpoint identityNamespace={config.identity_namespace} temporaryOrigin={config.availability==='operator-pc-and-tunnel-required'}/>
    </> : <div className="self-study league-welcome">
      <h2>오늘의 공부 리그</h2>
      <p>오늘의 문제와 순위를 확인하세요. 10분 타이머는 참가 버튼을 누를 때 시작합니다.</p>
      {error && <p role="alert">{error}</p>}
      {state === 'checking' ? <p role="status">공용 리그 주소를 확인하고 있습니다…</p> :
        <button className="button primary" disabled={checking} onClick={() => void connect()}>{prompting?'확인 중…':error?'공용 연결 다시 확인':'리그 연결'}</button>}
    </div>}
    <details className="league-connection-options"><summary>리그 서버 선택 · {manual?'직접 연결':'공식 공용 리그'}</summary>
      <nav aria-label="리그 연결 방식">
        <button className="button small" aria-pressed={!manual} onClick={() => setManual(false)}>공식 공용 리그</button>
        <button className="button small" aria-pressed={manual} onClick={() => setManual(true)}>내 서버에 직접 연결</button>
        {!manual && config && <button className="button small" disabled={checking} onClick={() => void connect()}>{checking?'주소 확인 중…':'공용 서버 주소 새로고침'}</button>}
      </nav>
    </details>
  </section>;
}
