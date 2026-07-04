from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION_START
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Inches, Pt, RGBColor

from build_petlife_course_report import (
    add_body,
    add_caption,
    add_code_block,
    add_figure,
    add_heading,
    add_table,
    configure_document,
    set_font,
    set_table_grid,
    set_table_width,
)


BASE_DIR = Path(__file__).resolve().parents[1]
OUT_DOCX = BASE_DIR / "PetLife_宠物生活馆系统设计与实现_论文.docx"
DIAGRAM_DIR = BASE_DIR / "work" / "original_media" / "word" / "media"
SCREEN_DIR = BASE_DIR / "work" / "screenshots"

ACCENT = RGBColor(46, 116, 181)
MUTED = RGBColor(89, 89, 89)
BLACK = RGBColor(0, 0, 0)

FIGURES = {
    "architecture": DIAGRAM_DIR / "image1.png",
    "purchase_flow": DIAGRAM_DIR / "image5.png",
    "booking_flow": DIAGRAM_DIR / "image6.png",
    "home": SCREEN_DIR / "petlife-mobile-home.png",
    "product": SCREEN_DIR / "petlife-mobile-product-detail.png",
    "admin_products": SCREEN_DIR / "petlife-admin-products-desktop.png",
}

DEFAULT_TOC = {
    "1 绪论": 1,
    "1.1 课题背景": 1,
    "1.2 研究内容": 1,
    "2 系统分析": 1,
    "2.1 用户需求分析": 1,
    "2.2 系统需求分析": 1,
    "3 系统设计": 2,
    "3.1 系统架构设计": 2,
    "3.2 数据库设计": 2,
    "3.3 业务流程设计": 3,
    "4 系统实现": 4,
    "4.1 用户端功能实现": 4,
    "4.2 后台管理端实现": 6,
    "4.3 后端服务实现": 7,
    "5 系统测试": 7,
    "6 总结": 8,
    "参考资料": 8,
}


def add_page_number(paragraph):
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = "PAGE"
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    text = OxmlElement("w:t")
    text.text = "1"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.extend([begin, instr, separate, text, end])
    set_font(run, size=10.5, font="SimSun")


def restart_page_numbering(section, start=1):
    sect_pr = section._sectPr
    pg_num_type = sect_pr.find(qn("w:pgNumType"))
    if pg_num_type is None:
        pg_num_type = OxmlElement("w:pgNumType")
        sect_pr.append(pg_num_type)
    pg_num_type.set(qn("w:start"), str(start))


def add_body_header_footer(section):
    header = section.header
    header.is_linked_to_previous = False
    paragraph = header.paragraphs[0]
    paragraph.text = ""
    paragraph.paragraph_format.space_after = Pt(0)
    left = paragraph.add_run("浙江万里学院大数据与软件工程学院项目技术论文示范")
    set_font(left, size=10.5, font="SimSun")
    paragraph.add_run("\t")
    dash_left = paragraph.add_run("- ")
    set_font(dash_left, size=10.5, font="SimSun")
    add_page_number(paragraph)
    dash_right = paragraph.add_run(" -")
    set_font(dash_right, size=10.5, font="SimSun")
    paragraph.paragraph_format.tab_stops.add_tab_stop(Cm(16.0))

    footer = section.footer
    footer.is_linked_to_previous = False
    footer.paragraphs[0].text = ""


def add_centered(doc, text, size=12, bold=False, before=0, after=0, font="SimSun"):
    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.space_before = Pt(before)
    paragraph.paragraph_format.space_after = Pt(after)
    run = paragraph.add_run(text)
    set_font(run, size=size, bold=bold, font=font)
    return paragraph


