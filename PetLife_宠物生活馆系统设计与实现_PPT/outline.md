# PetLife 宠物生活馆系统设计与实现 PPT 大纲

来源文档：`/Users/txw/zhuanYeShiXun/作业5/小组微商城项目/petlife/PetLife_宠物生活馆系统设计与实现_论文.docx`

当前截图来源：Codex 自带浏览器实测截图，保存在 `assets/screenshots/`。

## Slide 1: 封面

- Key points: PetLife 宠物生活馆系统设计与实现；移动端微商城 + 到店服务预约 + AI 辅助购物；Vue 3 / Express / SQLite；2026 年 7 月
- Visual idea: 宠物生活馆品牌感首页，轻量展示商品、服务、AI、后台四类能力
- Layout role: cover
- Required images: none

## Slide 2: 选题背景与目标

- Key points: 养宠消费从单次购物扩展到洗护、美容、寄养等连续服务；小型门店面临商品、预约、库存、订单同步问题；系统目标是形成购物、预约和后台运营闭环
- Visual idea: 左侧问题场景，右侧系统目标，用 3 个图标串联“买商品、约服务、管运营”
- Layout role: context / problem
- Required images: none

## Slide 3: 用户角色与核心需求

- Key points: 普通用户浏览商品和服务；购物用户完成规格选择、购物车、结算；预约用户维护宠物档案并选择门店时段；管理员维护商品、服务、优惠券、订单和预约
- Visual idea: 角色分组卡片 + 需求映射矩阵
- Layout role: comparison
- Required images: none

## Slide 4: 系统总体架构

- Key points: 用户端 Vue 应用、后台 Vue 应用、Express 服务端、SQLite 数据库协同；接口按 public/user/admin 分组；图片上传和 AI 能力都经由后端统一代理与校验
- Visual idea: 重新生成一张三端架构示意图，不使用旧版论文配图
- Layout role: architecture
- Required images: none

## Slide 5: 数据库与业务数据设计

- Key points: 用户、地址、宠物、商品、服务、门店、时段、购物车、订单、预约、优惠券围绕业务闭环建模；订单和预约保留快照；SQLite 适合课程项目本地演示
- Visual idea: 数据域分组图 + “快照”机制标注
- Layout role: concept explanation
- Required images: none

## Slide 6: 核心业务流程

- Key points: 商品购买流程覆盖商品筛选、详情、规格、购物车、地址、优惠券和订单创建；服务预约流程覆盖宠物档案、门店、日期、时段和容量校验；订单和预约都由后端事务保证一致性
- Visual idea: 在一页中重新绘制“购买流程”和“预约流程”双泳道，不使用旧版流程图
- Layout role: process
- Required images: none

## Slide 7: 用户端首页与商品详情

- Key points: 首页承担品牌展示、宠物类型切换、快捷入口、AI 购物助手入口和底部导航；商品详情页展示图片、标签、价格、会员价、评分与购买入口
- Visual idea: 两张新截图并排，旁边标注“首页分流”和“详情决策”
- Layout role: UI evidence
- Required images:
  - 用户端首页当前截图；strict input asset；保持界面内容可读

    ![mobile home current](/Users/txw/zhuanYeShiXun/作业5/小组微商城项目/petlife/PetLife_宠物生活馆系统设计与实现_PPT/assets/screenshots/petlife-mobile-home-current.png)

  - 商品详情当前截图；strict input asset；保持界面内容可读

    ![product detail current](/Users/txw/zhuanYeShiXun/作业5/小组微商城项目/petlife/PetLife_宠物生活馆系统设计与实现_PPT/assets/screenshots/petlife-mobile-product-detail-current.png)

## Slide 8: AI 导购客服

- Key points: AI 售前咨询支持快捷问题、对话式推荐和商品卡片；用户可以用宠物类型、年龄、预算、过敏情况缩小商品范围；AI 推荐仍以真实商品目录为基础
- Visual idea: AI 客服当前截图作为主视觉，右侧提炼“输入问题、生成建议、推荐商品”三步
- Layout role: AI feature evidence
- Required images:
  - AI 导购客服当前截图；strict input asset；保持聊天内容、推荐商品卡片和输入栏可读

    ![ai consult current](/Users/txw/zhuanYeShiXun/作业5/小组微商城项目/petlife/PetLife_宠物生活馆系统设计与实现_PPT/assets/screenshots/petlife-mobile-ai-consult-current.png)

## Slide 9: AI 拍照搜商品

- Key points: 拍照搜商品支持示例图/上传图识别；结果页展示识别标签、相似商品、相似度和推荐理由；页面把本地识别、图片相似度和 AI 相似度结合展示
- Visual idea: 拍照搜商品当前截图作为主视觉，周围用 callout 标出“识别标签、AI 相似度、图片相似度、推荐理由”
- Layout role: AI feature evidence
- Required images:
  - AI 拍照搜商品当前截图；strict input asset；保持识别标签、商品列表和相似度信息可读

    ![ai visual search current](/Users/txw/zhuanYeShiXun/作业5/小组微商城项目/petlife/PetLife_宠物生活馆系统设计与实现_PPT/assets/screenshots/petlife-mobile-ai-visual-search-current.png)

## Slide 10: 后台 AI 商品信息生成与测试总结

- Key points: 后台商品表单提供 AI 生成介绍和 AI 生成规格入口；管理员可维护分类、商品、服务、门店、时段、优惠券、订单与预约；Vitest、Vue Test Utils、Supertest 覆盖前端页面、后端 API、订单事务、预约容量、后台管理和 AI 输出校验
- Visual idea: 后台 AI 商品信息生成截图 + 测试覆盖清单 + 最终结论条
- Layout role: implementation evidence / summary
- Required images:
  - 后台 AI 自动生成商品信息当前截图；strict input asset；保持 AI 介绍生成区域、标签、摘要、适用描述和规格入口可读

    ![admin ai product draft current](/Users/txw/zhuanYeShiXun/作业5/小组微商城项目/petlife/PetLife_宠物生活馆系统设计与实现_PPT/assets/screenshots/petlife-admin-ai-product-draft-current.png)
