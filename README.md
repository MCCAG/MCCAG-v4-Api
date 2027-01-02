<div align="center">

<img src="docs/banner.png" width="100%" alt="MCCAG HTTP API · 星夜下的像素山谷">

# MCCAG HTTP API

_Minecraft Cute Avatar Generator API_<br>
把网页里调好的造型接到机器人、服务器插件和你自己的应用里。

[![MCCAG V4.10](https://img.shields.io/badge/MCCAG-V4.10-7076ce)](https://mccag.cn/)
[![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-439867?logo=nodedotjs&logoColor=white)](package.json)
[![Docker](https://img.shields.io/badge/Docker-build-269be6?logo=docker&logoColor=white)](Dockerfile)
[![License GPL v3](https://img.shields.io/badge/License-GPLv3-9276c8)](LICENSE)

**[🚀 快速开始](#quick-start)**　·　[版本兼容](#compatibility)　·　[接口文档](#endpoints)　·　[参数全表](docs/parameters.md)　·　[示例代码](#recipes)　·　[部署与配置](#deploy)　·　[从 V3 迁移](#migration)

</div>

## ✨ 特性

MCCAG HTTP API 用 Node.js 和 [@napi-rs/canvas](https://github.com/Brooooooklyn/canvas) 运行[第四代网页编辑器](https://github.com/MCCAG/MCCAG-v4)的绘图代码。传入一张皮肤、一组参数或一个分享码，响应体就是图片。单独使用这个服务无需部署网站。

<div align="center">

| 不死图腾 · PNG | 樱花挥手 · GIF | 立体坐姿 · PNG |
| :---: | :---: | :---: |
| <img src="docs/minimal.png" width="172" alt="示例皮肤的不死图腾头像"> | <img src="docs/chibi.gif" width="172" alt="樱花背景下挥手的动图"> | <img src="docs/rig.png" width="172" alt="开启立体外层的坐姿"> |
| `MC118wsw` | `MC1QmRy6ZTk6o` | `MC1WrC51M` |

</div>

这三张图均由本仓库的渲染器生成。把任一 MC1 码粘贴进 [mccag.cn](https://mccag.cn/) 的「分享参数」，即可继续编辑。也可以用[快速开始](#quick-start)中的命令复现第二张图。

<a name="compatibility"></a>

## 与网页编辑器 V4.10 配合使用

**API V4.10.3** 与网页编辑器共用渲染器，原有请求格式、视角编号和 MC1 码继续有效。接入已有实例时，先用 `GET /health` 确认版本。

从 v4.10.2 升级到 v4.10.3 时，保留现有配置和锁定依赖，更新服务文件并重启进程。使用容器时重新构建镜像。本次仅同步版本号及说明。渲染器、端点和请求参数保持不变，已运行的 v4.10.2 可继续使用。

从 V4.8 升级时，重新安装锁定依赖并重启进程，或重新构建容器。请留意以下变化。

- **3D 与旧版皮肤**　修正手掌、脚底的纹理方向和立体袖口、裤脚的切面。旧版皮肤整块不透明的帽子占位区会被忽略。使用相同分享码时，这些区域的像素可能变化。
- **正版玩家与短码**　正版 ID 经 MCCAG 核验后读取官方纹理。短码可跟随已绑定的 UUID。使用这两项功能请核对[出站连接](#sources)和 `403` 处理。使用内置皮肤或上传 PNG 时仍可离线生成。
- **批量生成**　默认按请求次数和渲染量分别限流。客户端收到 `429` 或 `503` 时请遵循 `Retry-After`。共用反向代理时，请先检查[资源限制与代理设置](#limits)。

| 需要的效果 | API V4.10.3 的用法 |
| --- | --- |
| 24 个视角预设 | `view` 取 `0–23`，支持经典、动作、迷你和半身特写。见[视角编号](docs/parameters.md#rig) |
| 23 种像素表情 | 沿用 V4.7 的图案，默认自动取色。传 `expression`，用 `faceX`、`faceY`、`faceScale` 调整位置和大小。`none` 保留原表情。见[表情参数](docs/parameters.md#expressions) |
| 五官配色 | `browColor`、`scleraColor`、`pupilColor` 分别控制眉毛、眼白、瞳孔。传 `#RRGGBB`，传空字符串恢复自动取色。 |
| 3D 外轮廓 | `outlineWidth` 为 0–50 的整数，以 1024 px 画布为基准，切换分辨率后保持相对粗细。默认 0，`outlineColor` 默认白色。背景和地面投影不参与描边。 |
| 20 套主题服装和 7 种盔甲 | 可按头盔、胸甲、护腿和靴子分件混搭。见[服饰编号](docs/parameters.md#outfits) |
| 12 套节日限定预设 | [查看 API 实际出图](docs/holidays.png) · [用自己的皮肤试穿](#holidays) |

8 位短码通过 MCCAG 服务解析成完整的 MC1 码，再由本机渲染。短码和长码支持的造型范围相同。可以把短码、MC1 码或整段分享步骤传给 `code`。成功后，`X-MCCAG-Code` 响应头始终提供完整码。

<details>
<summary><b>查看 API 历史更新</b></summary>

### V4.6 变化

新增短码解析和整段分享说明识别。左右手持物分别支持 X、Y、Z 轴旋转，详见[参数表](docs/parameters.md#rig)。

3D 自定义支持分件搭配主题服装和头饰。例如 `{"model":"rig","options":{"helmet":"santa","chestplate":"fortune","boots":"diamond"}}`。装备图集按需加载，预设与分享码沿用主站的编号。详见[装备参数](docs/parameters.md#rig)和[素材说明](renderer/Equipment-NOTICE.txt)。

### V4.5 变化

Q 版 GIF 通过 `captionTop` 选择文字上置或下置，通过 `captionGap` 设置 0–50 px 间距。小尺寸图片会限制间距以保留人物。旧版百分比分享码仍可读取。

### V4.4 变化

2D 侧身与 Q 版侧身按左右两侧各自的外层透明度对齐帽顶。帽檐仍可向前伸出，耳朵和零散发饰保留原有层次。原有参数和分享码继续适用。

### V4.2 变化

| 模型 | 参数 | 效果 |
| --- | --- | --- |
| `minimal` | `layer`、`coatLayer` | 分别控制头部和衣服，取值均为 `raised`（默认）、`flat`、`off`。仅头像及 64×32 旧皮肤没有独立的衣服外层。 |
| `side` | `originalModel` | 默认 `false`，修正手臂和躯干的接缝。设为 `true` 使用旧版裁切，忽略 `layer` 和 `coat`，保留镜像、构图和阴影。 |

以上选项均可存入 MC1 分享码。旧版分享码仍可读取。皮肤来源返回空内容、404 或 410 时，接口返回 404。连接失败或上游服务异常时返回 502。

### V4.1 变化

| 模型或入口 | 行为 |
| --- | --- |
| `minimal`、`vintage` | `turnHead` 以颈部为中心旋转。 |
| `side` | `layer` 可选 `raised`、`flat`、`off`。`coat` 控制外套和袖子。 |
| `chibi` | `pixelated` 默认开启。设为 `false` 采用逐帧模式，GIF 和 APNG 共享动作时长。 |
| `rig` | `voxelLayer` 默认开启，仍按旧版分享码原有设置还原。 |
| `mojang` | 读取官方档案和皮肤纹理。找不到玩家或没有皮肤时返回 HTTP 404，上游异常返回 502。 |

</details>

<a name="quick-start"></a>

## 🚀 快速开始

[下载最新发行版](https://github.com/MCCAG/MCCAG-v4-Api/releases/latest) 中的 `MCCAG-v4-Api.zip` 或 `.tar.gz`。两个包内容一致，含渲染器、示例和依赖锁文件。解压后进入 `MCCAG-v4-Api/`，从 `npm ci` 开始即可。使用 Git 时则从克隆仓库开始。

### 1 · 启动一个本地实例

准备 **Node.js 22 或更新版本** 和 npm。下面的命令在仓库根目录运行，示例使用 Bash。

```bash
git clone https://github.com/MCCAG/MCCAG-v4-Api.git
cd MCCAG-v4-Api
npm ci --ignore-scripts
npm test
npm start
```

### 2 · 生成第一张动图

另开一个终端。以下示例使用内置皮肤，无需玩家账号或外部皮肤服务。

```bash
curl -fsS http://127.0.0.1:3000/health
curl -fsS http://127.0.0.1:3000/api/generate \
  -H 'Content-Type: application/json' \
  -d '{"code":"MC1QmRy6ZTk6o"}' \
  -o wave.gif
```

健康检查应返回 `{"ok":true,"version":"4.10.3"}`。打开当前目录的 `wave.gif`，可以看到一张 256 × 256 的挥手动图。

<a name="santa"></a>

### 3 · 给迷你坐姿穿上圣诞套装

`view: 8` 选择迷你坐姿。下方请求用内置皮肤生成 512 × 512 的 PNG。只想戴圣诞帽时，在 `options` 中保留 `view` 和 `helmet` 即可。

```bash
curl -fsS http://127.0.0.1:3000/api/generate \
  -H 'Content-Type: application/json' \
  -d '{"model":"rig","options":{"view":8,"helmet":"santa","chestplate":"santa","leggings":"santa","boots":"santa"}}' \
  -o santa.png
```

> [!NOTE]
> 文中的 `127.0.0.1:3000` 指你自己启动的服务。远程调用时，请换成自己部署的实例或服务提供方给出的地址。

<a name="endpoints"></a>

## 📖 API 接口文档

| 方法 | 路径 | 返回内容 |
| --- | --- | --- |
| GET | `/health` | 运行状态和版本，始终免令牌 |
| GET | `/api/models` | 模型、尺寸、动画、姿势、图案、物品范围，以及 `views`、`viewGroups`、`expressions`、`faceRanges`、`outfits`、`armorSlots` 和关节字段 |
| GET / POST | `/api/generate` | 用查询参数或请求体生成图片 |
| GET / POST | `/api/generate/{model}` | 在路径中指定模型 |
| GET / POST | `/api/generate/{model}/{method}/{username}` | 沿用 V3 路径。各段分别进行一次 URL 编码 |

**减少重复请求**　模型目录支持 `ETag`。下次请求 `GET /api/models` 时，用 `If-None-Match` 带回上次的标识。返回 `304` 时复用本地目录，无需解析空响应。启用鉴权时仍需携带令牌。生成的图片和错误响应不缓存。

`POST` 支持 `application/json`、`multipart/form-data`、`application/x-www-form-urlencoded` 和 `image/png`。直接发送 PNG 时，把模型和选项放到路径或查询字符串。使用表单传入对象时，先将它序列化为 JSON 字符串。

**响应**　成功返回 `200` 和图片二进制数据，`Content-Type` 为 `image/png`、`image/gif` 或 `image/apng`。响应头 `X-MCCAG-Code` 提供本次造型的分享码。错误返回 JSON，例如 `{"error":"Invalid size"}`。

<a name="sources"></a>

### 皮肤来源

| `method` | 必要输入 | 行为 |
| --- | --- | --- |
| `default` | 无 | 使用 [Default.png](renderer/Default.png)，适合离线调用和复现示例 |
| `mojang` | `username` | 用玩家名或 UUID 向 MCCAG 核验身份，再按纹理标识读取官方皮肤 |
| `website` | `website`、`username` | CSL 皮肤站域名与角色名，域名不带协议。纹理可为键名字符串或包含 `hash` 的对象 |
| `upload` | `skin` | 上传文件、Base64 字符串或 PNG Data URL |
| `url` | `skinUrl` | 读取受允许域名上的 HTTPS 图片 |

皮肤必须是 PNG。宽度须为 64 的整数倍，范围 64–1024 px，高度等于宽度或其一半。皮肤上限 **2 MiB**，整个 POST 请求体上限 **3 MiB**。服务只接受受允许的远程来源，遇到重定向会停止。

**出站连接**　短码解析和正版 ID 核验需要通过 HTTPS 访问 `proxy.mccag.cn`，分别发送短码或玩家标识。正版纹理由 `textures.minecraft.net` 提供。上传的 PNG 和实例访问令牌不会转发给这些服务。完全离线时，可用完整 MC1 码配合 `"method":"default"` 或本地上传的 PNG。

<details>
<summary><b>🌐 皮肤站与远程图片的请求体</b></summary>

下面两个请求体适用于 `POST /api/generate`。皮肤站示例中的角色名需换成该站实际存在的名字。

```json
{
  "method": "website",
  "website": "littleskin.cn",
  "username": "Alex",
  "model": "sprite",
  "options": { "pose": "sit", "shape": "circle" }
}
```

使用允许的图片地址生成复古头像。

```json
{
  "method": "url",
  "skinUrl": "https://minotar.net/skin/Notch",
  "model": "vintage",
  "options": { "type": "head", "border": 2 }
}
```

</details>

### 渲染参数

**[查看完整参数表](docs/parameters.md)**　按模型查询默认值、有效范围、39 种动作、18 种静态姿势、3D 关节和灯光设置。可直接复制 [六套完整请求](examples/requests.json) 中任意一个模型对应的对象。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `model` 或 `modelType` | string | 默认 `minimal`，见下方六种模型 |
| `size` | number | 64、128、256、512、1024、2048。`chibi` 默认 256，其余默认 512 |
| `format` | string | 动态 `chibi` 默认 GIF，也可用 APNG 或 PNG。静态输出仅支持 PNG |
| `phase` | number | 动画截帧位置，取值从 0 到小于 1。配合 `format: "PNG"` 使用 |
| `code` | string | 8 位短码、MC1 分享码或完整分享步骤 |
| `options` | object | 模型、姿势、背景等选项。也接受 `generateOptions` 和 `backgroundOptions` |
| `poseJson` | object / string | 仅用于 `rig`，接收兼容的姿势 JSON 或 3D MC1 完整码。8 位短码请用 `code` |

**参数覆盖顺序**　先从分享码或模型默认值开始。`poseJson` 可替换 3D 设置，然后依次合并 `generateOptions`、`backgroundOptions`、`options` 和顶层同名选项，后者优先。分享码中的模型优先于请求的模型名。只想换皮肤时，可同时传入 `code` 与 `skin`。

### 六种模型

| 模型 | 常用设置 | 示例 |
| --- | --- | --- |
| `minimal` 不死图腾 | 全身、半身、头像，头与四肢平面旋转 | `{"type":"full","turnHead":12,"layer":"raised","coatLayer":"flat"}` |
| `vintage` 复古风 | 头像或全身、边框、头与手臂旋转 | `{"type":"head","border":3,"color":"#263650"}` |
| `side` 2D 侧身 | 左右朝向、光影、投影、半身或头像 | `{"facing":"left","originalModel":false,"texture":true,"shadow":10}` |
| `sprite` Q版 侧身 | 6 种姿势、朝向、描边和皮肤外层 | `{"pose":"reach","facing":"right","layer":"raised"}` |
| `chibi` Q版 GIF | 39 种动画、18 种静态姿势，文字位置可调 | `{"motion":"wave","pixelated":false,"caption":"Hi","captionTop":true,"captionGap":12}` |
| `rig` 3D 自定义 | 24 个视角、表情、分件换装、关节、光照与物品 | `{"view":17,"expression":"wink","helmet":"berry","chestplate":"berry"}` |

<details>
<summary><b>🎨 背景、姿势和物品字段速查</b></summary>

| 选项 | 可用值 |
| --- | --- |
| `shape` | `square` 方形、`circle` 圆形、`clear` 透明。圆形裁切也会作用于人物和文字 |
| `bgStyle` | `solid` 纯色、`gradient` 渐变、`radial` 放射、`pattern` 图案 |
| `colors` | 1 或 2 个 `#RRGGBB` 颜色值。只有一个颜色时默认纯色，两个颜色时复古风默认放射，其他模型默认渐变 |
| `pattern` | `grass`、`sakura`、`bluesky`、`nightsky`、`desert`、`mountains`、`snowy`、`village`、`nether`、`end`、`jungle`、`cabin` |
| `bgScale` | 背景缩放 25–200，圆形和纯色最大 100，放射样式固定 100 |
| `angle`、`count`、`vignette` | 角度 0–360，放射条数 2–26，暗角 0–100 |
| `arms`、`layer` | 手臂 `auto`、`wide`、`slim`，外层 `raised`、`flat`、`off`，手臂适用于两款 Q 版、3D 与新版 2D 侧身。头部外层也适用于不死图腾 |
| `motion`、`still` | 动画名取自 `moves`，静态姿势名取自 `stills`。静态姿势需搭配 `animate: false` |
| `speed`、`caption` | 速度 0.5–2，步长 0.25。文字长度最多 24 个 UTF-16 代码单元 |
| `view` | 0–8 为经典，9–14 为动作，15–20 为迷你，21–23 为半身特写。可继续传入自定义关节值 |
| `expression`、`faceX`、`faceY`、`faceScale` | 表情默认 `none`。横纵位置分别取 −100 至 100，大小取 55 至 125，均为整数 |
| `laItem`、`raItem` | 左右手分别使用 639–1304 的物品编号，`none` 表示空手。对应的 `laItemScale`、`raItemScale` 范围为 25–200 |
| `connectedJoints`、`headScale` 等 | 肘膝默认平滑连接。头、躯干、左右手臂、左右腿分别缩放 25%–200% |
| `helmet`、`chestplate`、`leggings`、`boots` | 分别设置头盔、胸甲、护腿和靴子。可选材质详见 [参数表](docs/parameters.md#rig) |
| `ambientColor`、`lightColor` | 环境光与阳光分别使用 `#RRGGBB`，默认白色。`ambient` 与 `light` 的范围为 0–130 |

获取当前版本的完整枚举列表可运行 `curl -fsS http://127.0.0.1:3000/api/models`。模型默认值见 [render.js](renderer/render.js)，分享码支持的范围见 [share.js](renderer/share.js)。

</details>

<a name="recipes"></a>

## 🧪 使用示例

<a name="holidays"></a>

### 用自己的皮肤试穿节日限定预设

启动本地服务后，在仓库根目录打开第二个终端。第一条命令生成「圣诞限定预设」，包含坐姿招手、星星眼与手持物。第二条把示例皮肤换成自己的 PNG 文件。

```bash
node examples/render.mjs christmas
node examples/render.mjs newyear ./skin.png
```

[节日请求示例](examples/holidays.json) 中的每一项都是可直接提交给 `POST /api/generate` 的请求体。这些 MC1 码仅含造型，没有玩家身份。使用内置或本地皮肤可离线生成。示例随仓库发布，独立于官网的活动排期。

复用官网的活动造型时，可把 8 位短码传给 `code`，服务会在线解析。离线使用请传入完整的 MC1 码。活动预设只保存造型，想换成自己的角色时请另传皮肤。

| 元旦 | 情人节 | 春节 | 元宵 | 五一 | 六一 |
| --- | --- | --- | --- | --- | --- |
| `newyear` | `valentine` | `spring` | `lantern` | `labour` | `children` |
| **端午** | **七夕** | **中秋** | **国庆** | **万圣** | **圣诞** |
| `dragon` | `qixi` | `autumn` | `national` | `halloween` | `christmas` |

### 用示例客户端生成图片

```bash
node examples/render.mjs
node examples/render.mjs rig
node examples/render.mjs side ./renderer/Default.png
```

第一条依次生成六款头像，第二条只生成坐姿 3D 头像，第三条指定皮肤文件。结果保存在当前目录的 `mccag-output/`，同名结果会被覆盖。终端会显示文件名和分享码。[示例客户端](examples/render.mjs) 可通过 `MCCAG_API_URL` 指定服务根地址，通过 `MCCAG_API_TOKEN` 读取访问令牌。

| 想做什么 | 参考 |
| --- | --- |
| 改成自己的皮肤或替换分享码里的玩家 | [皮肤与参数优先级](docs/parameters.md#input) |
| 选择动作、切换像素化、加文字 | [Q 版 GIF](docs/parameters.md#chibi) |
| 改关节、换物品、调光或导入网页姿势 | [3D 自定义](docs/parameters.md#rig) |
| 批量生成、使用 Python 或排查失败 | [更多示例](docs/parameters.md#examples) |

<details open>
<summary><b>01　上传皮肤并生成透明头像</b></summary>

在仓库根目录执行。将 `renderer/Default.png` 换成自己的皮肤即可。

```bash
curl -fsS http://127.0.0.1:3000/api/generate \
  -F 'skin=@renderer/Default.png' \
  -F 'modelType=side' \
  -F 'generateOptions={"type":"head","mirror":true}' \
  -F 'backgroundOptions={"shape":"clear"}' \
  -o head.png
```

</details>

<details>
<summary><b>02　按玩家名获取皮肤，或直接发送 PNG</b></summary>

```bash
curl -fsS 'http://127.0.0.1:3000/api/generate/minimal/mojang/Notch?size=256' -o player.png

curl -fsS 'http://127.0.0.1:3000/api/generate/sprite?pose=sit&size=256' \
  -H 'Content-Type: image/png' --data-binary @renderer/Default.png -o sit.png
```

第一条请求需要服务端能访问[正版 ID 核验与纹理服务](#sources)。第二条请求直接使用本地 PNG。

</details>

<details>
<summary><b>03　用 JavaScript 生成带道具的 3D 坐姿，读回分享码</b></summary>

保存为 `example.mjs`，启动服务后运行 `node example.mjs`。

```js
import { writeFile } from 'node:fs/promises'

const response = await fetch('http://127.0.0.1:3000/api/generate', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    model: 'rig',
    size: 512,
    options: {
      view: 5, voxelLayer: true, laItem: 742, lightColor: '#ffe1cb',
      shape: 'circle', bgStyle: 'gradient', colors: ['#b5edff', '#f5d8ff']
    }
  })
})
if (!response.ok) throw new Error((await response.json()).error)
await writeFile('pose.png', new Uint8Array(await response.arrayBuffer()))
console.log(response.headers.get('X-MCCAG-Code'))
```

</details>

<details>
<summary><b>04　把挥手动图转为 APNG 或截取一帧</b></summary>

```bash
curl -fsS http://127.0.0.1:3000/api/generate \
  -H 'Content-Type: application/json' \
  -d '{"code":"MC1QmRy6ZTk6o","format":"APNG"}' -o wave.apng

curl -fsS http://127.0.0.1:3000/api/generate \
  -H 'Content-Type: application/json' \
  -d '{"code":"MC1QmRy6ZTk6o","format":"PNG","phase":0.25}' -o frame.png
```

</details>

> [!IMPORTANT]
> 分享码可以包含玩家名和皮肤站域名。上传的皮肤、背景图片和远程图片 URL 不会嵌入码中。请避免把含个人信息的分享码放在公开 URL 或日志中。

<a name="deploy"></a>

## 🐳 部署与配置

从仓库根目录用 [Dockerfile](Dockerfile) 构建镜像。镜像包含 Noto CJK 字体，直接在宿主机运行时请为中文动图安装可用的中文字体。

```bash
docker build -t mccag-v4-api .
docker run -d --name mccag-api -p 127.0.0.1:3000:3000 mccag-v4-api
curl -fsS http://127.0.0.1:3000/health
```

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Docker 容器内部为 `0.0.0.0` |
| `PORT` | `3000` | HTTP 监听端口 |
| `MCCAG_API_TOKEN` | 未设置 | 启用后，除 `/health` 外都要带 `Authorization: Bearer <token>` |
| `MCCAG_SKIN_SITES` | `littleskin.cn` | 允许的 CSL 站点，多个域名用英文逗号分隔 |
| `MCCAG_IMAGE_HOSTS` | `textures.minecraft.net,minotar.net` | 允许直接读取图片的 HTTPS 域名，多个域名用英文逗号分隔 |
| `MCCAG_CLIENT_RPM` | `90` | 每个来源每分钟的生成请求数 |
| `MCCAG_GLOBAL_RPM` | `240` | 单进程每分钟的生成请求总数 |
| `MCCAG_CLIENT_RENDER_UNITS` | `180` | 每个来源每分钟的渲染额度 |
| `MCCAG_GLOBAL_RENDER_UNITS` | `480` | 单进程每分钟的渲染总额度 |
| `MCCAG_TRUSTED_PROXIES` | 留空 | 可信代理的 IP 地址，多个地址用英文逗号分隔 |
| `MCCAG_PRESSURE_FILE` | 留空 | 可选的本机过载标记文件路径，进程只读 |

对外提供服务时，请使用 HTTPS 反向代理、访问令牌和请求限流。只配置可信的公网域名。令牌由服务端保管，客户端从环境变量读取。

```bash
curl -fsS -H "Authorization: Bearer $MCCAG_API_TOKEN" http://127.0.0.1:3000/api/models
```

<a name="limits"></a>

### 资源限制与代理设置

四项每分钟限额接受正整数，填写无效值时使用默认值。每项额度初始为满，按时间连续补充。通过鉴权并获得并发名额后先计一次请求，解析完分享码和最终选项后再检查渲染额度。健康检查、模型目录和浏览器本地绘图不占生成额度。

| 生成请求 | 渲染额度 |
| --- | ---: |
| 512 × 512 PNG，普通质量 | 1 |
| 1024 × 1024 PNG，普通质量 | 4 |
| 512 × 512 GIF 或 APNG，16 帧 | 16 |
| 2048 × 2048 3D PNG，`quality: 2` | 36 |

每 512 × 512 像素计 1 单位。按至少 256 px 的边长计算，乘帧数后向上取整。高质量 3D 使用内部采样边长，最高 3072 px。单次请求超出某项渲染额度上限时，该项额度补满后仍允许生成一次，随后耗尽该项额度。

**反向代理**　默认按 TCP 对端 IP 计数。同一出口的用户会共用每来源额度。仅当代理会覆盖 `X-Forwarded-For` 或追加真实对端地址时，才将它的 IP 写入 `MCCAG_TRUSTED_PROXIES`。服务从右向左跳过可信代理，使用遇到的第一个非代理地址。多个进程各自计数。

**本机减负**　设置 `MCCAG_PRESSURE_FILE` 后，运维程序可写入形如 `{"until":1800000000}` 的 JSON。`until` 为恢复时间的 Unix 秒数。到期前暂停 GIF、APNG 和边长至少 1024 px 的 PNG，返回 `503` 和剩余秒数。到期后自动恢复。文件缺失或格式无效时继续按常规额度处理。

每个实例最多同时处理两个生成请求。等待上传或查询皮肤时，另一个请求仍可出图。渲染和编码依次执行，避免两份大动图同时占用内存。两个名额都占用时，新的生成请求返回 `503`，健康检查和模型目录仍可用。

请求头限时 10 秒，包含上传的整个请求接收限时 15 秒。客户端断开后，服务会取消未完成的上游查询，跳过排队任务，并在动图帧之间停止后续编码。

JSON 的尺寸、进度、物品编号等数值字段可使用数字或数字字符串。传数组、布尔值或空字符串会返回 `400`。

### 常见错误

| 状态 | 排查方向 |
| --- | --- |
| `400` | 检查模型名、尺寸、PNG 结构和远程来源域名。网页能打开而 API 报错的分享码，先核对[版本兼容范围](#compatibility) |
| `401` | 核对 Bearer 前缀、空格和服务端令牌 |
| `403` | 正版 ID 或短码关联的玩家受到使用限制，请停止自动重试 |
| `404 / 405` | `Unknown share code` 表示未找到短码。其他情况请核对路径、请求方法和角色名 |
| `413 / 415` | 减小请求体，检查请求的 Content-Type |
| `429` | 来源请求频率或渲染额度已达上限。等待 `Retry-After` 指定的秒数再试 |
| `502` | 检查服务端到皮肤源的网络、超时或重定向 |
| `503` | 并发已满、进程额度不足或本机暂停高消耗渲染，按 `Retry-After` 等待。`Share service unavailable` 表示短码解析暂不可用，如有完整 MC1 码可直接提交 |
| `500` | 先用内置皮肤复现，检查服务日志、Canvas 依赖和字体 |

<a name="migration"></a>

## 🧭 从第三代迁移

沿用 [V3 API](https://github.com/MCCAG/MCCAG-v3-Api) 的常用生成路径及 `modelType`、`generateOptions` 和 `backgroundOptions` 字段。迁移前请核对以下差异。

- **背景**　省略背景参数时使用模型默认背景。要透明图请显式传 `shape: "clear"`。
- **认证**　使用 `MCCAG_API_TOKEN`，健康检查免认证。旧的缓存令牌不再适用。
- **缓存**　V4 按请求渲染，响应使用 `Cache-Control: no-store`。旧版缓存统计、清理和预构建镜像说明不适用。
- **远程图片**　先配置允许的主机名。V3 中直接传入的任意第三方图片链接可能被拒绝。

<details>
<summary><b>🛠️ 项目结构与渲染器同步</b></summary>

| 文件 | 职责 |
| --- | --- |
| [server.js](server.js) | HTTP 路由、令牌、并发控制与图片响应 |
| [limits.js](lib/limits.js) | 请求频率、渲染额度、可信代理和本机减负 |
| [request.js](lib/request.js) · [validation.js](lib/validation.js) | 请求体解析、参数检查与错误类型 |
| [share.js](lib/share.js) · [generate.js](lib/generate.js) | 分享码解析、按需加载与渲染输出 |
| [parameters.js](parameters.js) | 参数解析、分享码与模型选项校验 |
| [skins.js](skins.js) | 皮肤来源、大小限制与 PNG 解码 |
| [renderer/](renderer/) | 六种模型、物品图集、背景、编码器与内置皮肤 |
| [api](test/api.test.js) · [looks](test/looks.test.js) · [transport](test/transport.test.js) | 检查请求校验、异常输入、上传与取消、表情、24 个视角和 12 套节日预设 |
| [limits](test/limits.test.js) · [rig-uv](test/rig-uv.test.js) · [legacy-skin](test/legacy-skin.test.js) | 检查限额恢复、过载标记、手脚纹理方向和旧皮肤兼容性 |

仓库已带可运行的渲染器，启动服务无需同步。要复核当前提交的绘图代码，可将[对应的前端版本](https://github.com/MCCAG/MCCAG-v4/tree/v4.10.3)检出到新的相邻目录。以下命令只检查差异，保留本仓库的 `renderer/`。

```bash
git clone --branch v4.10.3 --depth 1 https://github.com/MCCAG/MCCAG-v4.git ../MCCAG-web-4.10
npm run check:renderer -- ../MCCAG-web-4.10
npm test
```

需要重新生成时，先保存本地修改，再运行 `npm run sync -- ../MCCAG-web-4.10` 和 `npm test`。[同步脚本](sync-renderer.js)会覆盖对应文件，包含表情、服饰、头饰和分享码模块，并将浏览器 Canvas 换成 Node.js 实现。不同平台的字体与抗锯齿效果可能略有差异。

</details>

## 📄 许可与致谢

沿用 [GNU GPL v3.0](LICENSE)，gifenc 采用 [MIT 许可](renderer/gifenc.LICENSE.txt)。感谢 [初代项目](https://github.com/Natsusomekeishi/MCCAG)、第三代 API 贡献者与提供反馈的开发者。欢迎附上脱敏后的最小请求和响应状态[反馈问题](https://github.com/MCCAG/MCCAG-v4-Api/issues)。

---

<div align="center">

**喜欢 MCCAG？欢迎点亮一颗 ⭐ Star**

Made with ❤️ by [Keishi](https://github.com/Natsusomekeishi) & [LonelySail](https://github.com/Lonely-Sails/)

[项目主页](https://github.com/MCCAG/) · [QQ 交流群 597688340](https://qm.qq.com/q/apvmPE1Wes) · [爱发电](https://afdian.com/a/Keishi/)

</div>