def add_field_row(doc, label, value):
    table = doc.add_table(rows=1, cols=2)
    table.alignment = WD_ALIGN_PARAGRAPH.CENTER
    table.autofit = False
    set_table_width(table, width_dxa=6900, indent_dxa=0)
    set_table_grid(table, [1700, 5200])
    for cell in table.rows[0].cells:
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        for paragraph in cell.paragraphs:
            paragraph.paragraph_format.space_after = Pt(0)
    left, right = table.rows[0].cells
    left.text = ""
    right.text = ""
    p = left.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    r = p.add_run(label)
    set_font(r, size=12, bold=True, font="SimHei")
    p = right.paragraphs[0]
    r = p.add_run(value)
    set_font(r, size=12, font="SimSun")
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def add_cover(doc):
    add_centered(doc, "浙江万里学院", size=18, before=32, after=18, font="SimSun")
    add_centered(doc, "项目技术论文示范", size=30, bold=True, after=10, font="SimHei")
    add_centered(doc, "（非毕业论文）", size=14, after=48, font="SimSun")

    title = doc.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.paragraph_format.space_after = Pt(10)
    run = title.add_run("论文题目  ")
    set_font(run, size=15, bold=True, font="SimHei")
    run = title.add_run("PetLife 宠物生活馆系统设计与实现")
    set_font(run, size=15, font="SimSun")

    subtitle = doc.add_paragraph()
    subtitle.alignment = WD_ALIGN_PARAGRAPH.CENTER
    subtitle.paragraph_format.space_after = Pt(46)
    run = subtitle.add_run("(英文) Design and Implementation of PetLife Pet Mall System")
    set_font(run, size=13, font="Times New Roman")

    add_field_row(doc, "所在学院", "大数据与软件工程学院")
    add_field_row(doc, "专业班级", "示范阅读材料")
    add_field_row(doc, "学生姓名", "__________    学号  __________")
    add_field_row(doc, "指导教师", "__________    职称  __________")
    add_field_row(doc, "完成日期", "2026 年 7 月 4 日")

    add_centered(doc, "本文为家庭阅读示范材料，篇幅和深度均已压缩。", size=10.5, before=52, font="SimSun")


def add_inside_title(doc):
    doc.add_page_break()
    add_centered(doc, "PetLife 宠物生活馆系统设计与实现", size=18, bold=True, before=120, after=34, font="SimHei")
    add_centered(doc, "作者：__________", size=12, after=10, font="SimSun")
    add_centered(doc, "（浙江万里学院大数据与软件工程学院）", size=12, after=180, font="SimSun")
    add_centered(doc, "2026 年 7 月", size=12, font="SimSun")


def add_abstract(doc):
    doc.add_page_break()
    add_centered(doc, "摘    要", size=16, bold=True, before=46, after=24, font="SimHei")
    add_body(
        doc,
        "PetLife 宠物生活馆系统面向养宠用户的日常消费与到店服务需求，围绕商品购买、服务预约、宠物档案、会员优惠和后台运营等场景进行设计与实现。系统采用前后端分离架构，用户端和后台管理端使用 Vue 3、Vite、Vue Router 与 Pinia 构建，服务端使用 Node.js、Express 和 SQLite 提供 API、业务规则与数据持久化。",
    )
    add_body(
        doc,
        "系统在用户端实现了首页推荐、分类筛选、商品详情、购物车、确认订单、服务预约、订单查询、宠物档案和优惠券等功能；在后台端实现了分类、商品、服务、门店、时段、优惠券、订单与预约管理；在服务端通过 routes、controllers、services、repositories 和 db 分层组织代码。订单创建使用事务扣减库存并保存快照，服务预约会校验宠物、门店、时段和容量，能够较完整地呈现一个小型宠物微商城的核心业务闭环。",
    )
    add_body(
        doc,
        "测试方面，项目提供了覆盖前端组件、路由、购物车、订单、预约、后台管理、公开接口、用户鉴权和 AI 辅助功能的 Vitest 与 Supertest 用例，并保留了 Playwright 截图作为界面运行证据。本文基于当前项目代码和已有运行截图，整理系统的需求、设计、实现与测试过程，供小学生理解“论文通常长什么样”时参考。",
    )
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.space_before = Pt(16)
    paragraph.paragraph_format.space_after = Pt(0)
    run = paragraph.add_run("关键词：")
    set_font(run, size=11, bold=True, font="SimHei")
    run = paragraph.add_run("宠物商城；Vue 3；Express；SQLite；购物车；服务预约")
    set_font(run, size=11, font="SimSun")


