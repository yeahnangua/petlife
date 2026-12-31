<div align="center">
  <img src="./public/favicon.svg" width="88" height="88" alt="PetLife Logo" />

  <h1>PetLife · 宠物生活馆</h1>

  <p><strong>面向宠物零售与到店服务的一体化智能生活平台</strong></p>
  <p>Mobile Commerce · Service Booking · AI Shopping Assistant · Operations Console</p>

  <p>
    <a href="https://petlife.20050129.xyz/"><strong>在线体验 ↗</strong></a>
    ·
    <a href="#产品预览">产品预览</a>
    ·
    <a href="#系统架构">系统架构</a>
    ·
    <a href="#快速开始">快速开始</a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Vue.js-3.5-42B883?style=flat-square&logo=vuedotjs&logoColor=white" alt="Vue 3.5" />
    <img src="https://img.shields.io/badge/Node.js-Express-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js + Express" />
    <img src="https://img.shields.io/badge/Database-SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite" />
    <img src="https://img.shields.io/badge/AI-LLM_%2B_MobileNet-7C3AED?style=flat-square&logo=tensorflow&logoColor=white" alt="AI Enhanced" />
    <img src="https://img.shields.io/badge/Test-Vitest_%2B_Supertest-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest + Supertest" />
  </p>
</div>

---

## 项目概览

PetLife 让养宠家庭在同一个商城选购用品、查看会员价变化、预约到店服务和管理照护日程。商家可在后台管理价格、库存、配送、自提和排班。商城和后台共享 Express API 与 SQLite 数据库。

> [!TIP]
> 安装依赖后执行 `npm run demo`。终端会打印商城和后台地址，以及本次预览的临时后台口令。预览使用独立数据库，适合试下单、调价和调整名额。

## 产品预览

![商城首页与养宠日程](./docs/readme-assets/desktop-home.png)

| 养宠速览 | 搜索建议 | 降价提醒 | 七天预约 |
| --- | --- | --- | --- |
| ![手机首页](./docs/readme-assets/mobile-home.png) | ![拆分关键词](./docs/readme-assets/mobile-discovery.png) | ![价格记录](./docs/readme-assets/mobile-prices.png) | ![筛选门店和时段](./docs/readme-assets/mobile-openings.png) |

| 商家核对调价影响 | 七天排班与余量预览 |
| --- | --- |
| ![调价清单](./docs/readme-assets/admin-markdowns.png) | ![门店周排班](./docs/readme-assets/admin-week.png) |

以上截图来自本地独立演示环境，价格记录由脚本在临时数据库中模拟。完成生产构建并安装 Playwright Chromium 后，可执行 `node scripts/screenshots.mjs` 更新截图。指定输出目录可保留现有截图，例如 `node scripts/screenshots.mjs /tmp/petlife-preview`。

## 核心亮点

### 1. 商品交易与预约履约

```text
商品零售：浏览 / 搜索 → 规格选择 → 购物车 → 优惠券 → 下单 → 库存扣减 → 后台履约
到店服务：服务选择 → 门店 / 日期 / 时段 → 宠物档案 → 优惠券 → 预约 → 容量校验 → 后台处理
```

两条链路共享用户、会员与优惠体系，但分别维护库存和时段容量等业务边界，避免将不同领域逻辑耦合在页面状态中。

### 2. AI 能力进入真实业务流程

- **目录约束型 AI 导购**：服务端向模型提供当前商品上下文和真实商品目录，要求结构化 JSON；模型返回的商品 ID 会再次回查数据库，并过滤不存在、下架或售罄商品。
- **混合式视觉搜索**：浏览器侧使用 TensorFlow.js / MobileNet 完成本地识别，服务端补充视觉语义；最终融合 AI 相似度、识别相似度与图片相似度，并展示可解释的推荐理由。
- **结构化运营内容生成**：后台可生成商品标签、摘要、适用说明、规格 JSON 与服务资料；输出需经过字段长度、数组数量和 JSON 结构校验，只回填表单，不绕过人工确认直接写库。
- **可降级设计**：模型调用具备超时、重试与错误转换；云端视觉服务不可用时仍保留本地识别和目录匹配能力，核心商城与预约流程不依赖 AI 密钥。

### 3. 以事务和快照保证业务一致性

