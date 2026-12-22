# MCCAG V4.0 渲染 API

用 [MCCAG 网页编辑器](https://github.com/MCCAG/MCCAG-v4) 的六种模型生成 Minecraft 头像。可以直接传入网页中的 MC1 分享码，或使用玩家名、皮肤站和 PNG 文件。服务端使用 Node.js 和 @napi-rs/canvas，独立运行。使用网页编辑器无需部署本服务。

## 启动

安装 Node.js 22 或更新版本，在仓库目录内执行以下命令。

```sh
npm ci --ignore-scripts
npm test
npm start
```

默认监听本机 3000 端口。中文动图文字需要系统安装中文字体。也可以使用带有 Noto CJK 字体的容器。

```sh
docker build -t mccag-v4-api .
docker run --rm -p 127.0.0.1:3000:3000 mccag-v4-api
```

## 生成头像

以下示例可在已启动的本机服务上运行。第一个示例使用内置皮肤，第二个使用网页分享码，第三个上传自有皮肤。

```sh
curl -f 'http://127.0.0.1:3000/api/generate/rig?view=5&voxelLayer=true&size=512' -o pose.png
curl -f -H 'Content-Type: application/json' -d '{"code":"MC119V7I","size":256}' http://127.0.0.1:3000/api/generate -o avatar.png
curl -f -F 'skin=@renderer/Default.png' -F 'modelType=chibi' -F 'motion=wave' -F 'caption=Hi' -F 'format=GIF' http://127.0.0.1:3000/api/generate -o wave.gif
```

| 入口 | 用途 |
| --- | --- |
| `GET /health` | 运行状态与版本 |
| `GET /api/models` | 模型、尺寸、图案、姿势、动图和物品编号范围 |
| `GET /api/generate` | 通过查询参数渲染 |
| `GET /api/generate/side/mojang/Notch` | 按模型、来源和玩家名渲染 |
| `POST /api/generate` | 接收 JSON、表单、multipart 文件或 image/png 原始数据 |

成功时直接返回图片，响应头 `X-MCCAG-Code` 提供相应分享码。分享码可能含玩家名和皮肤站域名，上传的皮肤不会嵌入分享码。建议用 POST 传入含玩家信息的参数，避免出现在访问日志的 URL 中。

### 常用字段

- `model` 或 `modelType` 可填 minimal（不死图腾）、vintage（复古风）、side（2D 侧身）、sprite（Q版 侧身）、chibi（Q版 GIF）、rig（3D 自定义）。
- `size` 支持 64、128、256、512、1024、2048，单位为像素。默认静态模型 512，chibi 256。chibi 允许 PNG、GIF、APNG，其他模型输出 PNG。使用 `phase` 在 0 到 1 之间选取动图的一帧，不含 1。
- `code` 接收 MC1 分享码或完整分享步骤。模型以码中记录为准，可另传尺寸、格式和设置。传入 `method=default` 可改用示例皮肤。
- `options` 可传网页模型设置，另支持 `generateOptions` 和 `backgroundOptions`。表单中用 JSON 字符串，JSON 请求中用对象。背景 `shape` 支持 square、circle、clear。3D 模型还可用 `poseJson` 传入「参数化调节」导出的 JSON。
- 兼容第三代常用生成路径。默认背景、缩放与其他参数采用第四代的模型预设。第三代的缓存管理接口没有迁移。

```json
{
  "model": "rig",
  "size": 512,
  "options": {
    "view": 5,
    "voxelLayer": true,
    "laItem": 742,
    "lightColor": "#ffe1cb",
    "shape": "circle",
    "bgStyle": "gradient",
    "colors": ["#b5edff", "#f5d8ff"]
  }
}
```

### 皮肤来源

| method | 相关字段 |
| --- | --- |
| default | 内置示例皮肤 |
| mojang | username 为玩家名或 UUID，通过 Minotar 读取皮肤 |
| website | website 为皮肤站域名，username 为角色名，需支持 CSL |
| upload | skin 为上传的 PNG 文件或 Base64 字符串，最大 2 MiB |
| url | skinUrl 为允许来源的 HTTPS 图片地址 |

PNG 的宽度为 64 的整数倍，最大 1024，高度为宽度或其一半。单次请求体上限 3 MiB。错误响应为 JSON，常见状态码有 400、401、404、413、415、502、503。单进程一次处理一个渲染任务，收到 503 时请稍后重试。

### 部署选项

- 使用环境变量 `HOST`、`PORT` 指定监听地址和端口。面向公网时建议通过 HTTPS 反向代理提供服务，并在代理处限制请求频率。
- 可用 `MCCAG_API_TOKEN` 设置服务端令牌。启用时，除健康检查外，客户端请求需携带 `Authorization: Bearer <token>`。默认没有令牌，请勿将令牌写入前端或提交到仓库。
- `MCCAG_SKIN_SITES` 默认为 littleskin.cn，`MCCAG_IMAGE_HOSTS` 默认为 textures.minecraft.net,minotar.net。可配置为逗号分隔的可信公网域名，远程读取只使用 HTTPS，遇到重定向会停止。

## 同步渲染代码

仓库已包含渲染所需的文件。维护时可执行 `node sync-renderer.js ../MCCAG-v4` 从相邻的前端仓库更新渲染模块、默认皮肤和物品图集，再执行 `npm test`。同步脚本把浏览器 Canvas 创建方式替换为 Node.js 实现，并排除网页下载按钮的逻辑。

沿用 MCCAG 前端的 GPL-3.0 许可。gifenc 使用 [MIT 许可](renderer/gifenc.LICENSE.txt)。Minecraft 名称及相关素材归各自权利人所有。
