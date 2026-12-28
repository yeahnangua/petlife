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
    <img src="https://img.shields.io/badge/Vue.js-3.4-42B883?style=flat-square&logo=vuedotjs&logoColor=white" alt="Vue 3.4" />
    <img src="https://img.shields.io/badge/Node.js-Express-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js + Express" />
    <img src="https://img.shields.io/badge/Database-SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite" />
    <img src="https://img.shields.io/badge/AI-LLM_%2B_MobileNet-7C3AED?style=flat-square&logo=tensorflow&logoColor=white" alt="AI Enhanced" />
    <img src="https://img.shields.io/badge/Test-Vitest_%2B_Supertest-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest + Supertest" />
  </p>
</div>

---

## 项目概览

PetLife 将**移动端商城、到店服务预约、会员优惠、智能导购与运营后台**整合在同一套业务系统中。项目不是仅用于展示界面的静态原型：商品库存、购物车、优惠券、订单、宠物档案、预约容量与后台履约均由真实 API 和 SQLite 数据驱动。

<table>
  <tr>
    <td align="center"><strong>3</strong><br/><sub>独立子系统</sub></td>
    <td align="center"><strong>2</strong><br/><sub>端到端业务闭环</sub></td>
    <td align="center"><strong>19</strong><br/><sub>持久化数据表</sub></td>
    <td align="center"><strong>224</strong><br/><sub>当前版本通过用例</sub></td>
  </tr>
</table>

- **移动端用户应用**：商品浏览、规格选择、购物车、优惠券、订单、服务预约、宠物档案、AI 导购与拍照搜商品。
- **桌面端运营后台**：分类、商品、服务、门店、时段、优惠券、订单与预约管理，以及 AI 运营内容生成。
- **Node.js 服务端**：统一 REST API、会话鉴权、业务事务、图片上传、数据持久化与受控 AI 接入。

