# 环球日报 · Global Daily

> 每天一节世界历史课，每晚一份全球要闻晚报，还有一张会动的历史地图。

一个**纯静态**的历史 + 新闻阅读站：Vite + React + TypeScript，部署在 GitHub Pages，不需要服务器、不需要数据库。内容以 JSON 文件的形式放在 `public/data/` 里，由 GitHub Actions 每天定时生成并自动提交。

---

## 一、项目简介

### 1. 世界历史长卷（编年卷）

从公元前 3000 年到今天，共 **45 课**（可继续扩展），按「四条文明线 + 六个时代」编排：

- **四条文明线（lane）**：中国（`china`） / 西亚·北非·南亚（`west`） / 欧洲·草原（`europe`） / 非洲·美洲（`americas`）
- **六个时代（period）**：文明起源（前3000—前771）、轴心与古典（前770—公元200）、帝国与信仰（200—600）、中世纪（600—1500）、近代（1500—1900）、现代（1900—今天）

每一课都有入门版与进阶版两段文字，可标记「已掌握」、可收藏，可展开**完整版长文**（带小标题的深度正文 + 插图 + 课后思考题，支持**延伸书单**与**参考资料**），还能整篇朗读。目前第 1、2、3、21、33、43–55 课共 18 课拥有 6500–9000 字、18–19 块的深度长文，每篇含 2–3 张原创 SVG 示意图、5–6 本延伸书与 2–4 条出处；其中第 1、2、3 课由旧版完整版升级而来。第 43（萨珊波斯）、44（阿克苏姆）、45（海地革命）课为同规格深度样课，地域线同步拆为四条；课目可用 `fx` 字段手工指定文明滤镜（见 `src/lib/civFx.ts` 的 `lessonFx`）。课程抽屉的关闭按钮改为悬浮在右上角，长文翻到底部也能一键关闭；进阶版与完整版的长段落都会按句自动拆成约 130 字的小段，进阶版小标题自动加粗；完整版的插图会按 `after` 穿插在对应关键段落之后（未指定时均匀分布，不再堆在文末）。编年卷顶部有**课程检索**（吸顶、实时过滤，可按课名、摘要、标签、年代、地域、课号搜索，命中标题高亮、结果计数、与地域/断代/已学/收藏筛选叠加）；「第 N 课」展示编号由 `year` 实时计算（越新的课编号越大），与稳定的内部课号解耦，往任意年代插入新课不会再让旧课跳号。

### 2. 环球晚报 / 一周回望

- **今日晚报**：头条 + 今日简报（军事、国际、财经、科技、社会、体育、文化等），头条可展开「一图看懂」——事情经过 / 各方立场 / 接下来看什么。
- **一周回望**：把这一期的条目做领域分布条形图，底部留一个去「自测」的轻量入口。
- **关键词追踪**：最多 12 个词，命中的标题和正文自动高亮。
- **睡前语音版**：用浏览器自带的中文语音合成朗读头条 + 前 7 条简报，0.8× / 1× / 1.25× 三档语速，朗读时当前条目会同步高亮。

### 3. 知识自测（可选）

- 独立入口：底部 Dock 的「自测」，不占用晚报/周报的阅读流程，不强制、不打卡。
- 从编年卷的课程里随机出 5 道小题（年份 ↔ 事件），答完给一句解析和本次分数环；分数不保存、不排名、不计入学习进度。
- 题目范围可切换「只考学过的 / 全部随机」：在编年卷标记 5 课「已掌握」后解锁「只考学过的」。
- **结果页逐题回顾**：列出本次 5 道题的题目、对错、你的答案 / 正确答案与解析，并附「第 N 课 · 标题」来源链接，点击直接打开该课的详情抽屉。
- **错题本**：答错的题自动收进本页的「错题本」标签（存在 localStorage `hqd:v2:wrongbook`），每条都能一键跳回来源课，学会后手动点「学会了 · 移除」划掉；错题本不催复习、不影响学习进度。
- 题目与解析全部来自 `public/data/timeline.json`，纯前端生成，**不消耗任何 AI token**。

### 4. 文明地图集