| 场景 | 工程处理 |
| --- | --- |
| 创建订单 | 在 SQLite 事务中写入订单与明细、扣减库存、核销优惠券并清理已结算购物车项。 |
| 取消订单 | 校验订单状态后回补对应商品库存，避免库存与履约状态不一致。 |
| 创建预约 | 校验宠物类型、服务、门店、时段和容量，并在事务内完成预约与优惠券核销。 |
| 历史数据 | 订单保存商品、规格、价格和收货信息快照；预约保存宠物、服务、门店和时段快照。 |
| 身份边界 | 商城支持微信公众号 OAuth 与可选的本地演示登录。后台浏览器用管理员密钥换取会话 Cookie 和本次登录的请求标记。 |

### 4. 面向长期维护的三端分层

服务端遵循 `routes → controllers → services → repositories → db` 的职责划分：控制器处理 HTTP，服务层承载领域规则，仓储层集中封装 SQL。移动端和后台分别独立构建、独立路由，同时共享一致的 API 契约。

前端还封装了设计 Token、通用业务组件和 GSAP 动效组合式函数；动效使用作用域上下文自动清理，并尊重 `prefers-reduced-motion`，在视觉表现与可访问性之间保持平衡。

## 系统架构

```mermaid
flowchart LR
    User["养宠用户"] --> Mobile["移动端 Web<br/>Vue 3 · Router · Pinia · GSAP"]
    Operator["运营人员"] --> Admin["运营后台<br/>Vue 3 · Router · Pinia"]

    Mobile --> Routes
    Admin --> Routes
    Mobile -. "本地视觉推理" .-> MobileNet["TensorFlow.js<br/>MobileNet"]

    subgraph Backend["Node.js / Express"]
      Routes["Routes<br/>public · auth · user · admin · wechat"] --> Controllers["Controllers"]
      Controllers --> Services["Domain Services<br/>订单 · 预约 · 优惠券 · AI"]
      Services --> Repositories["Repositories"]
    end

    Repositories --> SQLite[("SQLite")]
    Services --> Uploads["File Uploads"]
    Services -. "受控 JSON 调用" .-> LLM["OpenAI-compatible LLM<br/>文本 / 视觉模型"]
```

### API 边界

| Namespace | 职责 |
| --- | --- |
| `/api/public` | 商品、分类、服务、门店时段、AI 咨询与视觉搜索。 |
| `/api/auth` | 演示登录、微信公众号 OAuth、会话查询与退出。 |
| `/api/user` | 用户资料、宠物照护、购物车、优惠券、订单、预约、降价订阅与消息。 |
| `/api/admin` | 目录维护、备货、调价、排班、发券与履约管理。 |
| `/api/wechat` | 微信公众号服务器校验和事件消息处理。 |

## 功能矩阵

| 领域 | 移动端用户应用 | 运营管理后台 |
| --- | --- | --- |
| 商品 | 分类筛选、图搜、规格对比、会员价记录、到货与降价提醒 | 目录维护、批量调价、备货建议与库存流水 |
| 交易 | 常购补货、购物车、领券、配送与自提、订单跟踪 | 发券、发货、自提核销与订单咨询 |
| 服务 | 查看各店空位、预约与改期、导出日历 | 门店管理、单日预约、整周名额调整与服务反馈 |
| 用户 | 会员权益、宠物档案、照护计划、体重记录和站内消息 | 客服回复与评价审核 |
| AI | 通用导购、商品上下文咨询、拍照搜商品 | 商品介绍、规格 JSON、服务资料生成 |

## 新功能使用指南

### 会员价与降价提醒

- 商品详情可查看最近 20 次公开会员价记录。滑动曲线或使用左右方向键，可逐次查看时间、价格和相对上次的变化。图表按记录顺序排列，时间按门店时区展示，不含运费和优惠券。
- 首次升级只记录当时已上架的价格。`npm run demo` 为猫粮、狗粮和沐浴露提供模拟调价记录，方便在临时环境试用图表和降价筛选。
- 登录后可设一个低于当前会员价的整数目标价，在「消息中心 → 降价提醒」查看、修改或取消。价格达标且可购买时发送一次站内消息，缺货时继续等待。提醒不锁定库存或价格。
- 后台「调价」可按商品或分类搜索，跨页选择最多 50 款有货商品。预览显示预计消息条数，发布会立即更新会员价，直到再次修改。商品版本冲突时整批取消。重新核对变动项后再发布。已提交订单保留原成交价。
- 运行 `npm run test:prices` 可在临时数据库中验证游客登录、调整目标价、后台并发发布保护和站内消息。

### 首页与商品筛选

首页可切换人气、高评分、百元以内和近 7 天降价。降价按本次公开会员价与紧邻的上一次公开会员价比较，划线价不参与。首页默认只展示有货的降价商品。进入列表后仍可叠加物种、品类、关键词和价格条件。