def add_english_abstract(doc):
    doc.add_page_break()
    add_centered(doc, "Abstract", size=16, bold=True, before=46, after=24, font="Times New Roman")
    texts = [
        "PetLife is a pet lifestyle mall system designed for everyday pet shopping and in-store service booking. It covers product browsing, shopping cart, order confirmation, service appointment, pet profile, coupon usage, and admin operations. The project uses a separated frontend and backend architecture: the mobile client and admin client are built with Vue 3, Vite, Vue Router, and Pinia, while the backend uses Node.js, Express, and SQLite.",
        "The backend organizes its code into routes, controllers, services, repositories, and database modules. Product orders are created in database transactions so that order snapshots, cart cleanup, coupon usage, and inventory deduction stay consistent. Service bookings validate the selected pet, service, store, time slot, and capacity before creating records.",
        "This short paper summarizes the requirements, architecture, implementation, and tests of the current project. It is intentionally shorter than a graduation thesis and is written as a family-friendly example of academic-style technical writing.",
    ]
    for text in texts:
        paragraph = doc.add_paragraph()
        paragraph.paragraph_format.first_line_indent = Cm(0.74)
        paragraph.paragraph_format.line_spacing = 1.15
        paragraph.paragraph_format.space_after = Pt(8)
        run = paragraph.add_run(text)
        set_font(run, size=11, font="Times New Roman")

    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.space_before = Pt(16)
    run = paragraph.add_run("Key Words: ")
    set_font(run, size=11, bold=True, font="Times New Roman")
    run = paragraph.add_run("Pet mall; Vue 3; Express; SQLite; Shopping cart; Booking")
    set_font(run, size=11, font="Times New Roman")


def add_toc_line(doc, title, page, level=1):
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.left_indent = Cm(0.7 if level == 2 else 0)
    paragraph.paragraph_format.space_after = Pt(4)
    paragraph.paragraph_format.tab_stops.add_tab_stop(Cm(15.2))
    run = paragraph.add_run(title)
    set_font(run, size=11 if level == 2 else 11.5, bold=level == 1, font="SimSun")
    run = paragraph.add_run("\t")
    set_font(run, size=11, font="SimSun")
    run = paragraph.add_run(str(page))
    set_font(run, size=11, bold=level == 1, font="SimSun")


def add_static_toc(doc, toc_pages):
    doc.add_page_break()
    add_centered(doc, "目    录", size=16, bold=True, before=32, after=18, font="SimHei")
    for title, page in toc_pages.items():
        level = 2 if "." in title.split()[0] else 1
        add_toc_line(doc, title, page, level)


def add_body_section(doc):
    section = doc.add_section(WD_SECTION_START.NEW_PAGE)
    section.page_width = Cm(21.0)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2.54)
    section.bottom_margin = Cm(2.54)
    section.left_margin = Cm(2.54)
    section.right_margin = Cm(2.54)
    section.header_distance = Cm(1.25)
    section.footer_distance = Cm(1.25)
    restart_page_numbering(section, 1)
    add_body_header_footer(section)


def add_introduction(doc):
    add_heading(doc, "1 绪论", 1)
    add_heading(doc, "1.1 课题背景", 2)
    add_body(
        doc,
        "随着家庭养宠人群增多，宠物消费已经不只是单次购买宠粮，而是逐渐扩展到洗护、美容、寄养、健康护理、会员优惠和长期档案管理等连续场景。传统小型宠物店常见的问题是商品信息分散、预约记录依赖人工登记、库存和订单难以及时同步，用户也很难在一个入口中完成“买东西”和“约服务”。",
    )
    add_body(
        doc,
        "PetLife 项目的选题正来自这一类真实生活场景。它不是只展示商品图片的静态页面，而是把移动端购物、服务预约和后台运营合在一个较完整的示例系统中。对学习者而言，这个项目适合观察一个 Web 应用从页面、接口、数据库到测试验证的基本形态。"
    )
    add_heading(doc, "1.2 研究内容", 2)
    for item in [
        "分析宠物商城用户端、后台管理端和服务端的职责划分。",
        "梳理商品购买、购物车结算、服务预约和后台履约等核心业务流程。",
        "说明 Vue 3 前端、Express 后端与 SQLite 数据库之间的协作方式。",
        "总结当前项目的测试覆盖情况和后续可改进方向。",
    ]:
        paragraph = doc.add_paragraph(style="List Bullet")
        paragraph.paragraph_format.space_after = Pt(4)
        run = paragraph.add_run(item)
        set_font(run, size=11, font="SimSun")


