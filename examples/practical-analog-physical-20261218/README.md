# SKY130A 아날로그 매크로 3종

세 회로를 각각 **300 × 300 µm** 안에 배치하고 배선했다. 가장자리에는 10 µm 이상 여유를 뒀다. 아래 그림은 납품 GDS에서 읽은 동일 축척의 마스크다. 흰 점은 외부 핀이다. 큰 민트색 면은 MIM 커패시터이며, 그림에서는 비아 컷을 생략했다.

![세 블록의 동일 축척 GDS](layouts.png)

| Resistor 프로젝트 | 배선 포함 크기 (µm) | 소자 수 | DRC 위반 | LVS | PEX 네트 | 배선 R / 양의 C |
|---|---:|---:|---:|---|---:|---:|
| [센서 전류 TIA](sensor_current_tia.register.zip) | 273.21 × 260.86 | 70 | 0 | 고유 일치 | 40/40 | 30,513 / 223 |
| [ADC Track/Hold](adc_track_hold.register.zip) | 235.99 × 213.41 | 56 | 0 | 고유 일치 | 22/22 | 13,032 / 169 |
| [히스테리시스 비교기](sensor_schmitt.register.zip) | 272.67 × 226.45 | 67 | 0 | 고유 일치 | 44/44 | 33,151 / 220 |

### 설계를 열려면

이 브랜치의 Resistor Indust에서 위 `.register.zip` 하나를 새 프로젝트로 가져온다. 기존 설계는 유지되고, 가져온 설계의 실행 이력은 비어 있다. 직접 생성할 때는 **실용 아날로그 블록 · 물리 설계**에서 회로를 고른다. DRC, LVS, PEX를 실행한 후 시뮬레이션에서 배선 후 해석을 선택한다. 회로 또는 도형을 편집하면 다시 검증한다. 원래의 편집 가능한 [계층 회로도](../practical-analog-20261112/README.md)는 별도 보존했다.

| 파일 | 내용 |
|---|---|
| [설계 및 검증 원본](evidence.zip) | `physical/<셀 이름>/`의 GDSII, OASIS, 프로젝트, 기준·추출 SPICE, DRC 마커와 LVS 로그, PEX, 엔진 실행 기록. `sim/<셀 이름>/`의 조건별 테스트벤치와 원시 파형 58개 |
| [앱에서 재실행한 기록](app-replay.zip) | 각 셀의 `app-replay/`에 추가 추출 회로, 전류, 노드 전압, 출력, 수치 판정 및 실행 로그 |
| [측정값 CSV](measurements.csv) · [조건별 JSON](measurements.json) | SI 단위의 배선 전후 측정값과 변화량, 재실행 비교 |
| [물리 검토 결과](audit.json) · [파일 체크섬](sha256.json) | GDS와 OASIS, 핀, 소자, 검증 입력, RC 연결 및 용량 대조 |
| [배치도 PDF](layouts.pdf) · [파형 PDF](pre-post-waveforms.pdf) | 확대해서 볼 수 있는 도면과 그래프 |

### 배선이 신호에 준 영향

배선 전후 모두 같은 크기의 SKY130 MOS, 정밀 폴리 저항과 MIM 커패시터를 사용했다. 배선 전은 물리 소자 기준 회로다. 배선 후는 Magic이 추출한 소자와 RC 전체를 축소 없이 ngspice에 넣었다. TT, 1.8 V, 27 °C, 출력 부하 100 fF에서 다음 결과를 얻었다.

| 지표 | 배선 전 | 배선 후 |
|---|---:|---:|
| TIA의 1 µA 계단 입력 정착 이득 | −199.963 kV/A | −201.083 kV/A |
| TIA의 첫 반전력 주파수 | 478.328 kHz | 458.267 kHz |
| Track/Hold 최대 획득 오차 | 0.440 mV | 0.419 mV |
| Track/Hold 최대 유지 오차 | 0.752 mV | 1.177 mV |
| 비교기 상승 / 하강 문턱 | 987.559 / 808.982 mV | 987.870 / 808.994 mV |
| 비교기 히스테리시스 폭 | 178.577 mV | 178.877 mV |

![기준 회로와 실제 배선 후 회로 비교](pre-post-waveforms.png)

**TIA**에서 1 µA가 유입되면 출력은 공통 모드 기준으로 약 201 mV 내려간다. 200 kΩ 피드백에는 온도계수가 서로 다른 폭 1.41 µm의 xhigh 2개와 high 20개를 직렬로 연결했다. 대역폭은 10 Hz 이득의 1/√2가 되는 첫 점을 로그 축에서 보간했다. 네 조건 중 낮은 대역폭은 FF의 439.623 kHz, 최대 저주파 이득 크기 오차는 1.762%였다. 5 pF 센서 입력 용량은 시험 부하다.

**Track/Hold**는 10 kHz로 10 pF 저장 노드를 제어한다. 세 주기에서 획득 및 유지 오차의 한도는 각각 5 mV다. 입력이 바뀐 뒤에도 저장값을 유지하는지 검사했다. 최악의 유지 오차는 SS, 1.6 V, 85 °C에서 1.426 mV였다. TT에서 출력 부하를 2 pF로 바꾸면 1.177 mV였다. HOLD와 VCM 사이의 1 GΩ은 외부 누설 시험 모델이다. 센서 및 누설 시험 부하는 양쪽 테스트벤치에만 존재하며 DUT의 LVS 대상에서 제외했다.