- **关系图**：一张手绘风格的世界底图，文明节点之间用不同颜色/线型的连线表示战争、贸易、技术传递、人口迁徙等关系，关系线是流动的虚线动画。
- **时代叠化**：同一张地图上叠两个时代（蓝色 = 左侧时代，朱红 = 右侧时代），拖动滑块看权力重心如何转移；点任一标注会聚焦并显示它的经纬度与所属时代。
- **今日坐标**：当天晚报里涉及的地点会标在地图上，点击可看新闻摘要与它关联的那一课历史。
- **3D 地球（v4，默认视图）**：进入地图集默认看到的就是 three.js 实时渲染的 3D 球体，带大气光晕、轨道星尘、弧线流光与节点脉冲，拖动时镜头缓动。26 个文明节点、25 条关系（战争 / 贸易 / 技术传递 / 民族迁徙）以彩色弧线连在球面上；可按断代筛选、拖动旋转、滚轮或双指缩放，点一个文明显示它的简介、关联与对应课程。另保留「文明图谱 / 古今对照 / 今日之地」三个平面视图随时切换。three.js 走独立懒加载分块，首屏不下载。若浏览器关闭了 WebGL（部分系统省电/极简模式），会显示降级提示，可切到「文明图谱」看同样的关系。

### 5. 离线可读

注册了 Service Worker：页面导航网络优先、断网回退缓存；数据 JSON 采用 stale-while-revalidate；静态资源缓存优先。后台更新，字体和图片在首次加载后即可离线阅读。

---

## 二、视觉效果亮点

