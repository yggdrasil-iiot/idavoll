# Idavoll

공장 3D 장면(OpenUSD `.usda`)의 설비가 Bifrost에서 승인된 정의와 맞는지 웹 브라우저에서 보여 주는 뷰어입니다. 어긋난 설비만 다른 색으로 표시합니다.

뷰어는 https://yggdrasil-iiot.github.io/idavoll/ 에서 바로 볼 수 있습니다. 여기에 담긴 설비와 기록은 모두 합성 데이터입니다.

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

## 장면 주소

각 장면은 주소의 쿼리 문자열로 구분합니다. 해시는 시점을 지정하며, 브라우저의 뒤로 가기 버튼으로 앞에 본 장면에 돌아갑니다. 장면 주소를 생략하면 write 장면이 열리고, 없는 장면 이름을 넣으면 오류를 보여 줍니다.

| 주소 | 보여 주는 것 | 영상 |
| --- | --- | --- |
| [`?scene=write`](https://yggdrasil-iiot.github.io/idavoll/?scene=write) | 막힌 쓰기 명령 두 건과 적용된 명령 한 건, 태그 이력으로 이어지는 링크 | [영상](https://github.com/yggdrasil-iiot/idavoll/releases/download/scene-videos-1/write.mp4) |
| [`?scene=definition`](https://yggdrasil-iiot.github.io/idavoll/?scene=definition) | 체결 공구 정의 변경의 영향 범위와 토크 상한 비교 | [영상](https://github.com/yggdrasil-iiot/idavoll/releases/download/scene-videos-1/definition.mp4) |
| [`?scene=quality`](https://yggdrasil-iiot.github.io/idavoll/?scene=quality) | 용접 로봇 1 점검 불합격과 의심 구간에 셀에 있던 차량 여섯 대의 판정 | [영상](https://github.com/yggdrasil-iiot/idavoll/releases/download/scene-videos-1/quality.mp4) |
| [`?scene=communication`](https://yggdrasil-iiot.github.io/idavoll/?scene=communication) | nutrunner1 제어기로 들어온 요청과 선언 여부 | [영상](https://github.com/yggdrasil-iiot/idavoll/releases/download/scene-videos-1/communication.mp4) |
| [`?scene=drift`](https://yggdrasil-iiot.github.io/idavoll/?scene=drift) | 도장 차체 보관장 레인 3 막힘과 트윈의 판단 | [영상](https://github.com/yggdrasil-iiot/idavoll/releases/download/scene-videos-1/drift.mp4) |
| [`?scene=history`](https://yggdrasil-iiot.github.io/idavoll/?scene=history) | 태그 이력 | |
| [`?scene=plant`](https://yggdrasil-iiot.github.io/idavoll/?scene=plant) | 전 공정 재생 | |
| [`?scene=store`](https://yggdrasil-iiot.github.io/idavoll/?scene=store) | 도장 차체 보관장 | |
| [`?scene=republished`](https://yggdrasil-iiot.github.io/idavoll/?scene=republished) | 정의는 그대로 다시 발행한 릴리스의 판정과 품질 문제 되감기 | |

공개 사이트는 main에 머지할 때 CI가 배포합니다. 뷰어 빌드와 검사기 시험을 모두 통과한 빌드만 올라갑니다. 3D 모델 파일도 CI가 만들어 함께 올립니다.

### 영상 만들기

실행 중인 뷰어에서 영상을 만듭니다. Chrome과 파이썬 패키지 `playwright`, `imageio-ffmpeg`가 필요합니다.

```bash
npm run dev -- --port 5178
python video/record.py http://localhost:5178 결과.mp4 --scene write
```

`--scene`으로 장면을 고릅니다. 자막, 시점, 누를 곳은 `src/scenes.json`의 `video` 항목에 들어 있으며 뷰어도 같은 파일을 읽습니다. 자막 시점은 영상의 초, 기록의 이벤트, 끝 가운데 하나로 적습니다. 영상 길이가 25~35초를 벗어나면 실행을 멈춥니다.

스크립트가 페이지 시계를 한 프레임씩 넘기므로 어떤 컴퓨터에서도 프레임이 빠지지 않습니다. 브라우저 프로세스 4개가 1920x1080, 초당 30프레임, H.264, 무음 형식의 프레임을 나누어 처리합니다. `--frames N ...` 옵션을 주면 지정한 프레임만 이미지로 저장합니다. 만든 MP4 파일은 저장소에 두지 않습니다.

## 오른쪽 패널

뷰어는 판정하지 않고 각 제품이 기록한 결과를 보여 줍니다.

### 패널 구성

- **상단 결과**: 스크롤해도 맨 위에 고정됩니다. 대상, 판정 제품, 한 줄 결과를 표시합니다. 명령 장면에서는 요청한 값, 허가받은 값, 설비에서 읽은 값을 나란히 보여 줍니다.
- **사건 목록**: 일어난 일을 최신순으로 나열합니다. 줄을 펼치면 판정 제품, 사유 코드, 원본 파일과 줄 번호가 나옵니다.
- **품질 사건**: 차량을 판정별로 묶어 보여 줍니다. 차량을 고르면 판정이 바뀐 과정이 시각과 함께 나오며, `작업 당시로 이동`을 누르면 해당 차량을 작업하던 시각으로 되감습니다.
- **설비 정의 결속 검사**: 맨 아래 한 줄에 검사 결과를 표시합니다. 누르면 설비 목록이 펼쳐지며, 통과하지 못한 경우 처음부터 펼쳐져 있습니다.

### 장면 이동

장면은 대표 사건 시각에 멈춘 채로 열립니다. `처음부터 재생`과 `다음 사건` 단추로 시각을 옮깁니다.

### 상태 색

색은 네 가지 뜻으로 쓰며, 색마다 기호와 문구가 함께 붙습니다.

| 색 | 뜻 |
| --- | --- |
| 파란색 | 통과 |
| 주황색 | 막힘, 불일치 |
| 자홍색 | 영향 후보, 원장에 없는 변경 |
| 보라색 | 판단 보류 |

## 품질 문제 되감기

라인 위 차량의 이동과 품질 사건은 `public/replay/line2.jsonl`의 기록을 30배 속도로 재생합니다. Forseti(`yggdrasil-iiot/forseti`)의 합성 시나리오 `stage2`를 실행해 얻은 방문 기록, 사건 개정, 영향 판정을 CloudEvents 1.0 형식의 이벤트 76개로 옮겼습니다.

어떤 차량이 영향 후보인지는 Forseti가 판정하며, 뷰어는 이 판정을 읽어 화면에 보여 줍니다. 차량을 고르고 `작업 당시로 이동`을 누르면 해당 공구를 쓰는 스테이션에 차량이 있던 시각으로 되감습니다.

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

## 명령 없이 바뀐 태그와 태그 이력

이 예제는 yggdrasil-integration의 게이트 E21 기록을 실제 속도로 약 27초 동안 재생합니다. 기록에는 다음 세 단계가 순서대로 담겨 있습니다.

- 제어기가 작업지시 없이 체결 프로그램 TP-17을 요청하지만 Heimdall이 이를 거절합니다.
- Sindri가 발급한 허가를 받으면 TP-17이 적용됩니다.
- 이후 정비 패널이 Heimdall을 거치지 않고 체결기에서 직접 체결 프로그램 TP-10을 선택합니다.

설비를 누르면 오른쪽 패널에 현재 재생 시점까지의 태그 이력이 표시됩니다(`src/tags.ts`). 처음에는 체결기 `nutrunner1`이 선택되어 있으며, 기록에 포함된 태그는 `SelectedJoiningProcessId`, `SelectionCount`, `Torque` 세 가지입니다. 각 태그에는 현재 값과 전체 기록에 걸친 값 변화 띠가 함께 나타나고, 그 위에 명령과 변경 지점이 표시됩니다. 태그를 펼치면 항목이 최신순으로 나열됩니다. 명령 항목에는 결과, 사유, 변경 전 값, 변경 후 확인된 값이 들어가며, 변경 항목에는 값을 읽은 앞뒤 두 시각이 함께 표시됩니다. 여기에 승인된 정의와 릴리스 버전도 같이 확인할 수 있고, 항목을 누르면 재생 시점이 그 시각으로 이동합니다. 3D 화면에서는 명령 없이 바뀐 변경을 쓰기 경계를 지나가는 경로가 아니라 체결기 자체에 그려 보여줍니다.

모든 판정은 Bifrost의 `gates tag-history`가 기록한 결과를 그대로 따르며, 뷰어는 별도로 판정하지 않습니다. Bifrost는 실행이 끝난 뒤 태그 이력을 생성하므로 변경 판정은 기록 종료 시각부터 기록합니다(`tag.judged`). `사후 분석`에서는 변경마다 판정을 함께 표시하고, `당시 관측`에서는 값 변경과 `판정 전`만 표시합니다. 변경 표시는 세 가지로 나뉩니다. 파란색은 "명령으로 바뀜", 자홍색은 "원장에 없는 변경", 보라색은 사유와 함께 표시되는 "판정 불가"를 뜻합니다. "원장에 없는 변경"은 정당한 현장 조작일 수도 있으므로 위반이라고 부르지 않습니다. `Torque`는 스스로 변하는 값이어서 원장과 대조하지 않습니다.

재생 파일인 `public/replay/history.jsonl`과 매니페스트는 `replay/history.py`가 `replay/sources-history` 아래 자료를 바탕으로 생성합니다. 여기에는 E21의 이력 파일 두 개(`history.jsonl`, `history-torque.jsonl`)와 각 매니페스트, Heimdall 원장, Sindri 파일, 서명된 명령 두 개, 1초마다 읽은 값이 포함됩니다. 파일이 `recording.json`에 적힌 것과 다르거나, 이력 파일의 해시가 매니페스트와 일치하지 않거나, 다른 원장으로 만든 이력이면 생성을 중단합니다. 아래 명령으로 재생 파일을 다시 만들 수 있으며, 폴더를 생략하면 보관된 파일을 사용합니다.

```bash
python -m replay.history 보고서폴더
```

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

## 프레스부터 조립까지 전 공정

차량 여덟 대가 프레스에서 용접 셀과 도장 부스를 거쳐 보관장과 조립 라인까지 이동하는 예제입니다. 하나의 시계로 모든 공정을 재생하며, 화면에는 한 번에 한 건물만 표시합니다. 재생 속도는 실제의 15배입니다. 처음 여는 차체 건물과 차량 모델은 약 7.3MB이며, 나머지 건물은 첫 화면을 보는 동안 이어서 불러옵니다.

건물은 프레스(`press1`, `press-cell`), 차체(`weld-cell`, `weld-robot1`~`4`), 도장(`paint-booth`, `paint-oven`), 의장입니다. 의장을 뺀 세 건물의 설비 아홉 대는 결속 레이어 세 개(`public/examples/press.usda`, `body.usda`, `paint.usda`)에 나누어 결속했으며, 레이어마다 승인된 대응표가 따로 있습니다. 판정 파일은 서명된 테스트 레지스트리 `checker/tests/fixtures/plant`의 `line2-release 1.4.0` 릴리스로 만들었고, `line2.usda`와 `pbs.usda`를 포함한 결속 레이어 다섯 개가 모두 이 릴리스와 일치합니다.

각 건물은 별도의 USD 스테이지(`scene/buildings/<shop>/root.usda`)와 GLB, 색인(`public/shops/<shop>.json`)로 나뉩니다. `python -m scene.export`는 건물 네 개를 한꺼번에 내보내고, `python -m scene.export body-shop`은 지정한 건물 하나만 내보냅니다. 차체 건물의 나머지 로봇 열 대, 기록에 없는 차체, 크레인, 선반, 조립 라인 끝의 검사 조명 터널은 보기용 형상입니다. 보기용 형상에는 이름표와 판정이 붙지 않습니다.

재생하는 기록은 yggdrasil-integration의 E20 게이트에서 나왔습니다. Sindri가 프레스와 용접 셀, 도장 부스 작업을 남겼고, resequence-twin-lab이 레인과 리프트의 도착·출발을 남겼습니다. 로봇 신호에서는 각 로봇이 가동 중이라고 보고한 구간을 추렸습니다. 용접 로봇 1의 점검 불합격 사건은 Sindri가, 차량별 영향 판정은 Forseti가 남겼습니다. 이벤트 157건은 `public/replay/plant.jsonl`에, 원본은 `replay/sources-plant`에 들어 있습니다. 폴더를 생략하고 명령을 실행하면 저장해 둔 원본을 그대로 씁니다.

오른쪽 패널의 표는 차량을 행으로, 공정을 열로 둡니다. 각 칸에는 프레스 패널, 차체 로봇, 도료 배치, 보관 레인, 조립 스테이션이 들어가며 진행 전, 진행 중, 완료 상태로 나뉩니다. 차량을 고르면 재생 중에 그 차량이 있는 건물로 화면이 따라 바뀌고, 기록이 없는 건물 사이 이동 시간은 건너뜁니다. 화면 아래의 공정 버튼으로 건물을 직접 바꿀 수도 있습니다.

용접 셀과 부스에는 작업 기록이 있는 동안에만 차체를 그립니다. 색은 도막이 끝날 때 바뀌므로 첫 도장은 강판 상태에서 시작합니다. 차량 007은 도장을 두 번 거칩니다. 로봇 팔은 움직이지 않고, 가동 보고가 들어온 로봇에만 이름표에 "가동 중"을 띄웁니다. 프레스 이름표에는 코일과 패널 이름을 적고, 오븐은 승인된 설비지만 작업 기록이 없습니다.

```bash
python -m replay.plant 보고서폴더
```

## 정의 변경의 영향체결 공구 정의가 1.0.0에서 1.1.0으로 올라가면서 토크 상한이 100 N.m에서 80 N.m로 줄어듭니다. 라인에서 이 정의를 쓰는 설비는 nutrunner2뿐이며, 화면의 패널에서 바뀐 전후의 범위를 함께 확인할 수 있습니다. 차량 흐름이나 품질 사건처럼 이 변경과 무관한 재생 내용은 이 장면에서 보여 주지 않습니다.

화면에 표시하는 수치는 서명된 테스트 레지스트리에 있는 승인 릴리스 두 개에서 읽어 들입니다.

```bash
python -m replay.definition
```

## 품질 추적

용접 로봇 1이 점검에서 불합격한 상황을 다룹니다. 패널에는 해당 셀에 있던 차량 여섯 대가 목록으로 나오며, 각 차량에 대한 Forseti의 판정과 사건 보고 시점의 위치가 함께 표시됩니다. 판정 사유에는 의심 구간 안의 작업인지를 적습니다. 의심 구간이 지난 뒤 같은 로봇이 작업한 차량도 있기 때문입니다.

차량을 고르고 `작업 당시로 이동`을 누르면 차체 건물에서 그 차량이 용접되던 시점으로 돌아가며, `접수 시각으로 이동`을 누르면 다시 보고 시점으로 이동합니다. 이 장면은 전 공정 절과 같은 기록을 쓰므로 재생 파일을 따로 만들지 않습니다.

## 선언에 없는 통신

27초 동안 nutrunner1 제어기로 들어온 요청 열두 건을 보여 줍니다. 요청은 에지, 라인의 이력 서버, 그리고 아무도 선언하지 않은 주소에서 들어옵니다. 이 가운데 쓰기 경계를 지나가는 것으로 그려지는 경로는 에지뿐입니다. 무엇이 선언된 통신인지는 Bifrost가 승인 릴리스로 만든 정책을 기준으로 Huginn이 판단합니다.

이 장면에 쓰이는 패킷 기록과 주소는 모두 합성한 데이터이며, 화면에도 그 사실이 표시됩니다.

```bash
python -m replay.traffic 보고서폴더
```

## 트윈과 다른 보관장

도장 차체 보관장의 레인 3이 12초 동안 막히는 상황을 보여 줍니다. 막힘이 시작되면 레인에 막대가 그려지고, 1초도 지나지 않아 트윈이 이를 보고하면 라벨이 바뀝니다. 패널은 트윈이 아는 상태와 실제로 읽은 값을 나란히 비교하고, 트윈이 내놓은 제안도 함께 보여 줍니다.

레인에 놓인 차체는 보기용입니다. 보관장 제어기는 합성 서버가 대신합니다.

```bash
python -m replay.drift 보고서폴더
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

`public/hall/hall.json`과 `public/shops`의 색인은 저장소에 넣습니다. 다시 만든 결과와 다르면 테스트가 실패합니다.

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
- `plant-line2-cell`, `plant-pbs-exit`, `plant-press-shop`, `plant-body-shop`, `plant-paint-shop`: 프레스·차체·도장 구역을 추가한 릴리스 1.4.0으로 다섯 결속 레이어를 판정한 파일입니다. 모두 일치합니다.
- `public/examples/pbs.usda`: 보관 구역, 레인 네 개, 리프트 하나로 구성한 가상 장면입니다.

예제는 판정한 시점을 기준으로 표시합니다. 사용자가 직접 연 파일은 현재 시점을 기준으로 표시합니다.

판정 파일은 장면을 해시로 가리킵니다. 장면을 수정하면 `python -m checker.tests.make_examples`로 판정 파일도 다시 만들어야 합니다.

## 라이선스

Apache-2.0