def add_analysis(doc):
    add_heading(doc, "2 系统分析", 1)
    add_body(
        doc,
        "系统用户可以分为普通养宠用户和后台管理员。普通用户关心是否能快速找到适合宠物的商品、能否方便预约门店服务、订单和预约是否可查询；管理员关心目录维护、优惠券发放、订单履约和预约状态处理。"
    )
    add_heading(doc, "2.1 用户需求分析", 2)
    add_table(
        doc,
        ["角色", "典型场景", "系统功能"],
        [
            ["普通用户", "按猫狗类型浏览商品和服务", "首页、分类、商品列表、服务列表、拍照搜商品"],
            ["购物用户", "选择规格后加入购物车并结算", "商品详情、购物车、优惠券、确认订单、订单详情"],
            ["预约用户", "为指定宠物预约门店洗护服务", "宠物档案、服务详情、门店时段、预约确认"],
            ["管理员", "维护商品、服务与运营记录", "后台分类、商品、服务、门店、时段、优惠券、订单、预约管理"],
        ],
        widths=[1500, 3100, 4760],
    )
    add_heading(doc, "2.2 系统需求分析", 2)
    add_table(
        doc,
        ["需求类型", "要求", "项目中的实现"],
        [
            ["功能性", "形成商品购买和服务预约闭环", "用户端覆盖商品、购物车、订单、服务、预约和宠物档案；后端提供 REST API。"],
            ["数据一致性", "订单、库存、优惠券和预约容量不能相互矛盾", "订单和预约使用事务；订单扣减库存，取消订单回补库存；预约检查时段容量。"],
            ["安全性", "用户接口和后台接口需要基本访问控制", "用户接口使用 Token；后台接口通过 `x-admin-key` 校验。"],
            ["可维护性", "便于继续扩展新页面和新接口", "前端按 views、stores、api 分层；后端按 routes、controllers、services、repositories、db 分层。"],
        ],
        widths=[1500, 3300, 4560],
    )


def add_design_chapter(doc):
    add_heading(doc, "3 系统设计", 1)
    add_heading(doc, "3.1 系统架构设计", 2)
    add_body(
        doc,
        "系统采用三端协同结构：移动端用户访问用户端 Vue 应用，管理员访问后台 Vue 应用，两个前端通过 `/api/public`、`/api/user`、`/api/admin` 与 Express 服务端通信。服务端负责统一校验、业务规则和数据持久化，图片资源保存在本地 uploads 目录并由静态服务暴露。"
    )
    add_figure(doc, FIGURES["architecture"], "图3-1 PetLife 系统总体架构", 6.1)

    add_heading(doc, "3.2 数据库设计", 2)
    add_body(
        doc,
        "SQLite 数据库围绕用户、地址、宠物、商品、服务、门店、时段、购物车、订单、预约、优惠券和会话展开。核心关系包括：用户拥有地址、宠物、购物车、订单和预约；商品属于分类并拥有多张图片；订单保存商品快照；预约保存宠物、服务、门店和时段快照。"
    )
    add_table(
        doc,
        ["数据表", "主要字段", "说明"],
        [
            ["users / user_sessions", "用户资料、Token、过期时间", "保存用户身份与移动端会话。"],
            ["products / product_images", "分类、标题、价格、库存、规格、图片", "支撑商品浏览、加购和库存校验。"],
            ["cart_items / orders / order_items", "规格、数量、订单号、金额、收货快照", "支撑购物车和订单履约。"],
            ["pets / services / stores / time_slots / bookings", "宠物资料、服务、门店、时段、预约快照", "支撑到店服务预约。"],
            ["coupon_campaigns / user_coupons", "优惠券活动、领取记录、使用状态", "支撑商品订单和服务预约的优惠抵扣。"],
        ],
        widths=[2500, 3300, 3560],
    )

    add_heading(doc, "3.3 业务流程设计", 2)
    add_body(doc, "商品购买流程强调库存、购物车选中状态、地址和订单快照。创建订单时，后端从有效选中购物车项生成订单明细，并删除已结算购物车项。")
    add_figure(doc, FIGURES["purchase_flow"], "图3-2 商品购买流程", 5.8)
    add_body(doc, "服务预约流程强调宠物档案、门店、日期和时段容量。预约提交前，后端会检查服务是否适配宠物类型、门店和时段是否有效，以及该时段是否已经满员。")
    add_figure(doc, FIGURES["booking_flow"], "图3-3 服务预约流程", 5.8)