- **中式报纸质感**：宣纸底色 + 纤维噪点 + 墨色正文 + 朱红印章色点缀，标题用衬线体（宋体系），英文小标签用大字距小字号排版。
- **报头（Masthead）**：竖排「环球日报」印章徽标 + 中英双语栏目名（CHRONICLE · 编年卷 / EVENING POST · 晚报 / ATLAS · 地图集 / SELF CHECK · 自测）。
- **纸卡 + 光泽扫过**：卡片悬停时会有一道高光斜扫过（sheen），模拟纸张反光。
- **纸面氛围（v4）**：整站覆盖一层极淡的纸面氛围（canvas 绘制）：缓慢飘浮的金尘、纸纤维、点击时的墨色涟漪与光标一点的暖光晕；关闭动效或系统减弱动态效果时自动不显示。
- **进场动效**：页面切换有淡入上移，卡片列表逐条错峰浮现（reveal），首屏加载有骨架屏 shimmer。
- **v5 完整版阅读体验**：完整版支持 `books`（延伸书单：书名/作者/推荐理由/难度标签）与 `sources`（参考资料，可带外链）字段；配图可带 `credit` 署名；插图支持原创 SVG 示意图（`public/data/lessons/img/L*.svg`）；`images[].after` 指定插图插在正文第几块之后（0 起），缺省时按比例均匀插入正文，不集中堆在文末。长段落（进阶版与完整版）在前端按句自动拆成约 130 字的小段，进阶版小标题行以短行判定并加粗，便于手机阅读。课程抽屉右上角关闭按钮 `position: sticky`，滚到正文最底部仍然可见可点。
- **课程抽屉高级动效（v4）**：文件 `src/components/sheet-motion.css`（独立文件，不影响其他样式）。入场：纸页自纸底浮起 + 微缩放 + 去模糊 + 渐显，遮罩柔化，标题/摘要/标签/按钮分块错峰 0.10–0.40s 浮现，顶部有光带与暖金尘光；退场：纸页下沉 + 微缩 + 渐隐 + 轻模糊 0.4s 后卸载，不再是生硬的底部弹出。关闭动效或系统减弱动态效果时自动退回即时开关。
- **开卷序章（v3，v4 升级）**：每个浏览器会话第一次打开时先进入墨色开卷画面——远山、墨雾、3D 浑天仪（古金环、墨玉球、朱珠，three.js 实时旋转，带星点与光晕）、金尘与一句随机历史名句（16 句，含外文原文与出处），轻触任意处「展卷」进入主界面；同一会话内不再重复。继续学习卡片右侧也嵌了一枚小浑天仪，与序章呼应（均隐藏于关闭动效 / 未启用 WebGL 时自动退回纯装饰）。
- **动效开关**：报头右上角「动效开 / 动效关」一键切换，偏好存在 localStorage（`hqd:effects`）。关闭后所有动画、风沙转场、滚动揭示立即停止，卡片内容直接可见；系统开启「减弱动态效果」时同样自动生效。
- **文明主题色（v4，原 v3 文明滤镜升级）**：15 种文明器物滤镜（中国·水墨、两河·泥板、古埃及·莎草、希腊·陶瓶、近代欧洲·铜版、现代·铅印……）不再只是淡纹样：时间线卡片、课程抽屉、自测题卡整卡套上各自的文明主题色——渐变底、4px 同色左边线、同色标题/年号/标签/悬停阴影，纹样水印按文明区分，卡片之间一眼可分，不再是清一色的黄色。中国课偏朱红宣纸、日本课偏浮世绘蓝、近代欧洲课偏铜版青绿、罗马课偏碑铭紫、现代课偏铅印墨灰，其余文明（两河泥板褐、埃及莎草金、波斯星盘青、印度贝叶橙、希腊陶瓶赭、中世纪花窗莓、草原风沙黄、美洲石雕绿、安第斯织纹玫红、非洲岩画棕）各有独立主色，具体色值见 `src/lib/civFx.ts` 的 `FX_LIST`（15 种）。
- **风沙转场（v3，v4 放慢）**：切换底部标签时一道斜向沙幕扫过屏幕（约 1 秒，已放慢到看得清），新页面在沙幕后换好；关闭动效时完全不出现。
- **3D 地球（v4）**：地图集默认视图，带大气光晕 / 轨道星尘 / 弧线层次 / 节点脉冲，见上文第 4 节。
- **时间轴**：中间一条细轴（滚动时从上方「墨线生长」），节点圆点会呼吸脉动并带一圈文明色涟漪，已掌握的课程轴线与圆点变为玉绿色；课程卡左侧用所属文明线的颜色做竖条，悬停时整卡染上对应滤镜的底色。
- **头条 Hero**：深墨底 + 金色装饰线，「一图看懂」用可展开的三张洞察卡（带 ①②③ 圆形序号）。
- **仪表盘小构件**：学习进度条、已学/已收藏/时代数统计胶囊、继续学习卡片、分数环、领域分布条形图、语音播放电平条（10 根跳动小柱）。
- **地图**：手绘海岸线 SVG、阴影滤镜、经纬网格、发光海面、流动虚线的关系边、脉冲扩散的标注点、缩放/拖拽/双指捏合。
- **移动端适配**：底部四键 Dock（编年卷 / 晚报 / 地图集 / 自测），详情用底部抽屉（sheet）弹出，可滑动关闭，支持安全区域（safe-area）适配；桌面端两侧会出现卷轴装饰。
- **无障碍**：尊重 `prefers-reduced-motion`，关闭动画；交互元素带 aria 标注与键盘操作。

---

## 三、本地运行

需要 **Node.js 22 或更高版本**（仓库里的 `package.json` 用的是 ESM + Vite 7）。

```bash
# 1. 安装依赖
npm install

# 2. 本地开发（默认 http://localhost:5173）
npm run dev

# 3. 生产构建（产物在 dist/）
npm run build

# 4. 本地预览构建结果
npm run preview
```

> `npm run build` 会先跑 `tsc --noEmit` 做类型检查，再跑 Vite 打包。类型不过构建就会失败。

---

## 四、部署到 GitHub Pages

> 本项目当前已部署在：<https://sorakado3.github.io/global-daily/>（每次推送到 `main` 由 GitHub Actions 自动构建发布；仓库已启用 Pages，Source = GitHub Actions）。

### 步骤

1. 在 GitHub 上新建一个仓库（建议名 `global-daily`），设为 Public。
2. 把本地代码推上去：

   ```bash
   git remote add origin https://github.com/<用户名>/global-daily.git
   git branch -M main
   git push -u origin main
   ```