**비교기**는 입력을 올리고 내리면서 출력이 VDD/2를 지나는 순간의 입력 전압을 측정했다. 각 램프에서 한 번씩 전환했고 네 조건의 폭은 159.703–179.323 mV였다. 램프 속도와 전파 지연이 반영된 동적 문턱이다.

### 무엇을 확인했나

* Magic 8.3.582의 SKY130A `drc(full)`, Netgen 1.5.313의 해당 PDK 설정, KLayout 0.30.5, ngspice 42를 사용했다. open_pdks 기준 커밋은 `d400e26845538beaeb7cc5fdb9bfc06c30ea27cb`다. 셀별 DRC·LVS·PEX의 GDS SHA-256이 일치한다. 추출한 소자 크기, 핀 및 네트 연결을 별도로 대조했다.
* 배선 저항은 구간별로, 결합 및 대지 용량은 네트별로 추출했다. 중간 .sim에는 용량을 넘기지 않고 최종 .ext에서 한 번만 읽었다. 같은 GDS에서 별도로 추출한 용량과 모든 네트 쌍의 합이 일치했다. Magic이 적은 0 F 항목 14/9/23개를 보존했다. 원본 C 행 수는 각각 237/178/243개다. `**FLOATING` 주석이 붙은 C 단자는 모두 저항망을 통해 실제 단자에 연결됨을 확인했다.
* TT 1.8 V 27 °C, SS 1.6 V 85 °C, FF 1.8 V −40 °C, SS 1.62 V 125 °C에서 OP와 과도 해석을 수행했다. TIA는 AC를 추가했고 Track/Hold는 TT 2 pF 시험을 추가했다. 배선 전후 29쌍, 총 58회와 판정 302개가 통과했다. 측정값 194개를 파형 173,003행에서 독립적으로 재계산했다. ngspice가 사용하지 않는 PDK 모델 `res_generic_po`의 중복 정의를 무시했다는 경고가 각 로그에 한 번 기록됐다.
* 별도 앱 엔진 검증에서는 프로젝트를 새로 가져와 TT 과도 해석을 다시 수행했다. OASIS와 GDS는 원본과 바이트 단위로 일치했다. Magic 재추출의 내부 노드 번호와 R 분할은 달라질 수 있다. 이 실행에서는 Track/Hold의 R 수가 13,032개에서 13,022개로 달라졌다. 세 회로 모두 단자 연결과 네트별 용량이 일치했다. 앱은 관측하지 않는 저항 전용 노드를 소거하고 전류 프로브를 추가했다. 각 회로는 5/5, 15/15, 6/6 기준을 통과했다.
* 재실행과 원본 사이에 비교기 하강 문턱이 약 0.110 mV 달랐다. 이 램프에서 약 16 ns에 해당한다. 전환 순간에는 10 ns 간격으로 보간한 두 출력의 차이가 최대 1.375 V였다. 두 실행의 순간 파형을 동일하다고 가정하면 안 된다. 정밀 지연 검토에는 더 작은 시간 간격과 추출 민감도 검증이 필요하다.

**적용 범위**는 공개 PDK 매크로 단위 검증이다. MOS 조건은 위 네 조합이고 저항·커패시터 공정은 typical이다. 세 매크로를 서로 연결한 전체 칩, 패드와 ESD, 밀도 충전, 전자이동, 전원 무결성, 잡음, 위상여유, 통계적 불일치·수율, 제조사 승인 deck 및 실리콘 실측은 포함하지 않았다.

### 결과 재검산과 새 검증

두 ZIP을 같은 빈 디렉터리에 풀면 `physical`과 `sim`이 생긴다. 저장소 루트에서 다음 명령으로 원시 파형을 재검산할 수 있다. Python과 NumPy만 필요하다. 아래에서 `data`는 압축을 푼 디렉터리다.

```sh
python scripts/practical-postsim-verify.py data/sim --physical data/physical
```

새로 설계부터 실행하려면 기존 Resistor Indust의 Linux 또는 WSL 네이티브 엔진에서 실행한다. Magic, Netgen, ngspice가 PATH에 있고 `PDK_ROOT/sky130A`가 필요하다. 엔진 Python에 KLayout, Matplotlib, NumPy를 준비하고 아래 출력 폴더는 새 경로를 사용한다. 보관한 로그와 테스트벤치에 당시 절대 경로가 포함되므로 재실행할 때는 스크립트로 다시 생성한다. `adapter-snapshots`에는 당시의 물리 검증과 가져오기 검증 사이에 달라진 코드, 줄바꿈을 포함한 원본 해시 대조용 파일이 있다.

```sh
set -eu
export PYTHONPATH="$PWD/workers/eda"
physical=.runtime/new-analog
sim=.runtime/new-sim
python scripts/practical-layout-lab.py --out "$physical"
python scripts/practical-layout-review.py "$physical" --cap-only --magic "$(command -v magic)" --pdk "$PDK_ROOT/sky130A"
for cell in sensor_current_tia adc_track_hold sensor_schmitt
do
  python scripts/practical-postsim.py --kind "$cell" --pre "$physical/$cell/reference.spice" \
    --pex "$physical/$cell/pex.spice" --out "$sim/$cell"
done
python scripts/practical-postsim-plots.py "$sim"
python scripts/practical-postsim-verify.py "$sim" --physical "$physical"
python scripts/practical-layout-lab.py --out "$physical" --replay
```