首页速览从各营业门店中选最早可约的时段。登录后优先展示自提、下一次预约和照护待办。服务接口不可用时，商品区仍可独立使用。运行 `npm run test:home` 检查不同屏宽下的布局、选购条件和预约跳转。

登录后，首页和「我的」会单独显示候补倒计时与待交回的退货。页面可见时每 30 秒核对一次，重新回到页面时也会刷新。已读消息不会移除尚未处理的事项。多个候补同时到期时显示最早的截止时间。

### 商品退货与验收

在已完成的商品订单中，按规格选择退货件数和原因。每个订单明细一次只保留一笔处理中申请。未交回商品前可以撤回，已验收件数会从后续可退数量中扣除。打开「我的退货」可查看记录、提交快递单号或到店交回说明。审核结果和验收进度会通过站内消息通知，详情中的留言仅双方可见。

后台「退货」默认显示待审核和待验收的申请。商家同意时请提供交回方式，拒绝时需说明原因。验收时仅填写可重新销售的件数，默认不入库。验收、库存流水与通知在同一事务中提交。订单原始金额和优惠记录保留，实际退款需另行处理。运行 `npm run test:returns` 可在临时数据库验证顾客与商家交互。

### 按时间预约

在「服务 → 按时间找门店」按门店、日期和上午、下午或晚间筛选。每天汇总的是可用名额，选中日期还能看到对应的场次。选时段后可以继续筛选服务，预约详情会核对门店、日期、时段和开始时间。若门店暂停营业或开始时间发生变化，需要重新选时段。选择时不预占名额，提交时再由服务端核对。

服务详情页可见时每 30 秒核对一次七天余量，切回页面时也会更新。点击「刷新余量」可立即查询。所选时段仍可约时保留选择，若门店调整了开场时间、暂停接单或名额已满，需重新选时段。

确认页会显示各日余量。更换日期或门店后需重新选时段，点击提交栏里的日期时间可返回选择区。刷新当前标签页会恢复已选的宠物、门店、日期和时段，并重新核对是否可约。浏览记录不保存手填的电话与备注。

服务详情和确认页的满员时段可登记候补。释放的名额按登记顺序保留，最长 30 分钟，最晚到开场前。顾客可从消息中心或「我的候补」确认预约，也可将同店已有预约改到保留时段。到期或主动放弃后名额顺延。后台排班会计入保留名额。服务进程定期整理队列，公开余量、预约提交和日程读取也会先核对候补状态。

登录后，服务详情、预约确认和改期面板会标出本人未来七天已预约的场次。已约满时隐藏重复候补入口，仍有余量时可为另一只宠物预约。服务详情也会显示候补排位和保留名额入口。保留名额到期或已被使用后，再次打开原链接需重新选择时段。

商家暂停单个时段时，已保留的名额在原期限内仍可用于预约或改期。排队顺序保留至恢复接单或开场。暂停期间公开余量为零，停止新登记和递补。

在预约详情的「更改时间」中，可以查看未来七天的余量、排位和保留名额。选择已满的场次后点击「登记候补」，原预约继续有效。递补成功后需在倒计时结束前确认改期，成功后才释放原时段。若登记前门店更改了开场时间，或确认改期时名额已过期，请刷新后重新选择。

「我的候补」列出全部排队中和已保留的名额，优先显示最早到期的保留名额。有同店同服务的待服务预约时，可直接点「改期已有预约」。有多笔时，先按宠物、时间和预约号选择一笔，再核对新旧时段。改期沿用原预约号、价格和优惠。若需要增加一次服务，选择「另约一次」。

在「我的候补」展开「同店其他时段」，可以按原服务直接预约未来七天内的空位。推荐会跳过本人已预约、排队中和已保留的场次，优先显示当天相近时段，最多三个。默认保留原排位，勾选退出后，预约成功时才同时退出原候补。即使原候补在七天以外，刷新确认页后仍可勾选。若原候补已递补成功，系统会保留该名额并要求重新确认。重新选择日期、时段或门店时需重新勾选。

「最近记录」按候补结束时间从新到旧排列，默认显示 8 条，可展开查看最近 60 条。记录保留登记时的门店、服务和时段，结束时间按北京时间显示。已转为预约的记录可以点「查看预约」核对实际到店时间。

消息中心每次加载时核对递补结果。名额仍有效时显示当前门店、开场时间和截止时间，开场提前会缩短保留期，延后开场不会延长保留期。名额已过期、已放弃或已转为预约时显示结果和原候补时段。点击通知会定位到对应记录，即使该记录已超出最近 60 条。服务详情、预约确认和改期面板中，登记后的候补链接也会定位到该次登记。