3. 打开仓库 **Settings → Pages**，**Source** 选择 **GitHub Actions**（不是 “Deploy from a branch”）。
4. 第一次 push 会自动触发 `.github/workflows/deploy.yml`，跑完大约 1~2 分钟，网址就是：

   ```
   https://<用户名>.github.io/global-daily/
   ```

5. 之后每次推 main 都会自动重新部署。

### 关于 vite base

`vite.config.ts` 里写死了 `base: '/global-daily/'`，因为站点挂在 GitHub Pages 的**子路径**下。如果你的仓库名不是 `global-daily`，或者你想把站点放在域名根目录，需要同步改这一行：

- 仓库改名 → 把 `base` 改成 `/<新仓库名>/`（`public/sw.js` 与 `index.html` 里的资源前缀在构建时会自动跟随 `base` 注入，无需手改）
- 想放根目录（如 `https://<用户名>.github.io/`）→ 改成 `base: '/'`，同时 `public/manifest.webmanifest` 里的 `start_url` / `scope` 也要改。

自定义域名（CNAME）也可以用：在 `public/` 下放一个 `CNAME` 文件写上你的域名即可；仓库设置里仍保持 Source = GitHub Actions。

---

## 五、每日自动更新怎么工作

仓库里有两个工作流：

| 文件 | 名字 | 触发时机 | 干什么 |
|---|---|---|---|
| `.github/workflows/deploy.yml` | Deploy to GitHub Pages | push 到 main、手动触发 | 构建并发布站点 |
| `.github/workflows/update-content.yml` | Update content (daily) | 每天 cron、手动触发 | 生成内容 → 提交数据 → 构建 → 发布 |

### update-content.yml 的流程

1. **定时**：`cron: "0 12 * * *"`（UTC 12:00 = **北京时间 20:00**）。注意 GitHub 的 cron 是 UTC，定时任务实际触发时间常常会延迟几分钟到几十分钟。
2. **生成内容**：跑 `node scripts/generate-news.mjs` 生成当天晚报；课程 `node scripts/generate-lesson.mjs` **默认只在手动触发时才会跑**（避免时间线被 AI 课塞满）。
   **零 token 兜底**：如果没配 `DEEPSEEK_API_KEY`（或模型这一步失败没产出当天文件），会自动改跑 `node scripts/update-from-rss.mjs`，抓公开 RSS 汇总当天晚报——不调用任何模型、不花一分钱，内容为源站标题+摘要原文。想换源可在仓库 Variables 里配 `RSS_FEEDS`（逗号分隔；默认中新网综合/国际 + 少数派 + IT之家）。
3. **提交数据**：`git add public/data`，有变化才 commit（消息形如 `chore: update daily content 2026-01-01`）并 push；没变化就跳过提交。
4. **构建发布**：`npm run build` → 上传 `dist` → `actions/deploy-pages@v4` 发布。

两个工作流都用 `concurrency: group: pages`、`cancel-in-progress: false`，所以同一时刻只会有一个部署在跑，不会互相打架。

### 需要配置什么

去仓库 **Settings → Secrets and variables → Actions**：

**必须**（作为 Secret）：

| 名称 | 说明 |
|---|---|
| `DEEPSEEK_API_KEY` | 模型接口的 API key（DeepSeek 或任意 OpenAI 兼容服务） |

**可选**（作为 Secret 或 Variable 都可以，工作流里两者都读，Secret 优先）：

| 名称 | 默认值 | 说明 |
|---|---|---|
| `LLM_BASE_URL` | `https://api.deepseek.com/v1` | 接口根地址 |
| `LLM_MODEL` | `deepseek-chat` | 模型名 |
| `DEEPSEEK_MODEL` | 同上 | 模型名（优先级更高） |

> **没有配置 key 也不会报错**：工作流会打印一条提示并跳过生成这一步，站点照常构建部署。

### 手动触发

在 **Actions → Update content (daily) → Run workflow**，可以带两个开关：

- `news_force`：强制重新生成当天晚报（覆盖已存在的文件）
- `lessons`：同时生成一节新的历史课（默认关闭）

---

