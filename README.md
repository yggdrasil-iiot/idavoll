# Idavoll

공장 3D 장면(OpenUSD `.usda`)의 설비가 Bifrost에서 승인된 정의와 맞는지 웹 브라우저에서 보여 주는 뷰어입니다. 어긋난 설비만 다른 색으로 표시합니다.

이름은 북유럽 신화에서 신들이 대장간을 세우고 도구를 만든 들판인 Idavoll에서 따왔습니다.

## 동작 방식

판정은 검사기(`checker/`)가 수행하고 `usd-binding-report.json`을 생성합니다. 뷰어(`src/`)는 장면 파일과 이 판정 파일만 읽습니다. 검사기는 Bifrost가 발행한 파일을 읽으며 Bifrost와 코드를 공유하지 않습니다.

장면은 three.js의 `USDLoader`로 엽니다. 판정된 프림은 판정 파일에 적힌 USD 프림 경로로 찾습니다. 일치하거나 비교할 정의가 없는 설비는 장면의 원래 재질을 그대로 유지합니다. 나머지 설비에만 색을 입히며, 기존 텍스처와 거칠기는 그대로 남깁니다. 선택한 설비에는 외곽선을 표시합니다.

| 이름표 | 3D 화면의 설비 | 뜻 |
| --- | --- | --- |
| 파란 테두리 | 원래 재질 | 일치 |
| 주황 | 주황 | 정의가 바뀌었거나, 승인된 프림이 아니거나, 장면에 없거나 둘 이상 있거나, 등록되지 않은 설비 |
| 보라 테두리 | 보라 | 확인 불가 |
| 색 없음 | 원래 재질 | 비교할 정의가 없음 |

검사를 통과했더라도 판정된 프림 가운데 일부를 화면에 그리지 못한 경우 제목에 "표시 미완료"라고 표시합니다.

다음 세 가지 경우에는 판정 결과를 그리지 않고 장면만 보여 줍니다.

- 연 장면의 SHA-256 해시가 판정 파일에 적힌 값과 다를 때
- 판정 파일에 적힌 레지스트리 헤드의 신뢰 기간이 지났을 때
- 검사기가 장면을 판정하지 못했을 때

## 검사기

검사기는 `.usda` 장면이 Bifrost의 현재 릴리스가 승인한 내용과 맞는지 두 가지를 확인합니다. 첫째, 프림과 설비의 대응이 승인된 대응표(`scene-binding`, 매핑 계약 2.30.0)와 정확히 같은지 봅니다. 둘째, 장면 작성 기준 릴리스 이후로 설비에 연결된 의미 정의가 바뀌었는지 확인합니다.

설비 프림에는 `yggdrasil:equipmentInstanceId` 속성 하나를 적습니다. 기본 프림에는 규칙 버전, 스트림, 장면 id(`yggdrasil:sceneId`), 설비 계층을 적습니다. 작성 기준 릴리스의 `id`, `version`, `sha256`도 함께 적습니다.

검사 시 Bifrost 코드는 쓰지 않고 발행된 파일만 읽어 SHA-256을 다시 계산합니다. 입력으로는 서브레이어, 참조, 페이로드, 변형이 없는 단일 `.usda` 파일만 받습니다. 식별자의 누락, 중복, 미등록도 함께 보고하며, 필수 설비 목록은 장면이 아니라 현재 릴리스와 `--scope-root` 인자에서 뽑습니다.

검사 결과는 `usd-binding-report.json`에 씁니다. 종료 코드는 일치할 때 `0`, 불일치할 때 `1`, 확인할 수 없을 때 `2`를 반환합니다.

```bash
python -m pip install -e './checker'
python -m checker.check_binding scene.usda --registry REGISTRY \
  --stream line2 --scene-id line2-cell --scope-root line2 \
  --head-trust head-trust.json --trusted-heads trusted-heads.json --out usd-binding-report.json
```

