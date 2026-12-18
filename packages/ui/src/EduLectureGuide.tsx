import {useCallback, useEffect, useRef, useState} from 'react';
import {
  courseLectures, lectureStorageKey, moveLecture, readLectureProgress, reviewLecture,
  type LectureProgress, type LectureTarget,
} from '../../education/src/course-lecture';
import EduDepthDialog from './EduDepthDialog';
import './edu-lecture-guide.css';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLaunch: (target: LectureTarget) => void;
  onPositionChange?: (progress: LectureProgress) => void;
  showDock: boolean;
};

const sections = [...new Set(courseLectures.map(lesson => lesson.section))];
const practiceLabels: Record<LectureTarget['activity'], string> = {
  home: '학습 홈 열기', updates: '버전·다운로드 열기', workbook: '워크북 열기',
  puzzles: '회로 퍼즐 열기', questions: '자율학습 열기', design: '설계 실습 열기',
};

function loadPosition() {
  try { return readLectureProgress(localStorage.getItem(lectureStorageKey)); }
  catch { return readLectureProgress(null); }
}

/** Position and optional self-review belong to this guide. Evidence belongs to the practice tool. */
export default function EduLectureGuide({open, onOpenChange, onLaunch, onPositionChange, showDock}: Props) {
  const [progress, setProgress] = useState(loadPosition);
  const [picking, setPicking] = useState(false);
  const [candidateId, setCandidateId] = useState(courseLectures[0].id);
  const [storageIssue, setStorageIssue] = useState(false);
  const wasOpen = useRef(false);
  const lessonIndex = courseLectures.findIndex(item => item.id === progress.lesson_id);
  const lesson = courseLectures[lessonIndex];
  const step = lesson.steps[progress.step];
  const first = progress.step === 0;
  const last = progress.step === lesson.steps.length - 1;
  const practical = !first && !last;
  const candidate = courseLectures.find(item => item.id === candidateId)!;

  const save = useCallback((next: LectureProgress) => {
    const position = {...next, updated_at: new Date().toISOString()};
    setProgress(position);
    try {
      localStorage.setItem(lectureStorageKey, JSON.stringify(position));
      setStorageIssue(false);
    } catch {
      setStorageIssue(true);
    }
    onPositionChange?.(position);
  }, [onPositionChange]);

  useEffect(() => {
    const receivePosition = (event: StorageEvent) => {
      if (event.key !== lectureStorageKey && event.key !== null) return;
      const position = readLectureProgress(event.key === null ? null : event.newValue);
      setProgress(position);
      setStorageIssue(false);
      onPositionChange?.(position);
    };
    window.addEventListener('storage', receivePosition);
    return () => window.removeEventListener('storage', receivePosition);
  }, [onPositionChange]);

  useEffect(() => {
    const opening = open && !wasOpen.current;
    wasOpen.current = open;
    if (opening) {
      setPicking(false);
      save({...progress, started: true});
    }
  }, [open, progress, save]);

  useEffect(() => {
    const reopen = (event: KeyboardEvent) => {
      if (!progress.started || open || event.repeat || event.isComposing || !event.altKey
        || event.ctrlKey || event.metaKey || event.shiftKey
        || !(event.code === 'KeyG' || event.key.toLowerCase() === 'g')) return;
      event.preventDefault();
      onOpenChange(true);
    };
    document.addEventListener('keydown', reopen);
    return () => document.removeEventListener('keydown', reopen);
  }, [progress.started, open, onOpenChange]);

  const changeStep = (offset: number) => save(moveLecture(progress, lesson.id, progress.step + offset));
  const launch = () => {
    onOpenChange(false);
    onLaunch(lesson.target);
  };
  const choose = () => {
    if (candidate.id !== lesson.id) save(moveLecture(progress, candidate.id));
    setPicking(false);
  };
  const openPicker = () => {
    setCandidateId(lesson.id);
    setPicking(true);
  };
  const exportProgress = () => {
    const file = new Blob([JSON.stringify({...progress, scope: 'reading_position_and_self_review_only'}, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Resistor-Edu-course-position.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  let footer;
  if (picking) {
    footer = <button type="button" className="button primary" onClick={choose}>{candidate.id === lesson.id ? '현재 강의로 돌아가기' : '선택한 강의 열기'}</button>;
  } else if (first) {
    footer = <button type="button" className="button primary" onClick={() => changeStep(1)}>첫 단계 보기 →</button>;
  } else if (practical) {
    footer = <>
      <button type="button" className="button edu-lecture-next" onClick={() => changeStep(1)}>{progress.step === lesson.steps.length - 2 ? '정리로' : '다음 단계'} →</button>
      <button type="button" className="button primary" onClick={launch}>{practiceLabels[lesson.target.activity]}</button>
    </>;
  } else if (lessonIndex < courseLectures.length - 1) {
    footer = <button type="button" className="button primary" onClick={() => save(moveLecture(progress, courseLectures[lessonIndex + 1].id))}>다음 강의 →</button>;
  } else {
    footer = <button type="button" className="button primary" onClick={() => onOpenChange(false)}>강의 안내 닫기</button>;
  }

  return <>
    {showDock && progress.started && !open && <aside className="edu-lecture-dock" aria-label="현재 따라가는 강의">
      <button type="button" onClick={() => onOpenChange(true)} aria-keyshortcuts="Alt+G">
        <span>{lesson.id} · {lesson.title}</span>
        <strong>설명 다시 보기 <kbd>Alt+G</kbd></strong>
      </button>
    </aside>}
    <EduDepthDialog open={open} hideLectureAction
      title={picking ? '강의 고르기' : lesson.title}
      subtitle={picking ? undefined : `${lesson.id} · ${lesson.section}`}
      step={picking ? undefined : {current: progress.step + 1, total: lesson.steps.length}}
      onClose={() => onOpenChange(false)}
      onBack={picking ? () => setPicking(false) : !first ? () => changeStep(-1) : undefined}
      footer={footer}>
      {picking ? <div className="edu-lecture-picker">
        <label>주제<select value={candidate.section} onChange={event => setCandidateId(courseLectures.find(item => item.section === event.target.value)!.id)}>
          {sections.map(section => <option key={section}>{section}</option>)}
        </select></label>
        <fieldset className="edu-lecture-options">
          <legend>강의 선택</legend>
          {courseLectures.filter(item => item.section === candidate.section).map(item =>
            <label key={item.id}><input type="radio" name="edu-lecture-pick" checked={item.id === candidate.id} onChange={() => setCandidateId(item.id)} />
              <span>{item.id}</span><b>{item.title}</b></label>)}
        </fieldset>
        <p className="edu-lecture-goal" aria-live="polite">{candidate.goal}</p>
      </div> : <section className="edu-lecture-step" key={lesson.id + '-' + progress.step}>
        <div className="edu-lecture-step-heading">
          <h3>{first ? '이번 강의의 목표' : last ? '실습 정리' : step.title}</h3>
          <button type="button" onClick={openPicker}>다른 강의</button>
        </div>
        <p className="edu-lecture-instruction">{step.body}</p>
        {(first || last) && <div className="edu-lecture-outcome"><span>내가 남길 기록</span><p>{lesson.deliverable}</p></div>}
        {practical && progress.step === lesson.steps.length - 2 && <p className="edu-lecture-observe">{step.observe}</p>}
        {last && <label className="edu-lecture-review"><input type="checkbox" checked={progress.reviewed[lesson.id] === true} onChange={event => save(reviewLecture(progress, event.target.checked))}/>
          <span>내 실습과 설명을 검토했습니다<small>학생 자기 점검 · 계산 및 엔진 실행 기록은 실습 화면에서 확인하세요.</small></span>
        </label>}
        <details className="edu-lecture-detail">
          <summary>강의 사용법과 위치 저장</summary>
          <p>실습 화면에서 <kbd>Alt+G</kbd>를 누르면 이 설명으로 돌아옵니다. 휴대 기기에서는 학습 홈의 강의 버튼이나 실습 상단의 강의 바를 누르세요.</p>
          <p>이 기기에는 읽던 위치와 자기 점검을 저장합니다. 계산 결과, 파형, 내 설명은 해당 실습에서 저장하세요.</p>
          <button type="button" onClick={exportProgress}>강의 위치 파일로 저장</button>
        </details>
      </section>}
      {storageIssue && <p role="alert" className="edu-lecture-error">기기에 강의 위치를 저장하지 못했습니다. ‘강의 사용법과 위치 저장’에서 파일로 보관하세요.</p>}
    </EduDepthDialog>
  </>;
}