## 六、怎么少花钱 / 零成本更新

### 方案 1：GitHub Actions 免费额度 + 极便宜的 API key（推荐）

- **公共仓库的 GitHub Actions 是完全免费的**（不限额度）；私有仓库免费额度是每月 2000 分钟，Ubuntu runner 1 分钟。
- 每天跑一次 job，耗时通常 1~2 分钟，一个月大约 30~60 分钟，**免费额度绰绰有余**。
- DeepSeek 之类的国产模型一次「一篇晚报」的调用大概在几千 token 量级，按各家当时的定价，单次成本大约**几厘到几分钱**，一个月合计通常**一两块钱以内**（具体以模型官方定价页为准，价格会变）。
- 也就是说：**一年下来通常不到几十块钱**。

### 方案 2：用免费额度的 OpenAI 兼容模型

例如硅基流动等平台提供的免费/低价模型，只要它兼容 `/v1/chat/completions`，就能直接换过去：

```bash
export LLM_BASE_URL="https://api.siliconflow.cn/v1"
export LLM_MODEL="Qwen/Qwen2.5-7B-Instruct"
export LLM_API_KEY="你的 key"
node scripts/generate-news.mjs
```

注意：**免费模型输出 JSON 的稳定性通常不如商业模型**，可能出现字段缺失或多余文字。脚本对此做了三层保护——

1. 优先用 `response_format: { type: 'json_object' }`；接口不认这个参数时会自动去掉重试一次；
2. 解析失败时尝试从 Markdown 的 json 代码块里把 JSON 抠出来；
3. 必填字段缺失（头条标题/正文、简报条数不足 7 条、时间线/立场/关注点为空等）会**直接报错退出，不写任何文件**，不会把坏数据写进仓库。

即使真写坏了，回滚很简单：`git revert` 那次 commit 即可。

### 方案 3：纯静态零成本，自己动手

完全不用 AI：

- 每周或每天手动编辑 `public/data/news/<日期>.json`，格式照抄现有一期即可，然后提交 push，`.github/workflows/deploy.yml` 会自动重新发布。
- 也可以把 `update-content.yml` 的生成步骤删掉，只保留「构建 + 发布」，零成本零依赖。

### 方案 4：不用 LLM，抓 RSS 自动更新（已内置）

`scripts/update-from-rss.mjs` 是内置的零 token 更新脚本：从公开 RSS 拉标题和摘要，自动去重、按事件聚类（同一热点新闻最多留一条）、分类（国际/军事/财经/科技/社会/体育/文化），再写进和 AI 版完全相同的 `public/data/news/<日期>.json` 与 `index.json`。**不调用任何模型、不需要任何 API key**。

- 定时工作流 `update-content.yml` 已经接好：没配 `DEEPSEEK_API_KEY` 时会自动跑这个脚本；配了 key 但模型失败时也会兜底。
- 默认源：中新网综合 + 中新网国际 + 少数派 + IT之家。要换源：`RSS_FEEDS="url1,url2"`（本地环境变量或仓库 Variables 都行）。
- 手动跑：

  ```bash
  node scripts/update-from-rss.mjs --dry-run          # 只预览不写文件
  node scripts/update-from-rss.mjs --date 2026-01-01  # 指定日期（默认今天，Asia/Shanghai）
  node scripts/update-from-rss.mjs --force            # 覆盖当天已存在的文件
  RSS_FEEDS="https://a.com/rss.xml,https://b.com/feed" node scripts/update-from-rss.mjs
  ```

- 说明：RSS 版只有标题+摘要原文，没有 AI 版的「解说 / 一图看懂 / 配图建议」；地图集「今日之地」会自动沿用 `atlas.json` 里上一次的 `todayPlaces`。想两者兼得：先配 `DEEPSEEK_API_KEY` 走 AI 版，不配就自动走 RSS 版。

### 成本估算小结（粗估）

| 方案 | 每月花费 | 备注 |
|---|---|---|
| Actions + DeepSeek | 约 0.5~2 元 | 以模型官方定价为准，价格经常调整 |
| Actions + 免费模型 | 0 元 | JSON 稳定性较差，有校验兜底 |
| 手动改 JSON | 0 元 | 最省心但最费人力 |
| RSS 抓取（已内置 `update-from-rss.mjs`） | 0 元 | 免模型，标题+摘要原文，工作流自动兜底 |

