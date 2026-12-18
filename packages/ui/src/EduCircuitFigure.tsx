import {useId, useState} from 'react';
import {getCalculator} from '../../calculators/src';
import {courseBenchValue} from '../../education/src/course-interactive';
import './edu-circuit-figure.css';

const divider = getCalculator('voltage-divider');
const vin = 1.8;
const r1 = 10_000;
const lowerResistors = [10_000, 20_000] as const;

/** A local, unloaded divider preview. It never writes to the learner's workbook. */
export default function EduCircuitFigure() {
  const groupId = useId();
  const [r2, setR2] = useState<number>(lowerResistors[0]);
  if (!divider) return null;

  const result = divider.calculate({vin, r1, r2});
  const voltage = `${result.primaryValue} ${result.primaryUnit}`;
  return (
    <figure className="edu-circuit-figure" aria-label="분압 미리보기">
      <figcaption>
        <strong>분압 미리보기</strong>
        <small>이상 저항 · 무부하</small>
      </figcaption>
      <svg className="edu-divider-drawing" viewBox="0 0 320 176" role="img"
        aria-label={`입력 ${vin} V에서 R1 ${courseBenchValue(r1, 'Ω')}, 출력 노드, R2 ${courseBenchValue(r2, 'Ω')}, 접지 순으로 연결된 전압 분배기`}>
        <g className="edu-divider-wire" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M23 67H69m54 0h37v25m0 42v14"/>
          <path d="M69 67l4-8 8 16 8-16 8 16 8-16 8 16 6-16 4 8"/>
          <path className="edu-divider-variable" d="M160 92l-7 4 14 6-14 6 14 6-14 6 14 6-7 4v4"/>
          <path d="M148 148h24m-20 5h16m-12 5h8"/>
          <path className="edu-divider-tap" d="M160 67h39"/>
          <circle cx="22" cy="67" r="4" fill="var(--canvas)"/>
          <circle className="edu-divider-junction" cx="160" cy="67" r="3"/>
          <circle className="edu-divider-tap" cx="201" cy="67" r="3" fill="var(--canvas)"/>
        </g>
        <g className="edu-divider-label">
          <text x="19" y="48">IN</text><text x="17" y="89">{vin} V</text>
          <text x="95" y="42" textAnchor="middle">R1</text>
          <text x="95" y="99" textAnchor="middle">{courseBenchValue(r1, 'Ω')}</text>
          <text x="181" y="116">R2</text><text x="181" y="134">{courseBenchValue(r2, 'Ω')}</text>
          <text x="138" y="157" textAnchor="end">GND</text>
          <text className="edu-divider-tap-label" x="221" y="48">OUT</text>
          <text className="edu-divider-reading" x="220" y="78">{voltage}</text>
        </g>
      </svg>
      <output className="edu-divider-announcement" aria-live="polite" aria-atomic="true">계산된 출력 전압 {voltage}</output>
      <fieldset className="edu-divider-controls" aria-labelledby={groupId}>
        <legend id={groupId}>R2 바꾸기</legend>
        <div>
          {lowerResistors.map(value => (
            <label key={value}>
              <input type="radio" name={groupId} value={value} checked={r2 === value} onChange={() => setR2(value)}/>
              <span>{courseBenchValue(value, 'Ω')}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </figure>
  );
}