비교를 시작하기 전에 검사기는 레지스트리의 현재 헤드를 신뢰할 수 있는지 확인합니다(`checker/bifrost_head.py`). 게시자와 승인자 두 사람이 서로 다른 키로 만든 Ed25519 서명을 검증합니다. 서명된 내용이 바로 이 헤드 파일과 해당 릴리스를 가리키는지도 확인합니다. 또한 헤드 버전이 이전에 신뢰한 버전보다 낮지 않은지, 만료 시각이 지나지 않았는지 점검합니다. 이 가운데 하나라도 통과하지 못하면 설비를 판정하지 않고 종료 코드 `2`를 반환합니다.

키와 서명자 정보는 운영자가 작성한 신뢰 파일(`--head-trust`)에서 읽습니다. 레지스트리 안의 `identity/`는 읽지 않습니다. 레지스트리의 헤드를 바꿀 수 있는 사람이라면 그 안의 키도 바꿀 수 있기 때문입니다. `authorizedKeys`는 신뢰 파일 위치를 기준으로 한 상대 경로이며, 운영자가 따로 보관한 키 목록 파일을 가리킵니다. 지금까지 신뢰한 가장 높은 버전은 상태 파일(`--trusted-heads`)에 기록합니다. 검사기가 이 파일을 직접 만들고 갱신하며, 처음 실행할 때는 그때 확인한 버전부터 시작합니다.

```json
{
  "authorizedKeys": "authorized-keys.jsonl",
  "streams": {
    "line2": { "publishers": ["proposer"], "approvers": ["approver"] }
  }
}
```

유효한 설비 id 두 개를 맞바꾼 장면은 불일치로 보고합니다. 두 프림이 각각 어느 설비로 승인됐는지 함께 적습니다. 어느 스트림의 어느 장면을 검사할지는 실행하는 사람이 `--stream`과 `--scene-id`로 정합니다. 장면에 적힌 값이 다르면 불일치로 처리합니다. 장면이 자기에게 유리한 표를 고를 수 없습니다.

대응표는 신뢰를 확인한 현재 릴리스에서만 읽습니다. 표가 없으면 종료 코드 `2`를 반환합니다. 대응표가 승인하는 것은 프림 경로입니다. 프림의 모양과 위치는 검사하지 않습니다.

검사기의 규칙 버전은 2.1.0이며, 장면에 적힌 규칙 버전은 2.0.0과 2.1.0을 모두 읽습니다. 도장 차체 보관 구역의 레인과 리프트처럼 대상 인스턴스(target instance)가 없는 설비도 승인된 대응표에 있으면 판정합니다. 대응표에는 승인된 범위(`scopeRoot`)가 있으며, 실행 인자 `--scope-root`가 이 범위를 벗어나면 불일치로 처리합니다.

### 합성 장면 검사

결속 레이어는 `public/examples/line2.usda`(조립 라인, 설비 5개)와 `public/examples/pbs.usda`(도장 차체 보관 구역, 설비 6개) 두 개이며, 결속 검사기는 레이어를 하나씩 판정합니다. 화면에 나오는 것은 여러 레이어를 합친 장면과 거기서 만든 GLB입니다. `checker/check_composition.py`는 이 둘이 판정한 레이어와 같은지 확인합니다(규칙 `usd-composition` 1.0.0).

합친 장면에서는 장면 값, 설비 ID가 붙은 프림의 집합과 ID, 위치, 보이는지 여부, 시간에 따라 바뀌는지 여부, 단위와 위쪽 축, 참조·페이로드·변형으로 끼어든 값을 확인합니다. GLB에서는 설비마다 노드가 정확히 하나인지, 같은 위치인지, 그릴 메시가 있는지 확인하며 `hall.json`의 해시와 설비 목록도 대조합니다. 형상의 모양은 검사하지 않습니다.

레이어마다 결속 판정 파일을 함께 입력받으며, 일치 판정이 아니거나 다른 파일을 판정한 것이면 거절합니다. 종료 코드는 결속 검사기와 같습니다(`0` 일치, `1` 불일치, `2` 확인 불가).

```bash
python -m checker.check_composition --stage scene/hall/root.usda \
  --index public/hall/hall.json --glb public/hall/hall.glb \
  --binding line2-cell public/examples/line2.usda public/examples/store-line2-cell.json \
  --binding pbs-exit public/examples/pbs.usda public/examples/store-pbs-exit.json
```