---

## 七、手动生成命令

```bash
# 生成当天（Asia/Shanghai）晚报
node scripts/generate-news.mjs

# 指定日期重新生成（覆盖已有文件）
node scripts/generate-news.mjs --date 2026-01-01 --force

# 只预览、不写文件
node scripts/generate-news.mjs --dry-run

# 零 token：从公开 RSS 汇总当天晚报（不调用模型）
node scripts/update-from-rss.mjs
node scripts/update-from-rss.mjs --dry-run
node scripts/update-from-rss.mjs --date 2026-01-01 --force

# 生成一节新的历史课
node scripts/generate-lesson.mjs

# 一次生成多节课（写进 timeline.json 与 lessons/）
node scripts/generate-lesson.mjs --count 3

# 课程脚本同样支持 --dry-run
node scripts/generate-lesson.mjs --dry-run
```

也可以用 npm 脚本：`npm run gen:news`、`npm run gen:lesson`。

本地运行前先设好环境变量：

```bash
# macOS / Linux
export DEEPSEEK_API_KEY="sk-xxxx"
# Windows PowerShell
$env:DEEPSEEK_API_KEY="sk-xxxx"
```

---

## 八、数据文件说明

所有数据都是纯 JSON，前端直接 fetch 读取，**改完提交即可生效，不需要重新构建数据层**。

| 文件 | 内容 | 谁在用 |
|---|---|---|
| `public/data/timeline.json` | `periods` / `lanes` / `lessons`。`lessons` 是全部课程条目（id、year、lane、period、lesson、title、summary、intro、advanced、dimensions、dynasties、thought） | 编年卷、课程抽屉、地图关联 |
| `public/data/atlas.json` | `periods` / `map`（世界底图 path）/ `linkTypes` / `civs`（文明节点）/ `links`（关系边）/ `eras`（时代图层）/ `todayPlaces`（今日坐标） | 地图集 |
| `public/data/news/index.json` | 晚报索引数组：`{ date, issue, field, title, file }`，按日期倒序，最新在前 | 晚报归档条、期数 |
| `public/data/news/<日期>.json` | 单期晚报：`date` / `headline`（含 `extra.timeline`、`extra.stances`、`extra.watch`）/ `list` / `places` | 晚报正文、地图今日坐标 |
| `public/data/lessons/index.json` | `{ available: [{ lesson, title }] }`，列出**已具备完整版长文**的课程 | 课程抽屉的完整版入口 |
| `public/data/lessons/<课号>.json` | 单课完整版：`lesson` / `title` / `blocks`（`h` + `p`）/ `images`（`src` + `caption` + 可选 `credit` + 可选 `after`（插在正文第几块之后，0 起））/ `thought` / 可选 `books`（`title`/`author`/`note`/`level`）/ 可选 `sources`（`title`/可选 `url`） | 课程抽屉「完整版」 |
| `public/data/lessons/img/L*.jpg` `L*.svg` | 各课插图（jpg 历史配图 / svg 原创示意图） | 完整版配图 |

**年份写法约定**（timeline 与 lessons 都一样）：`year > 0` 表示公元前（`3000` = 前3000年），`year === 0` 表示公元1年，`year < 0` 表示公元 N 年（`-2019` = 公元2020年）。

**怎么新增一节课 / 编号规则**：