def add_implementation(doc):
    add_heading(doc, "4 系统实现", 1)
    add_heading(doc, "4.1 用户端功能实现", 2)
    add_body(
        doc,
        "用户端以 Vue Router 组织页面，主要路由包括首页、分类、拍照搜商品、商品列表、商品详情、AI 客服、服务、购物车、确认订单、地址、预约确认、订单列表、我的、宠物档案和优惠券等。Pinia store 负责缓存商品目录、购物车、订单、预约和用户资料状态。"
    )
    add_body(
        doc,
        "首页承担业务入口作用，用户可以按宠物类型切换商品和服务，也可以进入 AI 售前咨询或拍照搜商品。商品详情页负责规格选择和加入购物车，购物车页负责选中、修改数量和结算，预约确认页负责选择宠物、门店、日期与时段。"
    )
    add_figure(doc, FIGURES["home"], "图4-1 用户端首页运行界面", 3.5)
    add_figure(doc, FIGURES["product"], "图4-2 商品详情运行界面", 3.5)

    add_heading(doc, "4.2 后台管理端实现", 2)
    add_body(
        doc,
        "后台管理端使用独立的 admin 目录和独立 Vite 应用。路由守卫会检查管理员会话，没有管理员密钥时跳转到登录页。登录后，管理员可以维护分类、商品、服务、门店、时段、优惠券、订单和预约。商品与服务表单还接入了 AI 草稿接口，用于生成商品介绍、规格 JSON 或服务摘要。"
    )
    add_figure(doc, FIGURES["admin_products"], "图4-3 后台商品管理运行界面", 6.1)

    add_heading(doc, "4.3 后端服务实现", 2)
    add_body(
        doc,
        "后端入口 `createApp` 会加载环境配置、初始化 SQLite 数据库、执行迁移、装填演示数据，并注册公开、认证、用户、后台和微信相关路由。公开接口提供商品和服务浏览；用户接口提供资料、地址、宠物、购物车、订单和预约；后台接口统一通过管理员中间件保护。"
    )
    add_code_block(
        doc,
        "createUserOrder(db, userId, payload) -> OrderDetail\n"
        "createUserBooking(db, userId, payload) -> Booking\n"
        "getProducts(db, query) -> { list, pagination }\n"
        "POST /api/public/ai-consult -> AI 售前咨询\n"
        "POST /api/public/visual-search/recognize -> 图片识别\n"
        "POST /api/admin/products/ai-draft -> 商品资料 AI 草稿",
    )
    add_body(
        doc,
        "AI 相关功能没有直接把模型能力写死在页面中，而是通过服务端代理：售前咨询会把商品目录压缩后交给模型生成推荐；拍照搜商品先识别图片，再对候选商品做相似度排序；后台商品和服务草稿接口会校验模型返回 JSON，避免无效内容直接进入表单。"
    )