## 뷰어 실행

Node.js 24 이상이 필요합니다.

```bash
npm ci
npm run dev
```

테스트와 빌드는 다음 명령으로 실행합니다.

```bash
npm test
npm run build
python -m pip install -e './checker[dev]'
python -m pytest checker scene replay -q
```

첫 화면에는 예제가 표시됩니다. 다른 파일을 보려면 `.usda` 파일과 판정 파일(`.json`)을 함께 선택하거나 페이지에 끌어다 놓습니다. 파일은 브라우저 안에서만 처리하며 외부로 전송하지 않습니다.

## 품질 문제 되감기

라인 위 차량의 이동과 품질 사건은 `public/replay/line2.jsonl`의 기록을 30배 속도로 재생합니다. Forseti(`yggdrasil-iiot/forseti`)의 합성 시나리오 `stage2`를 실행해 얻은 방문 기록, 사건 개정, 영향 판정을 CloudEvents 1.0 형식의 이벤트 76개로 옮겼습니다.

어떤 차량이 영향 후보인지는 Forseti가 판정하며, 뷰어는 이 판정을 읽어 화면에 보여 줍니다. 사건 목록에서 차량을 누르면 해당 공구를 쓰는 스테이션에 차량이 있던 시각으로 되감습니다.

### 기록 구조와 보기 방식

각 이벤트에는 일어난 시각(`time`), 도착한 시각(`knownat`), 원본 파일과 줄 번호(`sourcefile`, `sourceline`)가 들어 있습니다. 원본 파일은 `replay/sources`에 있습니다.

보기 방식은 두 가지입니다.

- **사후 분석**: 모든 기록이 도착한 뒤의 판정을 보여 줍니다. 두 스테이션 사이의 차량은 위치를 추정해 `위치 추정`으로 표시합니다.
- **당시 관측**: 그 시각까지 도착한 기록만 보여 줍니다. 스테이션 사이의 차량은 그리지 않습니다.

### 재생 파일 다시 만들기

재생 파일은 다음 명령으로 다시 만듭니다.

```bash
python -m replay.build
```

Forseti 기록부터 새로 가져올 때는 아래 명령을 먼저 실행합니다. 녹화가 Forseti의 시나리오 잠금 파일과 다르면 실행을 멈춥니다.

```bash
python -m replay.collect 녹화폴더 실행결과폴더 잠금파일
python -m replay.build
```

## 작업지시에 없는 명령 차단

체결기 nutrunner1에 보낸 명령 세 개를 재생합니다. 스테이션 1에 선 차량은 SUV이며, 작업지시의 체결 프로그램은 TP-17입니다.

- 첫 명령은 작업지시 없이 TP-17을 고릅니다. 쓰기 경계에서 거절됩니다.
- 둘째 명령은 실제 작업 허가를 붙였지만 세단용 프로그램 TP-10을 고릅니다. 작업지시와 다른 프로그램이라 거절됩니다. Sindri도 이 명령에는 서명하지 않았습니다.
- 셋째 명령은 작업지시대로 TP-17을 고릅니다. 명령이 적용됩니다.

이 기록은 yggdrasil-integration의 E15 게이트에서 나왔습니다. Bifrost의 Heimdall, OPC UA 시뮬레이터, Sindri를 함께 실행해 남긴 결과입니다.

`replay/sources-command`에는 Heimdall 명령 원장, Sindri의 점유·작업 허가·계보 파일, 서명된 명령 세 개가 있습니다. 체결기에서 1초마다 읽은 값, 단계 시각, 사용 버전도 함께 들어 있습니다. `recording.json`에는 각 파일의 SHA-256 해시가 있습니다. 차종은 Sindri 계보 파일에서 읽습니다.