- `lesson`（以及 `id` 如 `L21`）是**稳定的内部课号**：文件名 `lessons/<lesson>.json`、`lessons/index.json` 登记、已学/收藏（按 `id` 存储）、地图里的 `lesson` 引用都靠它，永不重排。往任意年代加课，直接分配下一个空闲内部课号（如 `L43` / `lesson: 43`），把 `year` 填成对应年份即可，它在编年卷的位置由 `year` 自动排出。
- 界面上的「第 N 课」是**展示编号**，由 `src/lib/data.ts` 的 `displayNoOf()` 按年份实时计算（越新的课编号越大）；插入新课后，只有比它更新的课会顺延 +1。
- 步骤：① 在 `public/data/timeline.json` 的 `lessons` 里追加条目（含 `intro`/`advanced`/`dimensions`/`dynasties`/`thought`）；② 如需完整版长文，新建 `public/data/lessons/<lesson>.json`（`blocks`/`images`/`thought`/`books`/`sources`）并把 `{ lesson, title }` 登记进 `public/data/lessons/index.json`，插图放 `public/data/lessons/img/`；③ 有涉及新闻地理时更新 `public/data/atlas.json`；④ `npm run build` 后提交推送，GitHub Actions 会自动构建并部署。
- 一次性批量草稿可跑 `node scripts/generate-lesson.mjs --count 3`（AI 草稿，**史实、年代、人名必须人工核对**）。

**新增一课的完整步骤**（手动版）：把 `public/data/lessons/<N>.json` 写好 → 在 `timeline.json` 的 `lessons` 里追加同构条目 → 在 `lessons/index.json` 的 `available` 里追加 `{ lesson, title }`。`scripts/generate-lesson.mjs` 就是自动做这三件事。

---

## 九、常见问题

**手机上看不到更新？**
Service Worker 会缓存数据（stale-while-revalidate）。下拉刷新通常就能拿到新的；还是旧的就退出重进、或在浏览器设置里清除本站数据。另外 PWA 模式下从桌面图标启动会走缓存路径，删掉「添加到主屏幕」的图标再重新添加即可。

**Actions 失败了怎么办？**
进 **Actions → 对应的工作流 → 失败的那次运行 → Logs**，展开每个步骤看报错。常见原因：

- *没有配置 `DEEPSEEK_API_KEY`*：日志里会看到「没有配置 DEEPSEEK_API_KEY，跳过内容生成」，随后自动改跑 `update-from-rss.mjs` 抓 RSS 兜底，这是**正常流程**，不是失败。
- *接口报错 401/402*：key 无效或余额不足。
- *模型返回的 JSON 不合法*：日志会列出缺失的字段名。这种情况下脚本**不会写文件**，仓库数据保持原样。

**构建报错（`npm run build` 失败）**
多半是 TypeScript 类型不过（`tsc --noEmit` 先跑）。看报错里的文件名和行号，改完再推。

**iOS 怎么添加到主屏幕？**
用 Safari 打开站点 → 底部分享按钮 → 「添加到主屏幕」。iOS 不支持安装 Chrome 版 PWA，但用 Safari 添加后也是全屏、有图标、离线可读。

**图片 / 字体离线不了？**
`public/data/lessons/img/` 里的插图是普通静态文件，首次加载后会进缓存；`manifest.webmanifest` 里引用的 `icons/icon-192.png`、`icons/icon-512.png` 需要你自己放到 `public/icons/` 下（当前仓库里这两个图标文件还没有，缺失只会影响安装图标，不影响阅读）。

**改了 `public/data` 但网站没变？**
数据是运行时 fetch 的，通常刷新就有；如果部署还没跑完，等 Actions 跑完（1~2 分钟）再刷新。

**免费额度用完了 / 想完全关掉自动更新？**
去 **Settings → Actions → Update content (daily)**，把工作流 Disable 掉即可；也可以直接删掉 `.github/workflows/update-content.yml`。

---

## 十、项目结构