运行 `npm run test:openings` 可在独立数据中模拟改时、停业、刷新和过期链接。运行 `npm run test:waitlist` 可验证服务详情入口、两人排队、过期顺延、暂停后转正和后台保留名额展示。

### 商家批量排班

后台「时段」设置各店的默认容量。缩减容量时，系统会核对各店所有尚未开场且沿用默认容量的日期，提示需要保留的最低容量、门店和日期。已单独排班或暂停接单的场次沿用当日设置。扩容会立即按顺序递补。停用时段、下架门店或服务时，相关排队与保留名额会结束，释放的名额会顺延给仍符合条件的顾客。以上变更和递补通知在同一事务内生效。

运营首页有候补时会显示各门店未来七天的排队和保留人数。日期可以直达单日安排，右侧入口可进入该店的七天排班。门店按可加位人数排序，暂停时段仍显示排队人数。查看历史经营报表时，候补仍按当前营业周计算。

后台「日程 → 七天排班」汇总公开余量、保留和排队人数。选择整天或单场，可设定总名额、暂停接单、逐场恢复默认值，或按候补人数加位。点击「按需加位」会选中可加位的场次，每场默认最多增加 1 位，确认前可修改上限。暂停、已开始、停用、超额和已达 9999 位的时段会跳过。

单日与七天排班都先扣除现有预约和保留名额，再按顺序递补，最后显示公开余量。例如 2 个名额已约满且有 2 人候补，扩至 3 位后新增保留 1 位，仍排队 1 位，公开余量为 0。每次最多调整同一门店 100 场。提交时服务端复核营业状态、开场时间、容量、已约、保留、排队和场次版本。任一场发生冲突，整批回滚，重新读取日程后可再次核对。运行 `npm run test:schedule` 和 `npm run test:waitlist` 验证商家操作与顾客所见的余量。

### 商品搜索

输入关键词时只取前 5 条联想结果。列表为空时，搜索页和分类页会显示能找到商品的调整建议和件数。4 到 8 个连续汉字还会尝试拆成两个关键词，例如「无谷 猫粮」。选择建议后只调整对应条件，保留宠物类型、排序和其他筛选。

迁移会为已有商品建立 `product_search` 检索文本表，商品编辑后由 SQLite 触发器同步更新。分类名称在查询时实时读取。用 `npm run test:discovery` 验证键盘选购、改名和空结果提示。用 `node scripts/catalog-benchmark.mjs` 在临时商品库对比各查询的服务端中位耗时和 JSON 大小，结果不含网络传输及浏览器渲染。

## 技术栈

| 层级 | 技术 | 用途 |
| --- | --- | --- |
| 移动端 | Vue 3、Vite、Vue Router、Pinia、GSAP | 组件化页面、路由、业务状态与动效系统。 |
| 管理端 | Vue 3、Vite、Vue Router、Pinia | 独立桌面端 SPA、登录守卫、表格与表单管理。 |
| 服务端 | Node.js、Express、Multer | REST API、鉴权、中间件、图片上传与领域服务。 |
| 数据层 | SQLite、better-sqlite3 | 文件型部署、同步事务、迁移与种子数据。 |
| 智能能力 | OpenAI-compatible Chat API、TensorFlow.js、MobileNet | AI 咨询、结构化草稿、视觉识别与相似度排序。 |
| 质量保障 | Vitest、Vue Test Utils、Supertest、Playwright | 单元 / 组件 / API 测试与真实页面验收。 |

## 项目结构

```text
petlife/
├── src/                         # 移动端用户应用
│   ├── views/                   # 页面与业务流程
│   ├── components/              # 通用 UI / 业务组件
│   ├── stores/                  # Pinia 状态
│   ├── api/                     # HTTP 与会话客户端
│   ├── lib/                     # AI、图搜、价格等领域工具
│   └── tests/                   # 移动端测试
├── admin/                       # 独立运营后台
│   └── src/{views,components,stores,api,tests}
├── server/                      # Express 服务端
│   ├── src/routes/              # 路由定义
│   ├── src/controllers/         # HTTP 输入输出
│   ├── src/services/            # 领域规则与事务边界
│   ├── src/repositories/        # 数据访问
│   ├── src/db/                  # SQLite 迁移与种子数据
│   └── tests/                   # API / 业务测试
├── public/                      # 公共图片与本地 MobileNet 模型
├── docs/                        # 设计记录与 README 展示素材
└── package.json                 # 根项目脚本
```

## 快速开始

### 环境要求