화면에는 스테이션 1 뒤 제어반에서 쓰기 경계 틀을 지나 체결기로 이어지는 경로가 보입니다. 명령은 Heimdall 응답이 올 때까지 쓰기 경계에서 기다립니다. 거절된 명령은 사유와 함께 그 자리에 남고, 적용된 명령은 체결기로 넘어갑니다. 보낸 시각과 응답 시각은 기록이며, 경로의 모양과 구간마다 걸리는 0.8초는 보기용입니다. 뷰어는 원장에 적힌 결과와 사유를 그대로 보여 주며, 한국어 문구가 없는 사유 코드는 원문으로 표시합니다. 패널에는 체결기의 동작 여부, 토크, 선택된 체결 프로그램, 선택 횟수가 나옵니다. 각 명령의 전송 시각, 서명자, 작업지시, 사유, 원장 줄 번호도 확인할 수 있습니다. 재생은 실제 속도로 30초 동안 진행되며, 그 시점까지 도착한 기록만 보여 줍니다. 화면 아래 `쓰기 경계`를 누르면 이 자리로 시점이 옮겨집니다.

재생 파일은 아래 명령으로 다시 만듭니다. 보고서 폴더를 넣으면 통과한 E15 보고서를 `replay/sources-command`에 복사하고 `public/replay/command.jsonl`과 `command.manifest.json`을 생성합니다. 폴더를 생략하면 보관된 파일을 그대로 씁니다. 파일 내용이 `recording.json`과 다르면 실행을 멈춥니다.

```bash
python -m replay.command 보고서폴더
```

### 영상 만들기

`video/record.py`는 실행 중인 뷰어에서 위 명령 예제의 영상을 만듭니다. 도입부 3초, 실제 속도의 본편, 마무리 3초로 이어집니다. 전체 길이는 기록의 길이를 따르며, 지금 기록으로는 36초입니다.

Chrome과 파이썬 패키지 `playwright`, `imageio-ffmpeg`가 필요합니다. 결과 MP4 파일은 저장소에 두지 않습니다.

```bash
npm run dev -- --port 5178
python video/record.py http://localhost:5178 결과.mp4
```

스크립트가 페이지 시계를 한 프레임씩 넘기므로 어떤 컴퓨터에서도 프레임이 빠지지 않습니다. 브라우저 프로세스 4개가 프레임(1920x1080, 초당 30프레임, H.264, 무음)을 나누어 처리합니다. 자막 시점, 체결 프로그램 이름, 작업지시, 제품 커밋은 `public/replay/command.jsonl`과 `command.manifest.json`에서 가져옵니다. `--frames N ...` 옵션을 주면 지정한 프레임만 출력 폴더에 이미지로 저장합니다.

## 도장 차체 보관장에서 조립 라인까지

도장을 마친 차체 여덟 대가 보관 레인에서 이송 대차와 리프트를 거쳐 조립 라인으로 갑니다. 세단 네 대와 SUV 네 대이며, 색은 빨강·흰색·파랑입니다. 들어온 순서와 조립 순서가 다릅니다.

이 기록은 yggdrasil-integration의 E18 게이트에서 나왔습니다. resequence-twin-lab이 레인과 리프트의 도착·출발을 기록했습니다. Sindri는 차종, 도장색, 스테이션 방문을 기록했습니다.

이 예제는 두 결속 레이어의 판정 파일을 함께 읽어 설비 11개를 한 목록으로 보여 줍니다. 두 레이어 가운데 나쁜 판정이 제목이 됩니다. 기록에 적힌 릴리스는 두 판정 파일의 현재 릴리스와 같습니다.

기록에는 차체가 어느 레인에 있었는지만 있고 레인 안의 자리는 없습니다. 뷰어는 들어온 순서로 자리를 정합니다. 앞차가 나가면 뒤차를 한 칸씩 당깁니다. 레인에서 리프트로 가는 길, 리프트가 오르내리는 움직임, 이송 대차는 보기용입니다. 도착과 출발 시각은 기록 그대로입니다.

재생 속도는 15배입니다. 패널에는 조립 순서대로 차종, 색, 현재 위치가 나옵니다. 레인에는 기록에 있는 차체만 그립니다. 다른 예제에서는 레인에 고정된 차체를 그립니다. SUV 모델은 SUV가 나오는 예제에서만 첫 화면을 그린 뒤에 내려받습니다.