> [!TIP]
> 可直接访问 [在线 Demo](https://petlife.20050129.xyz/)，点击「微信登录（测试）」进入体验。移动端建议使用手机访问，或将浏览器视口调整为约 `430 × 932`。

## 产品预览

<table>
  <tr>
    <td width="25%" align="center" valign="top">
      <img src="./docs/readme-assets/mobile-home.png" width="100%" alt="PetLife 移动端首页" />
      <br/><sub><strong>品牌首页</strong><br/>商品与服务统一分流</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="./docs/readme-assets/mobile-product-detail.png" width="100%" alt="PetLife 商品详情" />
      <br/><sub><strong>商品详情</strong><br/>规格与购买决策</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="./docs/readme-assets/mobile-visual-search.png" width="100%" alt="PetLife 拍照搜商品" />
      <br/><sub><strong>拍照搜商品</strong><br/>多源特征融合排序</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="./docs/readme-assets/mobile-ai-consult.png" width="100%" alt="PetLife AI 售前咨询" />
      <br/><sub><strong>AI 售前咨询</strong><br/>真实目录约束推荐</sub>
    </td>
  </tr>
</table>

### 运营后台

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="./docs/readme-assets/admin-dashboard.png" width="100%" alt="PetLife 运营后台概览" />
      <br/><sub><strong>运营概览</strong> · 商品、服务与履约指标</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="./docs/readme-assets/admin-ai-draft.png" width="100%" alt="PetLife 后台 AI 商品资料生成" />
      <br/><sub><strong>AI 运营助手</strong> · 生成内容先入表单、校验后保存</sub>
    </td>
  </tr>
</table>

## 核心亮点

### 1. 双业务闭环，而非单一购物车 Demo

```text
商品零售：浏览 / 搜索 → 规格选择 → 购物车 → 优惠券 → 下单 → 库存扣减 → 后台履约
到店服务：服务选择 → 门店 / 日期 / 时段 → 宠物档案 → 优惠券 → 预约 → 容量校验 → 后台处理
```

两条链路共享用户、会员与优惠体系，但分别维护库存和时段容量等业务边界，避免将不同领域逻辑耦合在页面状态中。

### 2. AI 能力进入真实业务流程

PetLife 没有把 AI 作为装饰性聊天窗口，而是将其用于**购买决策、视觉检索和运营提效**：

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
| 身份边界 | 用户接口采用 Bearer Token 会话；后台接口使用 `x-admin-key`；同时支持微信公众号 OAuth 与本地演示登录。 |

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
| `/api/user` | 用户资料、地址、宠物、购物车、优惠券、订单与预约。 |
| `/api/admin` | 运营资料 CRUD、图片上传、发券与履约状态管理。 |
| `/api/wechat` | 微信公众号服务器校验和事件消息处理。 |

## 功能矩阵

| 领域 | 移动端用户应用 | 运营管理后台 |
| --- | --- | --- |
| 商品 | 首页推荐、分类筛选、关键字搜索、图搜、详情、规格选择 | 分类与商品增删改查、上下架、库存、图集 |
| 交易 | 购物车、优惠券、确认订单、订单列表与详情、取消订单 | 订单检索、详情查看、履约状态流转 |
| 服务 | 服务列表与详情、门店 / 日期 / 时段选择、预约确认 | 服务、门店、时段容量与预约状态管理 |
| 用户 | 微信身份、个人资料、地址、宠物档案、会员权益 | 用户优惠券发放与状态维护 |
| AI | 通用导购、商品上下文咨询、拍照搜商品 | 商品介绍、规格 JSON、服务资料生成 |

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

- Node.js `18+`（推荐使用当前 LTS）
- npm `9+`
- 无需单独安装 MySQL、PostgreSQL 或 Redis

### 1. 获取代码并安装依赖

```bash
git clone https://github.com/yeahnangua/petlife.git
cd petlife

npm ci
npm --prefix admin ci
npm --prefix server ci
```

### 2. 配置环境变量

```bash
cp .env.example .env
```

核心配置：

| 变量 | 说明 | 默认 / 示例 |
| --- | --- | --- |
| `PORT` | API 服务端口 | `8787` |
| `ADMIN_KEY` | 本地后台登录密钥 | `petlife-admin-demo` |
| `DB_PATH` | SQLite 文件路径 | `./data/petlife.sqlite` |
| `UPLOAD_DIR` | 上传目录 | `./uploads` |
| `BASE_URL` | 服务端公开地址 | `http://127.0.0.1:8787` |
| `MOBILE_APP_URL` | 移动端地址，供 OAuth 回跳 | `http://127.0.0.1:5173/` |
| `SILICONFLOW_API_KEY` | OpenAI 兼容模型密钥，可选 | 留空时不启用云端 AI |

还可按需配置 `SILICONFLOW_MODEL`、`SILICONFLOW_BASE_URL`、`IMAGESEARCH_*`、`VISION_*` 与 `WECHAT_OFFICIAL_ACCOUNT_*`。请勿将真实密钥提交到版本库。

“微信一键登录”始终发起公众号 OAuth 授权；只有点击“微信登录（测试）”才会使用内置测试账号。未配置微信 OAuth 时，真实登录会返回配置错误，不会自动登录测试账号。前端无需设置 `VITE_WECHAT_OAUTH_ENABLED`，Docker 镜像构建也无需传入该开关。

### 3. 启动三个子系统

分别打开三个终端：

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

服务端启动时会自动执行数据库迁移；全新数据库会自动装填演示数据和优惠券，无需额外准备数据库服务。

## 测试与构建

项目针对组件交互、状态管理、用户鉴权、商品目录、订单事务、预约容量、优惠券规则、AI 结构化输出和异常降级建立了三端测试。当前版本实测 **224 个用例通过**，移动端与管理端均可完成生产构建。

```bash
# 三端自动化测试
npm run test:client
npm run test:admin
npm run test:server

# 生产构建
npm run build
npm run build:admin
```

测试分层包括：

- **移动端**：组件、Store、路由守卫、购物车 / 下单 / 预约流程和图搜排序。
- **管理端**：登录会话、侧栏导航、商品 / 服务表单、优惠券运营与上传组件。
- **服务端**：使用 Supertest 验证 API、鉴权、事务、状态机和 AI 异常边界。
- **页面验收**：使用 Playwright 分别按移动端 `430 × 932` 和桌面端 `1440 × 900` 视口走查核心页面。

## 工程取舍

- **SQLite 而非独立数据库服务**：降低作品演示与本地复现成本，同时利用同步事务保证课程项目规模下的数据一致性。
- **前后台独立 SPA**：用户体验与运营体验分别设计、分别构建，避免在同一应用内堆叠权限和布局分支。
- **服务端代理 AI**：密钥不进入浏览器；模型输出统一在服务层解析、裁剪、校验并映射真实业务数据。
- **快照而非历史回查**：订单和预约保留创建时语义，后台后续修改商品、价格、宠物或门店资料不会污染历史记录。
- **渐进增强**：AI、视觉服务和微信 OAuth 均是可选增强能力，基础交易与预约链路可以独立运行。

## 后续演进

- 接入正式支付、退款、物流追踪与售后流程。
- 将后台密钥升级为 RBAC、短期令牌、操作审计与权限分级。
- 引入对象存储、生产级数据库、监控告警与可观测性链路。
- 持续补强并发库存、预约容量竞争和端到端自动化测试。

---

<div align="center">
  <sub>Built with product thinking, explicit transaction boundaries, and restrained AI integration.</sub>
</div>

### 会员价与降价提醒

- 商品详情可查看最近 20 次公开会员价记录。首次升级只记录当时已上架的价格，时间按门店时区展示。图表按记录顺序排列，不包含运费、优惠券或未发布的草稿。
- 登录后可设一个低于当前会员价的整数目标价，在「消息中心 → 降价提醒」查看、修改或取消。价格达标且可购买时发送一次站内消息，缺货时继续等待。提醒不锁定库存或价格。
- 后台「调价」可按商品或分类搜索，跨页选择最多 50 款有货商品。预览显示预计消息条数，发布会立即更新会员价，直到再次修改。商品版本冲突时整批取消。重新核对变动项后再发布。已提交订单保留原成交价。
- 运行 `npm run test:prices` 可在临时数据库中验证游客登录、调整目标价、后台并发发布保护和站内消息。

### 首页与商品筛选

首页可切换人气、高评分、百元以内和近 7 天降价。降价按本次公开会员价与紧邻的上一次公开会员价比较，划线价不参与。首页默认只展示有货的降价商品。进入列表后仍可叠加物种、品类、关键词和价格条件。

首页速览从各营业门店中选最早可约的时段。登录后优先展示自提、下一次预约和照护待办。服务接口不可用时，商品区仍可独立使用。运行 `npm run test:home` 检查不同屏宽下的布局、选购条件和预约跳转。

### 按时间预约

在「服务 → 按时间找门店」按门店、日期和上午、下午或晚间筛选。每天汇总的是可用名额，选中日期还能看到对应的场次。选时段后可以继续筛选服务，预约详情会核对门店、日期、时段和开始时间。若门店暂停营业或开始时间发生变化，需要重新选时段。选择时不预占名额，提交时再由服务端核对。

运行 `npm run test:openings` 可在独立数据中模拟改时、停业和过期链接。

### 商家批量排班

后台「日程 → 七天排班」显示当前门店接下来七天的各场空位。选择整天或单场，预览总名额、余量变化与需保留的预约，再确认调整。可以统一设定名额、暂停接单或逐场恢复默认值。单日视图仍可查看预约详情和调整个别时段。

每次最多调整同一门店 100 场。提交时重新检查门店状态、开场时间、容量、时段模板和已约人数。任一场发生冲突，整批不写入。重新读取日程后可重新选择。暂停只影响新预约。运行 `npm run test:schedule` 验证商家操作与顾客所见的余量。

### 商品搜索

输入关键词时只取前 5 条联想结果。列表为空时，搜索页和分类页会显示能找到商品的调整建议和件数。4 到 8 个连续汉字还会尝试拆成两个关键词，例如「无谷 猫粮」。选择建议后只调整对应条件，保留宠物类型、排序和其他筛选。

迁移会为已有商品建立 `product_search` 检索文本表，商品编辑后由 SQLite 触发器同步更新。分类名称在查询时实时读取。用 `npm run test:discovery` 验证键盘选购、改名和空结果提示。用 `node scripts/catalog-benchmark.mjs` 在临时商品库对比各查询的服务端中位耗时和 JSON 大小，结果不含网络传输及浏览器渲染。