- 三端 `package.json` 声明的 Node.js 范围为 `^22.13.0 || ^24.0.0 || >=26.0.0`，本地验收使用 Node.js 24
- 使用 npm 按各目录的锁文件安装依赖
- 无需单独安装 MySQL、PostgreSQL 或 Redis

### 1. 获取代码并安装依赖

```bash
git clone https://github.com/yeahnangua/petlife.git
cd petlife

npm ci
npm --prefix admin ci
npm --prefix server ci
```

### 2. 试用商城和后台

```bash
npm run demo
```

预览服务器只监听本机。使用终端打印的两个地址分别打开商城和后台。商城可使用测试登录。按 Ctrl+C 退出会清理临时数据。

### 3. 配置开发环境

```bash
cp -n .env.example .env
```

开发时可在项目根目录的 `.env` 中调整以下选项。

| 变量 | 说明 | 默认 / 示例 |
| --- | --- | --- |
| `PORT` | API 服务端口 | `8787` |
| `ADMIN_KEY` | 后台登录密钥 | 生产环境须另设私有密钥 |
| `DEMO_LOGIN_ENABLED` | 演示登录 | 非生产环境默认开启，生产环境默认关闭 |
| `DB_PATH` | SQLite 文件路径 | `./data/petlife.sqlite` |
| `UPLOAD_DIR` | 上传目录 | `./uploads` |
| `BASE_URL` | 服务端公开地址 | `http://127.0.0.1:8787` |
| `MOBILE_APP_URL` | 移动端地址，供 OAuth 回跳 | `http://127.0.0.1:5173/` |
| `SILICONFLOW_API_KEY` | OpenAI 兼容模型密钥，可选 | 留空时不启用云端 AI |

还可按需配置 `SILICONFLOW_MODEL`、`SILICONFLOW_BASE_URL`、`IMAGESEARCH_*`、`VISION_*` 与 `WECHAT_OFFICIAL_ACCOUNT_*`。请勿将真实密钥提交到版本库。

微信一键登录需要配置公众号 OAuth。演示登录单独使用内置测试账号。服务端启动时自动执行迁移，启用演示登录且数据库为空时会装入演示数据。数据库与上传目录的相对路径均以 `server/` 为起点。

### 4. 启动开发服务

分别在三个终端中运行以下命令。

```bash
# Terminal 1 · API
npm run dev:server

# Terminal 2 · 移动端
npm run dev:client

# Terminal 3 · 运营后台
npm run dev:admin
```

| 应用 | 本地地址 | 说明 |
| --- | --- | --- |
| 移动端 | <http://127.0.0.1:5173> | 点击「微信登录（测试）」进入。 |
| 运营后台 | <http://127.0.0.1:5174> | 使用 `.env` 中的 `ADMIN_KEY`。 |
| API | <http://127.0.0.1:8787> | 提供 `/api` 与 `/uploads`。 |

### 5. 备份和试恢复

在升级已有数据库前，可使用快照命令将数据库和上传文件备份到新目录。恢复命令会在独立目录中校验文件并执行迁移。它会打印新路径，当前服务仍使用原目录。归档目录和恢复目录都应使用尚不存在的路径。

```bash
mkdir -p backups
npm run db:backup -- backups/before-upgrade
npm run db:restore -- backups/before-upgrade backups/restored
```

## 测试与构建

```bash
npm run test:all
npm run build:all
npx playwright install chromium
npm run verify
```

`npm run verify` 包含三端测试、生产构建、商城与后台联调、断网恢复和可访问性检查。浏览器脚本使用临时数据库。布局测试覆盖 320、390、768、1024 和 1360 像素，axe 在 390 和 1360 像素下运行。

单独复测某个流程时，可运行上文的 `test:*` 命令。切换浏览器前先安装对应引擎，例如在 macOS 或 Linux 上运行以下命令。

```bash
npx playwright install firefox webkit
SMOKE_BROWSER=firefox npm run test:openings
SMOKE_BROWSER=webkit npm run test:schedule
```

## 工程取舍

- SQLite 在本机即可运行，同步事务将库存扣减、优惠券核销和订单写入一起提交。
- 商城和管理后台分别构建，各自维护路由、布局和会话。
- 服务端保管模型密钥，校验模型输出，并核对返回的商品是否仍可购买。
- 订单与预约保留创建时的快照。后续修改商品、价格、宠物或门店资料不会覆盖历史记录。
- 本地演示登录可在没有微信公众号配置时跑通交易和预约。图搜支持本地识别。

## 后续演进

- 接入正式支付、原路退款和物流轨迹查询，并为退货验收补充款项对账。
- 为后台增加分角色授权与操作审计。
- 补充生产监控、告警和故障恢复演练。
