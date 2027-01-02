# MCCAG HTTP API V4.10.2 渲染参数手册

[返回 API 首页](../README.md) · [直接复制请求体](../examples/requests.json) · [Node.js 示例](../examples/render.mjs)

此表与网页 V4.10 的渲染器对应。短码、完整 MC1 码或整段分享说明都可传给 `code`，成功后从 `X-MCCAG-Code` 取回完整码。可直接使用[节日造型请求](../examples/holidays.json)，也可按下表单独调整[视角](#rig)、[表情](#expressions)和[服饰](#outfits)。

**从这里开始**　启动服务，在另一个终端运行以下命令。默认使用内置皮肤，输出 512 × 512 的半身像。

```bash
curl -fsS http://127.0.0.1:3000/api/generate \
  -H 'Content-Type: application/json' \
  -d '{"model":"side","options":{"type":"half","layer":"flat","facing":"left"}}' \
  -o portrait.png
```

| 选择模型 | 主要参数 | 默认构图 |
| --- | --- | --- |
| [不死图腾](#minimal) | `turnHead`、`turnLA`、`coatLayer` | 全身，粉色 |
| [复古风](#vintage) | `border`、`color`、`turnHead` | 全身，蓝白放射 |
| [2D 侧身](#side) | `facing`、`originalModel`、`texture` | 半身，蓝粉渐变 |
| [Q 版侧身](#sprite) | `pose`、`facing`、`shadow` | 向右站立，圆形 |
| [Q 版 GIF](#chibi) | `motion`、`still`、`speed`、`caption` | 挥手动画 |
| [3D 自定义](#rig) | `view`、`head`、`laItem`、`lightColor` | 坐姿全身 |

<a name="input"></a>

## 请求与皮肤

向 `POST /api/generate` 发送 JSON。每个示例块都是一份请求体，仅需替换想改的字段。`GET`、表单和 PNG 上传方式见[接口文档](../README.md#endpoints)。

| 顶层字段 | 输入与默认行为 |
| --- | --- |
| `model` | 上表对应的英文 ID。默认 `minimal`。兼容 `modelType`，二者同时存在时优先 `modelType`。 |
| `method` | `default` 内置皮肤、`mojang` 正版、`website` 皮肤站、`upload` 上传或 `url` 远程图片。 |
| `username`、`website` | 正版输入玩家名或 UUID。皮肤站需填写角色名和不带协议的域名，如 `littleskin.cn`。 |
| `skin`、`skinUrl` | `upload` 用表单文件、原始 Base64 或 PNG Data URL。`url` 输入服务端允许的完整 HTTPS 地址。 |
| `size` | 输出边长，单位 px。可选 `64`、`128`、`256`、`512`、`1024`、`2048`。`chibi` 默认 256，其余默认 512。 |
| `format` | `PNG`、`GIF`、`APNG`。开启动画的 `chibi` 默认 GIF，其他情况用 PNG。 |
| `phase` | 截取动画一帧时设 `format` 为 `PNG`。0 为开头，0.5 为中点，范围为 0 ≤ phase < 1。 |
| `code` | 8 位短码、MC1 分享码或含码的完整步骤。可单独覆盖皮肤、尺寸、格式和选项。 |
| `options` | 下文的模型与背景字段。兼容 `generateOptions`、`backgroundOptions`。 |
| `poseJson` | 仅限 `rig`。接收兼容的姿势对象、JSON 字符串或 3D MC1 完整码，最多 12,000 个字符。 |

- **皮肤来源**　省略 `method` 时按 `skin`、`skinUrl`、`username`、分享码身份、内置皮肤的顺序选择。角色名搭配 `website` 时查询皮肤站。分享码不会嵌入上传文件，想保留造型并使用示例皮肤可传 `"method":"default"`。
- **正版角色与短码**　`mojang` 接受 1–16 位英文字母、数字、下划线组成的玩家名，或带连字符或不带连字符的 UUID。若短码解析返回绑定的 UUID，且未指定 `method`、`username`、`skin` 或 `skinUrl`，API 会优先使用该 UUID 查询皮肤。短码解析和正版身份核验均需联网，详见[皮肤来源](../README.md#sources)。
- **覆盖顺序**　分享码决定模型和初始设置。`poseJson` 替换 3D 设置。之后依次应用 `generateOptions`、`backgroundOptions`、`options` 和顶层同名字段，靠后的值优先。3D 的整体旋转需写入 `options.model`，顶层 `model` 留给模型 ID。
- **输入格式**　JSON 中使用布尔值和数字。查询串和表单可用 `true`、`false`、`1`、`0` 表示开关，对象与数组应序列化为 JSON。颜色一律用 `#RRGGBB`，放进 URL 时将 `#` 编码为 `%23`。
- **文件大小**　PNG 最多 2 MiB，整个请求最多 3 MiB。宽度为 64 的整数倍，最大 1024 px，高度为宽度或其一半。旧版 64 × 32 皮肤没有单独的衣服外层。
- **响应**　成功时响应体是图片，分享码放在 `X-MCCAG-Code` 响应头。失败时先读取 HTTP 状态和 `error` 字段，避免将错误消息写成图片。
- **批量生成**　每次生成同时受请求次数、最终尺寸和帧数限制。遇到 `429` 或 `503`，按响应头 `Retry-After` 指定的秒数等待。见[默认额度与算例](../README.md#limits)。

## 画布与背景

以下字段都写在 `options` 里。未提供背景参数时沿用相应模型的配色。

| 字段 | 默认与范围 | 用法 |
| --- | --- | --- |
| `scale` | 30–250，单位 % | 人物缩放。复古风和 Q 版 GIF 默认 90，Q 版侧身 80，其余 100。 |
| `shape` | `square`、`circle`、`clear` | 方形、圆形、透明背景。圆形裁切包括人物、文字和阴影，圆外透明。Q 版侧身默认圆形。 |
| `bgStyle` | `solid`、`gradient`、`radial`、`pattern` | 纯色、线性渐变、放射条纹或图案。 |
| `colors` | 1 或 2 个颜色组成的数组 | 单色推断为纯色。双色推断为渐变，复古风推断为放射。建议同时传 `bgStyle`。 |
| `bgScale` | 默认 100，25–200 | 纯色或圆形最大 100。放射固定为 100。 |
| `angle` | 0–360° | 渐变或放射角度。渐变 0° 从左到右，90° 从上到下。 |
| `count`、`vignette` | 默认 16、20 | 放射条数 2–26，暗角深度 0–100。兼容 `stripes` 作为 `count` 的别名。 |
| `pattern` | 默认 `grass` | 设 `bgStyle` 为 `pattern` 时生效。 |

| 草地 | 樱花 | 蓝天 | 星空 | 沙漠 | 山地 |
| --- | --- | --- | --- | --- | --- |
| `grass` | `sakura` | `bluesky` | `nightsky` | `desert` | `mountains` |
| 雪山 | 村庄 | 下界 | 末地 | 丛林 | 木屋 |
| `snowy` | `village` | `nether` | `end` | `jungle` | `cabin` |

### 皮肤与外层

旧版 2:1 皮肤若整块帽子区域都不透明，渲染器会忽略这块历史占位色。新版方形皮肤保留独立的帽子和衣服外层。3D 手掌、脚底和袖口使用修正后的纹理方向，宽臂、细臂及高清皮肤沿用原参数。

| 字段 | 可选值 | 适用模型 |
| --- | --- | --- |
| `arms` | `auto` 自动、`wide` 宽臂、`slim` 细臂 | 新版 2D 侧身、两款 Q 版、3D。默认自动。 |
| `layer` | `raised` 立体、`flat` 平面、`off` 关闭 | 控制头部外层，默认立体。适用于不死图腾、新版 2D 侧身、两款 Q 版、3D。 |
| `coat` | `true` / `false` | 外套与袖子，默认开启。适用于新版 2D 侧身、两款 Q 版、3D。 |
| `coatLayer` | `raised`、`flat`、`off` | 不死图腾单独控制衣服外层，默认立体。 |

<a name="minimal"></a>

## 不死图腾 · minimal

`type` 支持 `full` 全身、`big-head` 半身和 `head` 头像，也接受 `half` 表示半身。`turnHead` 绕脖子旋转，`turnLA`、`turnRA` 控制左右臂，`turnLL`、`turnRL` 控制左右腿。各项默认 0°，范围 −180° 至 180°。`shadow` 控制投影，范围 0–100，默认 0。仅头像时衣服和四肢设置不参与绘制。

```json
{
  "model": "minimal",
  "method": "default",
  "size": 512,
  "format": "PNG",
  "options": {
    "type": "full",
    "turnHead": 12,
    "turnLA": -30,
    "turnRA": 18,
    "turnLL": -10,
    "turnRL": 10,
    "layer": "raised",
    "coatLayer": "flat",
    "shadow": 20,
    "bgStyle": "solid",
    "colors": ["#ffcecd"]
  }
}
```

<a name="vintage"></a>

## 复古风 · vintage

`type` 可选 `full` 或 `head`，默认全身。`turnHead`、`turnLA`、`turnRA` 的范围与不死图腾相同。`border` 默认 2，编辑器提供 1–5 px。`color` 控制描边，默认 `#171727`。

```json
{
  "model": "vintage",
  "method": "default",
  "size": 512,
  "format": "PNG",
  "options": {
    "type": "head",
    "border": 3,
    "color": "#233152",
    "turnHead": -8,
    "bgStyle": "radial",
    "count": 18,
    "angle": 20,
    "vignette": 15,
    "colors": ["#9fd9e8", "#fffaf0"]
  }
}
```

<a name="side"></a>

## 2D 侧身 · side

`type` 默认 `big-head`，可用 `half` 表示半身，`head` 只画头像。`facing` 选择 `right`（默认，向右）或 `left`（向左），会读取相应的侧面与手臂，保留正面图案的方向。旧分享码仍支持 `mirror` 水平镜像，显式传入 `facing` 时以朝向为准。`texture` 默认开启，控制身体明暗。`shadow` 控制人物投影，范围 0–100，默认 10，设为 0 可去掉投影。`originalModel` 默认关闭，打开后使用旧版裁切并忽略独立的外层选项。

```json
{
  "model": "side",
  "method": "default",
  "size": 512,
  "format": "PNG",
  "options": {
    "type": "half",
    "originalModel": false,
    "layer": "flat",
    "coat": true,
    "texture": true,
    "shadow": 10,
    "facing": "left",
    "bgStyle": "gradient",
    "colors": ["#c4c1ff", "#ffcee9"],
    "angle": 110
  }
}
```

<a name="sprite"></a>

## Q 版侧身 · sprite

`pose` 支持 `stand`、`reach`、`sit`、`one`、`squat`、`head`，默认 `stand`。`facing` 为 `left` 或 `right`，默认朝右。`texture` 默认开启，`shadow` 默认 100。`border` 默认 1，建议取 0、1 或 2。`ink` 默认 `#181826`。

```json
{
  "model": "sprite",
  "method": "default",
  "size": 512,
  "format": "PNG",
  "options": {
    "pose": "sit",
    "facing": "left",
    "arms": "auto",
    "texture": true,
    "shadow": 80,
    "border": 1,
    "ink": "#332944",
    "shape": "circle",
    "bgStyle": "pattern",
    "pattern": "sakura"
  }
}
```

<a name="chibi"></a>

## Q 版 GIF · chibi

| 字段 | 默认 | 用法 |
| --- | --- | --- |
| `animate` | `true` | 开启动画时用 `motion`。关闭后指定 `still` 并使用 PNG。 |
| `motion`、`still` | `wave`、`stand` | 动画和静态姿势的 ID 见下表。 |
| `pixelated` | `true` | 设为 `false` 时采用另一套人物比例、逐帧动作与时长。 |
| `speed` | 1 | 0.5–2 倍速，每档 0.25。 |
| `border`、`ink` | 1、`#38345e` | 描边粗细和颜色。建议 0–2 px。 |
| `floor` | `true` | 控制脚下的阴影。 |
| `caption`、`captionTop` | 空、`false` | 自定义文字最多 24 个 UTF-16 代码单元。默认显示在下方，设为 `true` 改到上方。 |
| `captionGap` | 0 | 人物与文字的间距，整数 0–50 px。小画布会自动收紧间距以保留人物。 |

像素动画每个循环有 16 帧。`pixelated: false` 时按动作使用不同帧数，例如 `wave` 有 2 帧，`turn` 有 32 帧。GIF 和 APNG 按同一套动作帧计量。`speed` 改变播放时间，帧数保持不变。只需要一张预览图时可传 `"format":"PNG"` 和 `phase`。

<details>
<summary>展开全部 39 种动画和 18 种静态姿势</summary>

| 字段 | 可选 ID，区分大小写 |
| --- | --- |
| `motion` | `idle`、`walk`、`diagonal`、`crouch`、`run`、`wave`、`shake`、`bow`、`clap`、`nod`、`laugh`、`cry`、`angry`、`shock`、`surprise`、`unsure`、`ok`、`no`、`circle`、`cross`、`jump`、`turn`、`sleep`、`skip`、`leap`、`dance`、`rain`、`apple`、`roll`、`chicken`、`balloon`、`happy`、`sing`、`mine`、`load`、`wait`、`spinLoad`、`spinWait`、`spin` |
| `still` | `stand`、`diag`、`cheer`、`hi`、`fist`、`head`、`leap`、`dance`、`rain`、`happy`、`sing`、`mine`、`bow`、`clap`、`cry`、`angry`、`load`、`wait` |

</details>

```json
{
  "model": "chibi",
  "method": "default",
  "size": 256,
  "format": "GIF",
  "options": {
    "animate": true,
    "motion": "wave",
    "speed": 1.25,
    "pixelated": false,
    "caption": "Hi!",
    "captionTop": true,
    "floor": true,
    "bgStyle": "pattern",
    "pattern": "grass"
  }
}
```

生成静态 PNG 时可以直接用下面的请求。保留动画并抓取特定时刻时，将 `animate` 设为 `true`，再传 `motion`、`format` 和 `phase`。

```json
{"model":"chibi","format":"PNG","options":{"animate":false,"still":"cheer","shape":"clear"}}
```

<a name="rig"></a>

## 3D 自定义 · rig

`view` 先应用预设，然后再应用传入的旋转、平移和缩放。只想保留导入的姿势时省略 `view`。坐姿预设已有弯曲角度，指定某一关节时请传完整数组。

| 视角 | `view` 编号 |
| --- | --- |
| 经典 · 头像 | `0` 正面头像、`1` 侧转头像、`2` 俯视头像 |
| 经典 · 全身 | `3` 正面全身、`4` 侧转全身、`5` 坐姿全身（默认） |
| 经典 · 迷你 | `6` 迷你挥手、`7` 迷你趴姿、`8` 迷你坐姿 |
| 动作 | `9` 挥手问好、`10` 向前跑、`11` 欢呼、`12` 敬礼、`13` 滑翔、`14` 单膝跪地 |
| 迷你 | `15` 举高高、`16` 蹦蹦跳、`17` 捧脸、`18` 坐姿招手、`19` 鞠躬、`20` 求抱抱 |
| 特写 | `21` 歪头、`22` 仰望、`23` 俯拍。均保留上半身 |

`GET /api/models` 返回的 `views` 为 24。`viewGroups` 按经典、动作、迷你、特写的顺序列出四组编号区间，每组含起点、不含终点。例如 `[9,15]` 表示编号 9 至 14。选定视角会重设关节、位置与缩放，保留表情、装备和灯光。

<a name="expressions"></a>

### 面部表情

`expression` 默认为 `none`，沿用皮肤原有的五官。其余 23 种沿用 V4.7 的像素图案和位置，五官默认根据当前皮肤自动取色。全部可用值见 `GET /api/models` 的 `expressions`。

| 表情 | 可用值 |
| --- | --- |
| 眼神 | `classic` 平视、`bright` 亮眼、`glance` 侧看、`closed` 闭眼、`sleepy` 犯困、`blank` 发呆 |
| 笑脸 | `smile` 眯眼笑、`wink` 眨眼、`laugh` 大笑、`grin` 露齿笑、`shy` 害羞 |
| 情绪 | `sad` 委屈、`cry` 流泪、`mad` 生气、`wow` 惊讶、`love` 心动、`stars` 星星眼 |
| 趣味 | `cat` 猫咪笑、`cool` 墨镜、`pout` 嘟嘴、`smug` 得意、`sweat` 冒汗、`dizzy` 晕乎乎 |

| 字段 | 默认值 | 用法 |
| --- | --- | --- |
| `faceX`、`faceY` | `0` | 整数 −100 至 100。横向正数向右，纵向正数向下。0 表示原始锚点。 |
| `faceScale` | `100` | 整数 55 至 125，单位为百分比。 |
| `faceCover` | `true` | 用遮盖色盖住原有五官，再绘制新表情。 |
| `faceManual` | `false` | 默认从皮肤自动取色，设为 `true` 使用指定颜色。 |
| `faceColor` | `#ffe1c4` | 格式 `#RRGGBB`。直接指定颜色时自动启用手动取色，显式传 `faceManual: false` 可恢复自动取色。 |
| `browColor`、`scleraColor`、`pupilColor` | 空字符串 | 眉毛、眼白、瞳孔独立取色。传 `#RRGGBB` 指定单项颜色，传 `""` 恢复自动取色。只影响带相应细节的表情。 |

下面的例子给角色配上赤狐铃耳和草莓奶油上衣，用「捧脸」姿势眨眼。

```json
{
  "model": "rig",
  "size": 512,
  "options": {
    "view": 17, "expression": "wink",
    "faceX": 4, "faceY": -6, "faceScale": 95,
    "helmet": "fox", "chestplate": "berry", "leggings": "berry", "boots": "berry"
  }
}
```

<a name="outfits"></a>

### 盔甲与服饰

`helmet`（头盔）、`chestplate`（胸甲）、`leggings`（护腿）、`boots`（靴子）可以独立设置。各部位默认 `none`，下表列出其余可用值。

| 部位 | 款式 | 可用值 |
| --- | --- | --- |
| 全部 | 盔甲 | `leather`、`chainmail`、`iron`、`copper`、`gold`、`diamond`、`netherite` |
| 全部 | 经典主题服装 | `santa` 圣诞、`fortune` 财神、`mage` 魔法师、`royal` 皇家、`panda` 熊猫、`sailor` 海军、`space` 宇航员、`bunny` 白兔 |
| 全部 | V4.7 新服饰 | `lion` 醒狮贺岁、`jade` 青龙游云、`fox` 赤狐祭典、`neon` 霓虹猫猫、`berry` 草莓奶油、`dino` 恐龙连帽 |
| 全部 | V4.7 新服饰 | `penguin` 极地企鹅、`bee` 蜜蜂花园、`detective` 格纹侦探、`pilot` 蒸汽飞行、`sakura` 樱花和风、`cosmos` 星月占星 |
| 仅头部 | 海龟壳、草帽、南瓜帽、猫耳耳机、学士帽、驯鹿角、高礼帽 | `turtle`、`straw`、`pumpkin`、`headphones`、`graduate`、`reindeer`、`tophat` |

例如 `{"view":7,"helmet":"santa","chestplate":"fortune","boots":"iron","headScale":140,"ambientColor":"#ddeaff"}`。要穿整套服装，将四个部位设为同一个主题值即可。

### 关节、物品与灯光

| 选项 | 范围或默认值 | 说明 |
| --- | --- | --- |
| `connectedJoints` | `true` | 平滑连接弯曲的肘膝。关闭时分段绘制，旧分享码默认关闭。 |
| `headScale`、`bodyScale` | 25–200，默认 100 | 分别指定头部和躯干的大小，单位为 %。 |
| `laScale`、`raScale`、`llScale`、`rlScale` | 25–200，默认 100 | 左臂、右臂、左腿、右腿的比例，单位为 %。 |
| `ambientColor` | `#ffffff` | 环境光颜色。`lightColor` 单独控制阳光颜色。 |
| `onlyHead` | 布尔值，随预设变化 | 仅绘制头部。 |
| `portrait` | 视角 21–23 默认开启 | 以头和上半身取景。要显示身体，请保留 `onlyHead: false`。 |
| `model`、`head`、`body` | `[X,Y,Z]` | 整体、头部和躯干姿态。三个值为整数角度，各轴 −180° 至 180°。 |
| `la`、`ra`、`ll`、`rl` | `[X,Y,Z,弯曲]` | 依次是左臂、右臂、左腿、右腿。第四项控制肘或膝，范围 0° 至 155°。 |
| `dx`、`dy` | −70 至 70，默认 0 | 以画布边长的百分比平移，正值向右、向下。 |
| `voxelLayer` | `true` | 将外层像素连到内层。头部外层及衣服是否显示由 `layer` 和 `coat` 决定。 |
| `laItem`、`raItem` | `none` 或 639–1304 | 左右手的物品编号。默认空手。`1153` 为三叉戟，使用与编辑器相同的立体长戟模型。 |
| `laItemScale`、`raItemScale` | 25–200，默认 100 | 两件物品独立缩放，单位为 %。 |
| `laGrip`、`raGrip` | `false` | 切换各自的握法。 |
| `laItemX`、`laItemY`、`laItemZ` | −180° 至 180°，默认 0° | 左手物品以掌心为支点，在所选握法上逐轴旋转，取整数度数。 |
| `raItemX`、`raItemY`、`raItemZ` | −180° 至 180°，默认 0° | 右手物品独立旋转，取整数度数。 |
| `laVisible`、`raVisible` | `true` | 控制左右手持物的可见性，保留物品编号。 |
| `sun`、`elevation` | 默认 −13°、42° | 水平光照角度 −180° 至 180°，仰角 −90° 至 90°。 |
| `ambient`、`light` | 默认 67、46 | 环境光与主光强度，均为 0–130。 |
| `ambientColor`、`lightColor` | 均为 `#ffffff` | 环境光与阳光的颜色，可分别设置。 |
| `shadows` | `true` | 计算模型表面的投影。 |
| `floor`、`floorColor` | `true`、`#171f43` | 地面阴影开关与颜色，头像模式不绘制地面阴影。 |
| `quality` | 0、1、2 | 低、中、高采样质量，默认 1。`size` 决定最终边长。 |
| `outlineWidth` | 0–50 | 整数，以 1024 px 画布为基准，导出时同比缩放。默认 0 关闭。只描人物、服饰和手持物组成的外轮廓，保留内部空隙。 |
| `outlineColor` | `#RRGGBB` | 描边颜色，默认 `#ffffff`。 |

```json
{
  "model": "rig",
  "method": "default",
  "size": 512,
  "format": "PNG",
  "options": {
    "view": 5,
    "head": [-10, -15, 5],
    "la": [-25, 0, -10, 35],
    "laItem": 742,
    "laGrip": true,
    "laItemScale": 90,
    "voxelLayer": true,
    "lightColor": "#ffedcf",
    "ambient": 67,
    "light": 55,
    "sun": -28,
    "elevation": 40,
    "shadows": true,
    "shape": "circle",
    "bgStyle": "gradient",
    "colors": ["#b5edff", "#f5d8ff"]
  }
}
```

### 从编辑器导入姿势

在「3D 自定义 → 参数化调节」点「导出参数」，将导出的原始对象放入 `poseJson`。原站姿势用 `skin`、`head`、`body`、`leftarm`、`rightarm`、`leftleg` 和 `rightleg` 表示关节，角度单位为百分之一弧度。普通 `options` 数组使用度数。导入后仍可通过 `options` 调整背景、灯光等。

```json
{
  "model": "rig",
  "poseJson": {
    "skin": [20, 50, 0],
    "head": [0, -10, 0],
    "rightarm": [60, 0, 20, 50],
    "rightitem": [742, 1],
    "onlyhead": 0
  },
  "options": {"shape":"clear","lightColor":"#ffeacf","quality":2}
}
```

<a name="examples"></a>

## 更多示例

### Node.js 批量生成

执行 `node examples/render.mjs`。脚本读取[六份请求体](../examples/requests.json)，依次请求，按返回的图片类型保存，并输出对应分享码。指定 `node examples/render.mjs rig ./renderer/Default.png` 可只渲染一个模型。脚本使用 `MCCAG_API_URL` 和 `MCCAG_API_TOKEN`，默认连接本机 3000 端口。

### Python 上传皮肤，再复用分享码

以下示例只用 Python 标准库。先在仓库根目录运行服务，再从另一个终端执行 Python 脚本。输入图片路径可换成自己的 PNG。

```python
from pathlib import Path
import base64, json, os
from urllib.request import Request, urlopen
from urllib.error import HTTPError

url = os.getenv("MCCAG_API_URL", "http://127.0.0.1:3000").rstrip("/") + "/api/generate"
headers = {"Content-Type": "application/json"}
if token := os.getenv("MCCAG_API_TOKEN"):
    headers["Authorization"] = "Bearer " + token

def render(payload, path):
    request = Request(url, data=json.dumps(payload).encode(), headers=headers)
    try:
        with urlopen(request, timeout=60) as response:
            Path(path).write_bytes(response.read())
            return response.headers["X-MCCAG-Code"]
    except HTTPError as error:
        raise RuntimeError(error.code, error.read().decode()) from error

skin = base64.b64encode(Path("renderer/Default.png").read_bytes()).decode()
code = render({"model": "side", "skin": skin, "options": {"mirror": True}}, "side.png")
render({"code": code, "skin": skin, "options": {"shape": "clear"}}, "transparent.png")
```

### 常见问题

- **只想换皮肤**　传 `code` 和新的 `skin`。使用正版 ID 时传 `code`、`method: "mojang"` 和 `username`。
- **静态姿势返回 400**　如果分享码里保存的是 GIF，改成静态时也要把顶层 `format` 改成 `PNG`。
- **角色查不到**　403 表示正版 ID 受到使用限制，请停止自动重试。404 表示需要检查角色名、站点或皮肤资源。502 表示上游服务或连接出了问题，可稍后重试。
- **连续请求返回 429 或 503**　429 表示单一来源达到限额。503 可能来自进程额度、两个并发名额、本机减负或短码解析服务。先查看 `error`，再按 `Retry-After` 等待。单进程每次只渲染一张，批量任务可按顺序提交。
- **需要最新枚举**　调用 `GET /api/models` 获取模型、边长、动作、物品范围、`viewGroups`、`expressions`、`faceRanges`、`outfits` 和 `armorSlots`。校验规则见 [parameters.js](../parameters.js)，默认值见 [render.js](../renderer/render.js)。