```
global-daily/
├─ public/
│  ├─ data/
│  │  ├─ timeline.json          # 编年卷：periods / lanes / lessons
│  │  ├─ atlas.json             # 地图集：civs / links / eras / todayPlaces
│  │  ├─ news/
│  │  │  ├─ index.json          # 晚报索引（倒序）
│  │  │  └─ 2026-12-27.json     # 单期晚报
│  │  └─ lessons/
│  │     ├─ index.json          # available: [{lesson, title}]
│  │     ├─ 1.json 2.json 3.json# 单课完整版长文
│  │     └─ img/                # 课程插图
│  ├─ sw.js                     # Service Worker（离线缓存）
│  ├─ manifest.webmanifest      # PWA 清单
│  └─ favicon.svg
├─ scripts/
│  ├─ generate-news.mjs         # 生成当天晚报（Node 22，无第三方依赖）
│  └─ generate-lesson.mjs       # 生成新的一节历史课
├─ .github/workflows/
│  ├─ deploy.yml                # 构建并发布到 GitHub Pages
│  └─ update-content.yml        # 每日生成内容 + 提交 + 发布
├─ src/
│  ├─ components/
│  │  ├─ Masthead.tsx           # 报头（远山墨韵 + 动效开关）
│  │  ├─ Dock.tsx               # 底部导航
│  │  ├─ CourseSheet.tsx        # 课程详情抽屉（入门/进阶/完整版/朗读）
│  │  ├─ IntroCurtain.tsx       # 开卷序章（名句 + 墨雾 + 时间星盘）
│  │  ├─ intro-curtain.css      # 序章样式
│  │  ├─ SandVeil.tsx           # 风沙转场沙幕
│  │  ├─ CivMotif.tsx           # 15 种文明器物纹样 SVG
│  │  ├─ GlobeView.tsx          # 3D 文明关系球（three.js，懒加载）
│  │  └─ globe-view.css         # 关系球样式
│  ├─ pages/
│  │  ├─ TimelinePage.tsx       # 编年卷
│  │  ├─ NewsPage.tsx           # 晚报 / 一周回望
│  │  ├─ QuizPage.tsx           # 知识自测（可选，独立入口）
│  │  └─ AtlasPage.tsx          # 地图集
│  ├─ lib/
│  │  ├─ data.ts                # 类型定义 + 数据加载
│  │  ├─ store.ts               # localStorage（已学/收藏/难度/关键词/语速/错题本）
│  │  ├─ motion.tsx             # 动效偏好（hqd:effects）与 MotionContext
│  │  ├─ civFx.ts               # 文明滤镜配色与课程 → 滤镜映射
│  │  ├─ quotes.ts              # 开卷名句库（16 句，附出处/原文）
│  │  ├─ speech.ts              # 语音朗读
│  │  └─ color.ts               # 颜色工具
│  ├─ hooks/useReveal.ts        # 滚动进场动画
│  ├─ styles.css                # 全部样式（含 v3 动效/滤镜/风沙/关系球）
│  ├─ App.tsx                   # 应用外壳、标签切换与转场编排
│  └─ main.tsx                  # 入口
├─ index.html
├─ vite.config.ts               # base: '/global-daily/'
├─ package.json
└─ tsconfig.json
```

---

## 十一、内容说明

- 55 门课中每门课的 `dimensions` 字段标注覆盖的六个内容视角（权力、生计、社会、观念、战与和、记忆），编年卷详情与自测复盘中会展示；42 门旧课的入门/进阶短文本已于 2026-12 按六视角重写，第 1、2、3、21、33、43、44、45 课同时补上了六视角标签。2026-12 起新增课第 46–55 课（中美洲的黎明、非洲的早期社会、腓尼基与希伯来、吠陀印度与种姓社会、孔雀帝国与阿育王、查文与安第斯、伊斯兰教的兴起与阿拉伯帝国、笈多印度与印度教、贵霜与犍陀罗、拜占庭帝国）短文本与完整版均为新规格；地域线 `europe` 显示为「欧洲·草原」，新增第 4 条 `americas`「非洲·美洲」。
- 第 1、2、3、21、33、43、44、45、46、47、48、49、50 课具备新规格完整版长文（18 块、6500–9000 字、2–3 张原创 SVG 示意图、5–6 本延伸书、2–4 条出处，插图按 `after` 穿插正文）；其余课程的完整版可继续分批补充（每批 5 门）。
- 从 45 门扩到 76 门的分期方案（含 31 门新增课清单与地域×断代缺口矩阵；2026-12 已新增第 46–55 课，当前 55 门）见 [`docs/expansion-76.md`](docs/expansion-76.md)。

历史叙述与新闻摘要均为**面向读者的客观整理**；新闻部分由模型生成后人工抽查，请以权威媒体原文为准。图片为示意图，非史料原件。