재생 파일은 아래 명령으로 다시 만듭니다. 보고서 폴더를 넣으면 통과한 E18 보고서를 `replay/sources-store`에 복사합니다. 폴더를 생략하면 보관된 파일을 씁니다.

```bash
python -m replay.store 보고서폴더
```

## 3D 장면 만들기

예제 화면은 `scene/hall/root.usda`에서 내보낸 `public/hall/hall.glb`를 그립니다. `root.usda`는 결속 레이어 `public/examples/line2.usda`와 `public/examples/pbs.usda` 위에 형상 레이어를 얹은 장면입니다.

검사기는 결속 레이어만 판정합니다. 화면에 보이는 형상은 판정 대상이 아닙니다.

내보내기 도구는 합성한 장면과 결속 레이어를 비교합니다. 설비 ID, 위치, 릴리스 값이 다르거나 결속된 설비 프림에 그릴 형상이 없으면 작업을 중단합니다.

뷰어는 결속 레이어와 GLB의 SHA-256 값이 `public/hall/hall.json`과 같을 때만 GLB를 그립니다.

GLB 파일은 저장소에 넣지 않습니다. 뷰어를 처음 실행하기 전과 레이어를 바꾼 뒤에 아래 명령으로 만듭니다.

```bash
python -m pip install -e './checker[dev]'
python -m scene.export
```

`public/hall/hall.json`은 저장소에 넣습니다. 다시 만든 결과와 다르면 테스트가 실패합니다.

## 외부 모델

차체는 두 모델을 고쳐 씁니다. 세단은 Daniel Zhabotinsky의 [City Compact '95](https://sketchfab.com/3d-models/122a22d210234596ad23623588d0d166), SUV는 MMC Works의 [MMC Generic Small SUV Car](https://sketchfab.com/3d-models/mmc-generic-small-suv-car-5db696c6ed5d4bdc87905c1040fa072a)입니다. 두 모델 모두 라이선스는 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)입니다.

세단은 배지와 번호판을 지우고 조립 상태 네 가지로 나눴습니다. SUV는 `scene/slim.py`로 보이지 않는 부품을 빼고 그림을 줄인 사본을 이 저장소의 릴리스에 두었고, 조립 상태로 나눴습니다. 두 모델 모두 색을 바꿔 쓸 수 있게 차체 도장을 흰색으로 바꿨습니다. 나머지 건물과 설비 형상은 이 저장소의 코드로 만듭니다.

모델 파일은 저장소에 넣지 않습니다. `python -m scene.export`를 실행하면 정해진 주소에서 파일을 내려받습니다. 내려받은 파일의 SHA-256 값이 `scene/assets.json`과 다르면 실행을 멈춥니다.

외부 모델을 추가할 때는 `scene/assets.json`에 출처, 저자, 라이선스, 해시, 변경 내용을 적어야 합니다. 하나라도 빠지면 테스트가 실패합니다.

## 예제

`public/examples/line2.usda`는 설비 다섯 개로 구성한 가상 라인입니다. 실제 공장이 아닙니다.

`revised.json`과 `republished.json`은 `checker/tests/fixtures`의 서명된 테스트 레지스트리로 이 장면을 판정해 만든 판정 파일입니다.

- `revised`: 체결 공구의 정의를 개정한 릴리스입니다. `nutrunner2`만 다릅니다.
- `republished`: 같은 정의로 다시 발행한 릴리스입니다. 다섯 개 모두 일치합니다.
- `store-line2-cell`, `store-pbs-exit`: 도장 차체 보관 구역을 추가한 릴리스 1.3.0으로 두 결속 레이어를 판정한 파일입니다. 모두 일치합니다.
- `public/examples/pbs.usda`: 보관 구역, 레인 네 개, 리프트 하나로 구성한 가상 장면입니다.

예제는 판정한 시점을 기준으로 표시합니다. 사용자가 직접 연 파일은 현재 시점을 기준으로 표시합니다.

판정 파일은 장면을 해시로 가리킵니다. 장면을 수정하면 `python -m checker.tests.make_examples`로 판정 파일도 다시 만들어야 합니다.

## 라이선스

Apache-2.0
