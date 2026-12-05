# Yike Nail

美甲灵感收藏库。底部胶囊在「细心挑」瀑布流和「随心选」之间切换。每张图片可以单独加入「想做」，也可以从图片打开小红书原帖。笔记详情保留标题和正文。[打开 Yike Nail](https://1normalguy.github.io/Yike_nail/)

## 本地采集

需要 Node.js 22.12+、Python 3.10+ 和 Git。在仓库目录运行 `./start_studio.sh`，会安装依赖并打开本地管理台。默认前端端口为 `5173`，API 端口为 `8765`，终端会显示实际地址。

在「采集」可粘贴小红书分享文字、笔记链接，或按关键词采集。每篇之间随机等待 1–3 秒，每处理 10 篇休息 60 秒。采集拿到笔记详情并成功读取整组图片后自动入库。展示端会自动刷新本地数据。视频类型标注为「视频封面」。

在本地管理台的「采集」页可以启动或停止自动采集。工作台重启后会恢复上次选择。默认先搜索「美甲 本甲」，再依次追加「简约」「轻透」「秋冬」「猫眼」轮询。每个关键词处理最多 10 篇新笔记后轮到下一个。轮完一圈没有新笔记会等待五分钟。输入自定义关键词时会持续搜索该关键词。

遇到临时网络和频率限制时会延后重试。如果小红书要求重新登录或验证，管理台会显示原因。可在管理台扫码登录，或粘贴当前浏览器中已有的登录 Cookie。

小红书搜索、登录、分享链接和图片下载统一使用本地 HTTP 转发，默认地址为 `http://127.0.0.1:7897`。启动前可通过 `YIKE_XHS_PROXY` 指定另一个本地端口。采集时需要代理服务将这些请求转发到代理节点。转发失败会显示错误，自动采集按网络错误退避。

## 持续采集和每小时同步

在两个终端分别启动以下命令，也可以交给系统服务管理。两条命令使用同一个 API 端口。

```bash
YIKE_API_PORT=8766 YIKE_CONTINUOUS=1 ./start_studio.sh --no-open
YIKE_API_PORT=8766 .venv/bin/python scripts/hourly_push.py
```

同步脚本持续运行。每小时检查一次灵感库，有改动时提交并推送到 `1NormalGuy/Yike_nail` 的 `main`。同步失败会保留本地改动，下次检查会重试。加上 `--once` 可以立即检查一次。推送会触发 GitHub Actions 更新网站，Git 凭据使用本机配置。工作台的「发布」页会显示上传进度，并在核对线上数据后标记已上线。[GitHub Pages 工作流文档](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

## 数据

- `web/public/data/nails.json` 和 `web/public/media/nails/` 存放正式条目和 WebP。
- `web/public/data/taxonomy.json` 存放风格、甲型、氛围分类和推荐关键词。
- `server/.local/` 存放采集临时文件、备份和本机服务日志。`server/.secrets/` 存放本地登录状态。