def add_testing(doc):
    add_heading(doc, "5 系统测试", 1)
    add_body(
        doc,
        "项目测试采用 Vitest、Vue Test Utils 与 Supertest。前端测试关注路由、组件、store 和页面交互；服务端测试关注 API、数据库、鉴权、订单事务、预约容量和 AI 接口数据校验。"
    )
    add_table(
        doc,
        ["测试范围", "代表用例", "验证重点"],
        [
            ["公开目录接口", "public-api.test.js", "分类启用状态、商品筛选分页、服务详情、时段容量。"],
            ["购物车与订单", "cart-api.test.js、user-orders.test.js、cart-order-flow.test.js", "同规格合并、失效商品、库存不足、下单后清理购物车和扣减库存。"],
            ["服务预约", "user-bookings.test.js、profile-booking-flow.test.js", "宠物适配、时段满员、预约创建、取消和列表详情。"],
            ["后台管理", "admin-catalog.test.js、admin-operations.test.js、coupon-admin.test.js", "管理员鉴权、目录 CRUD、订单和预约状态更新、优惠券管理。"],
            ["AI 与视觉搜索", "ai-consult-api.test.js、visual-search-view.test.js、admin-ai-product-draft.test.js", "模型响应校验、推荐商品过滤、图片识别和相似度排序。"],
        ],
        widths=[1800, 3800, 3760],
    )
    add_body(
        doc,
        "从测试内容可以看出，项目不仅检查页面是否能打开，也检查了业务边界。例如库存不足时订单不能创建，取消订单会恢复库存，服务时段满员会返回错误，后台接口缺少管理员密钥时会被拒绝。这些测试能帮助项目在持续修改后保持基本稳定。"
    )


def add_conclusion(doc):
    add_heading(doc, "6 总结", 1)
    add_body(
        doc,
        "PetLife 项目展示了一个小型移动端微商城从需求分析到系统实现的完整轮廓。它的核心价值不是某一个页面，而是把商品、服务、宠物档案、会员优惠和后台运营串联成闭环。通过前端路由和状态管理，用户可以顺畅完成浏览、加购、结算和预约；通过后端分层和数据库事务，系统能够集中处理库存、优惠券、订单快照和预约容量。"
    )
    add_body(
        doc,
        "项目仍然有继续完善的空间。若面向真实生产环境，需要补充更完整的注册登录、权限分级、支付、物流、退款、审计日志、图片云存储和更严格的安全策略。若面向教学展示，当前版本已经足以说明论文中常见的“背景、需求、设计、实现、测试、总结”是如何围绕一个真实代码项目展开的。"
    )

    add_heading(doc, "参考资料", 1)
    for item in [
        "项目源码：src、admin/src、server/src。",
        "数据库迁移文件：server/src/db/migrations/*.sql。",
        "系统设计资料：docs/superpowers/specs/2026-04-21-petlife-backend-api-sqlite-design.md。",
        "图表源码：docs/petlife-mermaid-diagrams.md。",
        "测试用例：src/tests、admin/src/tests、server/tests。",
    ]:
        paragraph = doc.add_paragraph(style="List Number")
        paragraph.paragraph_format.space_after = Pt(4)
        run = paragraph.add_run(item)
        set_font(run, size=11, font="SimSun")


def build_document(toc_pages=None):
    missing = [str(path) for path in FIGURES.values() if not path.exists()]
    if missing:
        raise FileNotFoundError("Missing figure files:\n" + "\n".join(missing))

    doc = Document()
    configure_document(doc)
    add_cover(doc)
    add_inside_title(doc)
    add_abstract(doc)
    add_english_abstract(doc)
    add_static_toc(doc, toc_pages or DEFAULT_TOC)
    add_body_section(doc)
    add_introduction(doc)
    add_analysis(doc)
    add_design_chapter(doc)
    add_implementation(doc)
    add_testing(doc)
    add_conclusion(doc)
    doc.save(OUT_DOCX)
    print(OUT_DOCX)


if __name__ == "__main__":
    build_document()
