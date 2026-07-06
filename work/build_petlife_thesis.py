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
PPT_SCREEN_DIR = BASE_DIR / "PetLife_宠物生活馆系统设计与实现_PPT" / "assets" / "screenshots"

ACCENT = RGBColor(46, 116, 181)
MUTED = RGBColor(89, 89, 89)
BLACK = RGBColor(0, 0, 0)

FIGURES = {
    "architecture": DIAGRAM_DIR / "image1.png",
    "purchase_flow": DIAGRAM_DIR / "image5.png",
    "booking_flow": DIAGRAM_DIR / "image6.png",
    "home": PPT_SCREEN_DIR / "petlife-mobile-home-current.png",
    "product": PPT_SCREEN_DIR / "petlife-mobile-product-detail-current.png",
    "ai_consult": PPT_SCREEN_DIR / "petlife-mobile-ai-consult-current.png",
    "ai_visual_search": PPT_SCREEN_DIR / "petlife-mobile-ai-visual-search-current.png",
    "admin_ai_product": PPT_SCREEN_DIR / "petlife-admin-ai-product-draft-current.png",
}

DEFAULT_TOC = {
    "1 绪论": 1,
    "1.1 课题背景": 1,
    "1.2 研究内容": 1,
    "2 系统分析": 2,
    "2.1 用户需求分析": 2,
    "2.2 系统需求分析": 3,
    "3 系统设计": 4,
    "3.1 系统架构设计": 4,
    "3.2 数据库设计": 5,
    "3.3 业务流程设计": 6,
    "4 系统实现": 7,
    "4.1 用户端功能实现": 7,
    "4.2 后台管理端实现": 12,
    "4.3 后端服务实现": 13,
    "5 系统测试": 15,
    "6 总结": 16,
    "参考资料": 17,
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

    add_centered(doc, "本文为家庭阅读示范材料，非毕业论文。", size=10.5, before=52, font="SimSun")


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
        "系统在用户端实现了首页推荐、分类筛选、商品详情、购物车、确认订单、服务预约、订单查询、宠物档案、优惠券、AI 导购客服和 AI 拍照搜商品等功能；在后台端实现了分类、商品、服务、门店、时段、优惠券、订单、预约管理和 AI 商品信息生成；在服务端通过 routes、controllers、services、repositories 和 db 分层组织代码。订单创建使用事务扣减库存并保存快照，服务预约会校验宠物、门店、时段和容量，能够较完整地呈现一个小型宠物微商城的核心业务闭环。",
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
    run = paragraph.add_run("宠物商城；Vue 3；Express；SQLite；购物车；服务预约；AI 导购；视觉搜索")
    set_font(run, size=11, font="SimSun")


def add_english_abstract(doc):
    doc.add_page_break()
    add_centered(doc, "Abstract", size=16, bold=True, before=46, after=24, font="Times New Roman")
    texts = [
        "PetLife is a pet lifestyle mall system designed for everyday pet shopping and in-store service booking. It covers product browsing, shopping cart, order confirmation, service appointment, pet profile, coupon usage, AI shopping consultation, visual product search, and admin operations. The project uses a separated frontend and backend architecture: the mobile client and admin client are built with Vue 3, Vite, Vue Router, and Pinia, while the backend uses Node.js, Express, and SQLite.",
        "The backend organizes its code into routes, controllers, services, repositories, and database modules. Product orders are created in database transactions so that order snapshots, cart cleanup, coupon usage, and inventory deduction stay consistent. Service bookings validate the selected pet, service, store, time slot, and capacity before creating records.",
        "The AI-related functions are implemented as auxiliary features rather than final data sources: consultation recommendations are filtered through the real product catalog, visual search combines recognition labels and similarity scores, and admin product drafting validates structured JSON before it enters the form.",
        "This technical paper summarizes the requirements, architecture, implementation, and tests of the current project. It is written as a family-friendly example of academic-style technical writing rather than a graduation thesis, with enough detail for readers to see how the system is analyzed, designed, implemented, and checked.",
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
    run = paragraph.add_run("Pet mall; Vue 3; Express; SQLite; Shopping cart; Booking; AI consultation; Visual search")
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


def add_body_many(doc, texts):
    for text in texts:
        add_body(doc, text)


def add_introduction(doc):
    add_heading(doc, "1 绪论", 1)
    add_heading(doc, "1.1 课题背景", 2)
    add_body_many(
        doc,
        [
            "随着家庭养宠人群增多，宠物消费已经不只是单次购买宠粮，而是逐渐扩展到洗护、美容、寄养、健康护理、会员优惠和长期档案管理等连续场景。传统小型宠物店常见的问题是商品信息分散、预约记录依赖人工登记、库存和订单难以及时同步，用户也很难在一个入口中完成“买东西”和“约服务”。",
            "从用户角度看，养宠消费的决策常常带有很强的场景性。用户购买主粮时会关注宠物类型、年龄、体重、过敏情况、库存和价格；预约洗护服务时又会关注门店位置、服务时长、可预约时段、宠物档案和联系电话。如果这些信息分别散落在聊天记录、线下表格和不同系统中，用户每次消费都需要重新确认，商家也很难形成连续服务。",
            "从经营角度看，小型门店虽然规模不大，但业务链条并不简单。商品需要分类、上下架、库存维护和图片展示；服务需要门店、时段、容量和预约状态；订单需要保存当时的商品价格、规格、收货信息和优惠券使用情况。若只靠人工登记，短期内看似省事，长期则容易出现漏单、重复预约、库存不准、优惠券无法追踪等问题。",
            "PetLife 项目的选题正来自这一类真实生活场景。它不是只展示商品图片的静态页面，而是把移动端购物、服务预约和后台运营合在一个较完整的示例系统中。对学习者而言，这个项目适合观察一个 Web 应用从页面、接口、数据库到测试验证的基本形态，也适合用来说明“论文”不是凭空堆概念，而是围绕一个具体系统把背景、需求、设计、实现和验证过程说清楚。",
            "本文不作为正式毕业论文提交，也不追求复杂理论模型，而是以项目技术论文示范的方式，把 PetLife 当前代码中已经实现的功能、结构和测试整理成较完整的文字材料。这样既保留论文的基本样子，也让教学或家庭阅读材料有足够的展开空间。对于小学生读者来说，可以通过这个例子看到：论文通常会先说明为什么做，再说明做什么、怎么做、做出来怎样、有没有检查过。",
        ],
    )
    add_heading(doc, "1.2 研究内容", 2)
    add_body_many(
        doc,
        [
            "本文的研究对象是 PetLife 宠物生活馆系统。系统由移动端用户应用、后台管理应用和 Express 服务端组成，数据库采用 SQLite，前端主要使用 Vue 3、Vite、Vue Router 和 Pinia。由于项目已经包含运行截图、测试用例和部分设计文档，本文的写作以现有代码为主要依据，并结合截图和测试名称进行归纳。",
            "在内容安排上，本文先分析系统面向的用户与业务需求，再说明系统的总体架构、数据库结构和关键业务流程，随后分别介绍用户端、后台管理端和服务端的实现方式，最后总结测试覆盖情况与后续改进方向。每一章都尽量对应项目中的真实文件、真实接口或真实页面，而不是只写抽象描述。",
            "本文采用的分析方法较朴素：第一步阅读路由、视图、store、API 客户端和服务端入口，了解系统边界；第二步阅读订单、预约、优惠券、AI 咨询、视觉搜索和后台 AI 草稿等服务代码，提炼核心业务规则；第三步阅读数据库迁移文件和测试文件，确认哪些数据表、异常情况和用户流程已经被验证；第四步把这些材料整理成论文式表达。",
        ],
    )
    for item in [
        "分析宠物商城用户端、后台管理端和服务端的职责划分。",
        "梳理商品购买、购物车结算、服务预约和后台履约等核心业务流程。",
        "整理 AI 导购客服、AI 拍照搜商品和后台 AI 商品信息生成的接入方式。",
        "说明 Vue 3 前端、Express 后端与 SQLite 数据库之间的协作方式。",
        "总结当前项目的测试覆盖情况和后续可改进方向。",
    ]:
        paragraph = doc.add_paragraph(style="List Bullet")
        paragraph.paragraph_format.space_after = Pt(4)
        run = paragraph.add_run(item)
        set_font(run, size=11, font="SimSun")


def add_analysis(doc):
    add_heading(doc, "2 系统分析", 1)
    add_body_many(
        doc,
        [
            "系统用户可以分为普通养宠用户和后台管理员。普通用户关心是否能快速找到适合宠物的商品、能否方便预约门店服务、订单和预约是否可查询；管理员关心目录维护、优惠券发放、订单履约和预约状态处理。两个角色关注点不同，但都围绕同一组业务数据运行，因此系统需要在前台体验和后台治理之间保持一致。",
            "普通用户的操作路径具有明显的移动端特点。用户可能从首页进入分类，也可能通过搜索或推荐进入商品详情；确认购买前，用户需要选择规格、加入购物车、选择地址和优惠券；预约服务时，用户需要先维护宠物档案，再选择服务、门店、日期和时段。系统必须减少跳转中的信息丢失，让用户在较短路径内完成决策。",
            "管理员的操作路径更强调数据维护和状态处理。后台需要能新增或修改分类、商品、服务、门店和时段，并能查看订单与预约记录。当商品缺货、服务下架、时段满员或优惠券失效时，后台状态应及时反映到用户端，避免用户看到不可执行的选项。PetLife 将后台独立成一个 Vite 应用，减少用户端页面和管理端页面互相干扰。",
            "服务端在系统中承担规则边界。前端可以提供良好的交互提示，但真正决定能否下单、能否预约、能否使用优惠券的逻辑必须在后端完成。这样做的原因很简单：浏览器中的状态可能被刷新、篡改或过期，只有服务端结合数据库中的最新数据进行校验，才能保证库存、预约容量和优惠券状态不被错误消耗。",
        ],
    )
    add_heading(doc, "2.1 用户需求分析", 2)
    add_table(
        doc,
        ["角色", "典型场景", "系统功能"],
        [
            ["普通用户", "按猫狗类型浏览商品和服务", "首页、分类、商品列表、服务列表、AI 导购客服、拍照搜商品"],
            ["购物用户", "选择规格后加入购物车并结算", "商品详情、购物车、优惠券、确认订单、订单详情"],
            ["预约用户", "为指定宠物预约门店洗护服务", "宠物档案、服务详情、门店时段、预约确认"],
            ["管理员", "维护商品、服务与运营记录", "后台分类、商品、服务、门店、时段、优惠券、订单、预约管理、AI 商品草稿"],
        ],
        widths=[1500, 3100, 4760],
    )
    add_body_many(
        doc,
        [
            "从表中可以看出，PetLife 的用户需求并不是孤立页面需求，而是连续任务需求。以商品购买为例，用户从浏览到下单至少会经历商品筛选、详情查看、规格选择、购物车管理、地址选择和订单提交等步骤；其中任何一步状态不一致，都会影响最终体验。系统因此需要同时保存商品目录、购物车状态、用户地址和订单快照。",
            "预约服务的需求更接近线下门店业务。用户不是购买一个可以立即发货的商品，而是在指定日期、指定门店、指定时段占用服务容量。预约记录必须关联宠物档案，因为猫、狗或通用服务的适配范围不同；也必须保存服务、门店和时段快照，因为后续后台可能修改服务名称或门店信息，历史预约仍应保持当时的业务语义。",
            "优惠券需求贯穿商品订单和服务预约两个场景。项目中优惠券活动具有适用目标、有效期、满减门槛、发放数量和使用状态。用户端需要看到可用或不可用原因，后台需要能创建活动、发放给用户、调整状态。这个设计让“优惠”不是简单减一个数字，而是成为可追踪、可校验的运营数据。",
        ],
    )
    add_heading(doc, "2.2 系统需求分析", 2)
    add_table(
        doc,
        ["需求类型", "要求", "项目中的实现"],
        [
            ["功能性", "形成商品购买和服务预约闭环", "用户端覆盖商品、购物车、订单、服务、预约和宠物档案；后端提供 REST API。"],
            ["数据一致性", "订单、库存、优惠券和预约容量不能相互矛盾", "订单和预约使用事务；订单扣减库存，取消订单回补库存；预约检查时段容量。"],
            ["安全性", "用户接口和后台接口需要基本访问控制", "用户接口使用 Token；后台接口通过 `x-admin-key` 校验。"],
            ["智能辅助", "AI 能力只能辅助决策和录入，不能绕开真实业务数据", "AI 导购推荐真实商品；拍照搜商品展示识别标签和相似度；后台 AI 草稿经过 JSON 校验后再写入表单。"],
            ["可维护性", "便于继续扩展新页面和新接口", "前端按 views、stores、api 分层；后端按 routes、controllers、services、repositories、db 分层。"],
        ],
        widths=[1500, 3300, 4560],
    )
    add_body_many(
        doc,
        [
            "功能性需求要求系统覆盖主要业务闭环。所谓闭环，是指用户不是只看见一个入口，而是能从入口一直走到结果。例如商品购买要能从商品列表走到订单详情；服务预约要能从服务列表走到预约详情；后台操作要能从目录维护走到订单或预约状态更新。PetLife 的路由和测试文件都围绕这些闭环组织。",
            "数据一致性需求是本项目最重要的后端需求之一。订单创建会改变购物车、库存、优惠券和订单明细，预约创建会改变预约容量和优惠券状态。如果这些动作分散执行，中途失败就会留下半成品数据。因此项目在订单和预约服务中使用数据库事务，把一组必须同时成功的操作放在同一事务里执行。",
            "可维护性需求体现在目录结构中。用户端按 views、components、stores、api 和 adapters 分工，后台端按 views、components、stores 与 api 分工，服务端按 routes、controllers、services、repositories 和 db 分层。这样的结构让页面展示、业务规则和数据库访问各自承担清楚职责，后续新增功能时更容易找到修改位置。",
            "安全性需求在示例系统中采用轻量实现。移动端通过用户会话 Token 判断是否已登录，后台端通过管理员会话和 `x-admin-key` 保护管理接口。对于真实生产系统，这还不够完整，但对于当前示范项目而言，已经能说明公共接口、用户接口和后台接口应当有不同访问边界。",
            "易用性需求主要体现在移动端交互和后台表单上。用户端需要底部导航、顶部标题、卡片列表、固定提交栏等移动端常见模式；后台端需要侧边栏、列表、筛选、表单弹窗和状态操作。项目中还加入 AI 咨询、拍照搜商品和后台资料草稿功能，使用户和管理员在复杂选择中获得一点辅助，但这些 AI 能力仍然要受到服务端校验约束。",
        ],
    )


def add_design_chapter(doc):
    add_heading(doc, "3 系统设计", 1)
    add_heading(doc, "3.1 系统架构设计", 2)
    add_body_many(
        doc,
        [
            "系统采用三端协同结构：移动端用户访问用户端 Vue 应用，管理员访问后台 Vue 应用，两个前端通过 `/api/public`、`/api/user`、`/api/admin` 与 Express 服务端通信。服务端负责统一校验、业务规则和数据持久化，图片资源保存在本地 uploads 目录并由静态服务暴露。",
            "用户端和后台端分开构建，是为了让两类界面按照各自使用场景演进。用户端更强调移动端体验、商品图片、底部导航和短路径购买；后台端更强调数据表格、筛选、编辑弹窗和批量维护。两端共享的是服务端 API 和数据库，而不是共享页面代码。这样即使后台变得更复杂，也不会直接拖累用户端的移动体验。",
            "服务端的分层设计采用常见的 Express 项目组织方式。routes 层负责声明 URL 和请求方法，controllers 层负责从请求中取参数并组织响应，services 层负责业务规则，repositories 层负责数据库读写，db 层负责数据库连接、迁移和种子数据。对于小项目来说，这样分层比把所有逻辑写进路由文件略长，但能明显降低后续维护难度。",
            "接口分组也体现了权限边界。`/api/public` 面向未登录或公共浏览场景，主要用于商品、分类、服务、门店、AI 咨询和视觉搜索等能力；`/api/user` 面向登录用户，处理资料、地址、宠物、购物车、订单、预约和优惠券；`/api/admin` 面向后台管理员，处理目录维护、运营数据和状态流转。不同分组让前端调用意图更清楚，也方便中间件做权限控制。",
            "图 3-1 展示了这种结构的基本关系。浏览器并不直接访问数据库，也不直接操作上传目录；所有业务数据都要经过服务端。图片资源虽然以静态文件形式访问，但上传、命名和返回 URL 的过程仍然由后端控制。这样的设计能够在示范项目中保持实现简单，同时避免把数据规则散落到多个前端页面里。",
        ],
    )
    add_figure(doc, FIGURES["architecture"], "图3-1 PetLife 系统总体架构", 6.1)

    add_heading(doc, "3.2 数据库设计", 2)
    add_body_many(
        doc,
        [
            "SQLite 数据库围绕用户、地址、宠物、商品、服务、门店、时段、购物车、订单、预约、优惠券和会话展开。核心关系包括：用户拥有地址、宠物、购物车、订单和预约；商品属于分类并拥有多张图片；订单保存商品快照；预约保存宠物、服务、门店和时段快照。",
            "项目选择 SQLite 的原因是部署和教学成本较低。SQLite 不需要单独启动数据库服务，适合本地开发、课程作业和小型演示系统。服务端通过迁移文件创建表结构，通过种子数据装填演示商品、服务、门店和用户资料。虽然 SQLite 不一定适合高并发大型电商，但足以支撑当前示范系统的业务规则表达。",
            "数据表设计中有一个重要思想是“快照”。订单明细保存商品标题、封面、规格、单价和数量，而不是只保存商品 id；预约记录保存宠物名称、宠物类型、服务标题、服务价格、门店名称和时段名称。这是因为商品或服务后续可能被修改，如果历史订单只实时读取最新商品信息，就会出现用户过去购买的内容被后来编辑影响的问题。",
            "购物车表使用用户、商品和规格的组合保持唯一，同一用户重复加入同一规格时可以合并数量。订单表与订单明细表分开，是为了让一个订单包含多件商品。预约表则更像单项服务记录，因为一次预约通常对应一个服务、一个宠物、一个门店和一个时段。优惠券相关表把活动和用户领取记录分开，便于统计发放数量和记录每张券的使用状态。",
            "从字段类型看，项目大量使用文本字段保存状态、编号、JSON 列表和时间字符串。对于示范系统来说，这种写法直观，迁移成本低；对于生产系统，则可以进一步增加枚举约束、索引、审计字段和更严格的关系约束。本文保留当前实现的教学意义，不额外虚构生产环境才需要的复杂数据库方案。",
        ],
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
    add_body_many(
        doc,
        [
            "商品购买流程强调库存、购物车选中状态、地址和订单快照。创建订单时，后端从有效选中购物车项生成订单明细，并删除已结算购物车项。",
            "用户在商品详情页选择规格并加入购物车后，购物车页面会展示已选商品、数量、价格和可用状态。提交订单前，系统要求用户选择收货地址，并根据商品小计计算优惠券可用性。真正创建订单时，服务端会重新读取购物车和商品库存，避免用户页面停留太久导致库存信息过期。",
            "订单创建流程中有几个关键节点：首先检查购物车中是否存在有效且被选中的商品；其次读取每个商品的当前状态和库存；然后计算小计、优惠金额、运费和应付金额；最后创建订单、创建订单明细、扣减库存、标记优惠券已使用并删除已结算购物车项。这些操作共同组成一个事务，任何一步失败都不应留下不完整订单。",
        ],
    )
    add_figure(doc, FIGURES["purchase_flow"], "图3-2 商品购买流程", 5.8)
    add_body_many(
        doc,
        [
            "服务预约流程强调宠物档案、门店、日期和时段容量。预约提交前，后端会检查服务是否适配宠物类型、门店和时段是否有效，以及该时段是否已经满员。",
            "预约和商品购买最大的不同在于，预约消耗的是门店服务能力而不是仓库库存。用户需要先选择宠物档案，系统据此判断服务是否适配；再选择门店、日期和时间段，系统据此判断该时段是否仍有容量。预约成功后，记录中会保存宠物、服务、门店和时段快照，方便后续查看和后台处理。",
            "为了避免重复预约或超量预约，服务端不会完全相信前端展示的剩余名额，而是在提交时重新统计指定门店、日期和时段的已用数量。如果已用数量达到时段容量，接口会拒绝创建预约。这个规则看起来很小，却是预约系统能否可靠运行的核心。",
        ],
    )
    add_figure(doc, FIGURES["booking_flow"], "图3-3 服务预约流程", 5.8)


def add_implementation(doc):
    add_heading(doc, "4 系统实现", 1)
    add_heading(doc, "4.1 用户端功能实现", 2)
    add_body_many(
        doc,
        [
            "用户端以 Vue Router 组织页面，主要路由包括首页、分类、拍照搜商品、商品列表、商品详情、AI 客服、服务、购物车、确认订单、地址、预约确认、订单列表、我的、宠物档案和优惠券等。Pinia store 负责缓存商品目录、购物车、订单、预约和用户资料状态。",
            "路由的 meta 字段保存标题、底部导航标识、是否公开页面、是否隐藏外壳和是否锁定视口等信息。登录页被标记为公开页面，首页、分类、服务、订单和我的页面被标记为底部导航主页面。路由守卫会在进入受保护页面前检查会话，未登录时跳转到登录页，并把原目标地址作为 redirect 参数保存。",
            "首页承担业务入口作用，用户可以按宠物类型切换商品和服务，也可以进入 AI 售前咨询或拍照搜商品。首页不是简单罗列所有数据，而是把推荐、分类、活动、服务和快捷入口组合在一起，让用户能从多个角度进入消费流程。图 4-1 中可以看到移动端界面以卡片和底部导航为主，符合手机端单手浏览的使用习惯。",
            "分类页和商品列表页承担筛选功能。用户可以按猫、狗或通用类型查看不同分类，也可以通过关键词进入商品列表。前端在路由 query 中保存筛选条件，这样用户刷新或返回时仍能保留当前筛选上下文。对一个小型商城来说，这种方案比建立复杂搜索状态管理更轻量，也更容易被初学者理解。",
            "商品详情页承担购买前决策。页面展示商品图片、标题、价格、会员价、标签、适用说明、规格和摘要信息，并提供加入购物车、立即购买和进入 AI 咨询的入口。用户选择规格后加入购物车，store 会调用真实 API 更新服务端购物车，再刷新本地状态。这样页面交互看起来像前端操作，实际数据仍由后端保存。",
            "购物车和确认订单页把浏览行为转化为订单行为。购物车页需要处理选中状态、数量增减、失效商品提示和价格汇总；确认订单页需要展示收货地址、商品明细、优惠券、备注和金额计算。项目中订单提交成功后会跳转到订单详情页，让用户获得明确结果，而不是只停留在一个提示弹窗上。",
            "服务模块与商品模块相互独立又共享相似体验。服务列表展示洗护、美容、寄养等到店服务，服务详情页展示时长、价格、亮点、注意事项和可选门店。预约确认页要求选择宠物档案、门店、日期、时段、联系电话和备注。由于预约依赖宠物档案，系统把宠物资料维护放在用户中心中，形成从档案到预约的连续路径。",
            "会员、优惠券、订单和宠物档案页面构成用户中心。用户可以查看资料、编辑资料、维护地址和宠物档案，查看商品订单和服务预约，也可以查看优惠券列表。优惠券页面不仅展示可用券，还展示失效或不可用原因，这一点有助于减少“为什么不能用券”的困惑。",
            "AI 导购客服和 AI 拍照搜商品是用户端的辅助功能。AI 导购页面提供快捷问题、对话消息和商品推荐卡片，用户可以用宠物类型、年龄、预算和过敏情况缩小选择范围；服务端只把模型推荐映射回真实商品目录，避免推荐不存在的商品。拍照搜商品页面支持示例图或上传图，识别后展示标签、相似商品、图片相似度、AI 相似度和推荐理由，帮助用户从图片进入商品列表或商品详情。",
        ],
    )
    add_figure(doc, FIGURES["home"], "图4-1 用户端首页运行界面", 3.5)
    add_figure(doc, FIGURES["product"], "图4-2 商品详情运行界面", 3.5)
    add_table(
        doc,
        ["AI 功能", "页面入口", "关键实现"],
        [
            ["AI 导购客服", "首页 AI 售前咨询、商品详情 AI 咨询", "快捷问题进入对话；结合宠物情况和预算生成建议；推荐结果回到真实商品目录。"],
            ["AI 拍照搜商品", "拍照搜商品页面", "上传图或示例图识别标签；展示图片相似度、AI 相似度和推荐理由；结果可继续进入商品详情。"],
            ["后台 AI 商品信息生成", "后台商品表单", "根据分类、宠物类型、标题和价格生成标签、摘要、适用描述和规格 JSON，并进行字段校验。"],
        ],
        widths=[1900, 2600, 4860],
    )
    add_figure(doc, FIGURES["ai_consult"], "图4-3 AI 导购客服运行界面", 3.1)
    add_figure(doc, FIGURES["ai_visual_search"], "图4-4 AI 拍照搜商品运行界面", 3.1)

    add_heading(doc, "4.2 后台管理端实现", 2)
    add_body_many(
        doc,
        [
            "后台管理端使用独立的 admin 目录和独立 Vite 应用。路由守卫会检查管理员会话，没有管理员密钥时跳转到登录页。登录后，管理员可以维护分类、商品、服务、门店、时段、优惠券、订单和预约。商品与服务表单还接入了 AI 草稿接口，用于生成商品介绍、规格 JSON 或服务摘要。",
            "后台页面采用侧边栏加内容区的布局。侧边栏包括概览、分类、商品、服务、门店、时段、订单、预约和优惠券入口；内容区根据路由展示对应管理页面。与用户端强调沉浸式移动体验不同，后台更强调信息密度和重复操作效率，因此表格、筛选、状态按钮和编辑弹窗是主要交互方式。",
            "分类管理用于维护商品分类的名称、slug、适用宠物类型、排序、封面和启用状态。商品管理在分类基础上维护标题、副标题、价格、会员价、原价、库存、状态、标签、规格、摘要、适用说明和图片。服务管理维护服务标题、价格、时长、亮点、摘要和注意事项。门店与时段管理则为预约功能提供基础数据。",
            "订单和预约管理承担履约角色。订单通常包含待发货、已完成、已取消等状态；预约通常包含待服务、已完成、已取消等状态。后台改变状态后，用户端订单列表或预约列表应能看到最新结果。这个设计虽然没有接入真实物流或门店排班系统，但已经呈现出运营后台的基本职责。",
            "优惠券后台包括活动列表和发券记录。管理员可以创建面向商品、服务或通用场景的优惠活动，配置名称、说明、抵扣金额、使用门槛、总量、状态和有效期，也可以向指定用户发放优惠券。服务端会在用户下单或预约时检查目标类型、有效期、门槛和状态，避免前端错误使用。",
            "AI 草稿功能服务于后台录入效率。商品草稿接口会根据分类、宠物类型、标题、副标题和价格等上下文，生成标签、摘要、适用描述或规格 JSON；服务草稿接口会生成服务亮点、摘要和注意事项。接口会要求模型返回 JSON，并在服务端进行字段长度、数组长度和必填项校验，降低 AI 输出直接污染表单的风险。图 4-5 展示的后台表单已经能把 AI 生成介绍和 AI 生成规格放进真实编辑流程。",
        ],
    )
    add_figure(doc, FIGURES["admin_ai_product"], "图4-5 后台商品 AI 生成界面", 6.1)

    add_heading(doc, "4.3 后端服务实现", 2)
    add_body_many(
        doc,
        [
            "后端入口 `createApp` 会加载环境配置、初始化 SQLite 数据库、执行迁移、装填演示数据，并注册公开、认证、用户、后台和微信相关路由。公开接口提供商品和服务浏览；用户接口提供资料、地址、宠物、购物车、订单和预约；后台接口统一通过管理员中间件保护。",
            "服务端配置由环境变量和默认值组合而成，包括数据库路径、上传目录、管理员密钥、AI 模型配置、视觉识别配置和微信相关配置。应用启动时会确保上传目录存在，随后初始化数据库并执行迁移。如果数据库中没有用户数据，系统会装填演示数据；优惠券演示数据也会被确保存在，便于本地运行时直接体验完整流程。",
            "订单服务是后端业务规则最集中的部分之一。`createUserOrder` 会读取用户地址和当前选中购物车项，检查商品是否存在、是否上架、库存是否足够，再计算会员价、小计、优惠、运费和应付金额。它保存订单和订单明细时使用商品快照，同时扣减库存、标记优惠券已使用并删除购物车项。取消订单时，如果订单仍处于待发货状态，系统会把对应商品库存加回。",
            "预约服务体现了另一类业务规则。`createUserBooking` 会校验宠物、服务、门店、时段和联系电话，检查服务是否适配宠物类型，再统计指定门店和日期下该时段已经被使用的数量。只有容量未满时，系统才会创建预约记录。预约记录保存宠物、服务、门店和时段快照，并支持待服务状态下取消。",
            "优惠券服务在订单和预约之间复用。它会判断优惠券活动是否启用、用户券是否可用、是否在有效期内、是否满足金额门槛，以及目标类型是否匹配商品或服务。优惠券抵扣金额不会超过当前小计，使用后会写入 used 状态和关联订单或预约 id。这样同一张券不会被重复使用，也不会被用于错误业务场景。",
            "AI 咨询服务负责把用户问题、会话历史、当前商品和商品目录组织成模型请求。系统提示要求模型用中文回答、不要编造库存和医疗承诺，并要求输出 JSON。服务端会解析模型返回内容，提取回复和推荐商品 id，再用数据库中的真实商品过滤推荐结果。这个过程把模型当作建议生成器，而不是最终数据源。",
            "视觉搜索服务由图片识别和相似度评估组成。前端上传或选择图片后，服务端先获得识别标签、关键词、宠物类型和分类提示，再把候选商品的标题、副标题、标签、分类和适用宠物传给相似度评估逻辑。服务端会把英文或内部枚举转换为中文展示标签，并对相似度做范围限制，避免模型返回异常分数。",
            "上传服务负责处理后台图片文件。它会检查文件信息、生成文件名、保存到上传目录，并返回可被前端访问的 URL。当前项目使用本地 uploads 目录，适合本地演示；若部署到生产环境，可以把这一层替换为云对象存储，而不必大幅改动商品或服务表单。",
            "错误处理采用统一的 AppError 结构。业务层发现参数缺失、资源不存在、库存不足、时段满员、优惠券不可用或 AI 上游失败时，会抛出带状态码和业务码的错误，最终由错误处理中间件转成 API 响应。统一错误格式有助于前端展示准确提示，也有助于测试用例检查边界条件。",
        ],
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
        "项目测试采用 Vitest、Vue Test Utils 与 Supertest。前端测试关注路由、组件、store 和页面交互；服务端测试关注 API、数据库、鉴权、订单事务、预约容量和 AI 接口数据校验。测试不是论文中的装饰，而是证明系统行为是否和设计一致的重要证据。",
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
    add_body_many(
        doc,
        [
            "前端测试主要覆盖用户能看见和操作的部分。路由外壳测试会检查主页面是否显示底部导航，二级页面是否显示顶部栏，AI 咨询页面是否锁定视口；首页、分类页、服务页、搜索页和商品详情页测试会检查数据加载、点击跳转、筛选条件和关键按钮。购物车到订单的流程测试则模拟用户选择商品、进入确认页、提交订单并跳转详情。",
            "用户会话测试关注登录保护。移动端路由守卫会在访问受保护页面前调用会话检查，未登录时跳转登录页，登录后返回原页面；带微信 OAuth token 的登录路径会消费 token 并建立会话。后台端也有会话测试，检查未登录时不能进入管理页面，登录后才能访问后台内容。",
            "服务端测试更偏向业务边界。公开接口测试检查分类、商品、服务、门店和时段数据；购物车测试检查同规格商品是否合并、数量是否合法、失效商品是否被标记；订单测试检查库存不足不能下单、下单后扣减库存和清理购物车、取消订单后库存恢复；预约测试检查宠物适配、时段容量、创建预约、取消预约和详情查询。",
            "后台测试覆盖目录维护和运营动作。分类、商品、服务、门店、时段等 CRUD 测试确保管理员接口能够创建、修改、查询和更新状态；订单和预约后台测试检查状态更新；优惠券后台测试检查活动创建、活动更新、发券、禁用和用户券状态处理。由于后台接口影响用户端可见数据，这些测试能降低管理端改动引起前台异常的风险。",
            "AI 相关测试重点不是验证模型是否聪明，而是验证系统如何处理模型输出。AI 咨询接口测试会检查模型响应能否被解析、推荐商品是否来自真实商品目录、异常上游错误是否被转换为可控错误。视觉搜索测试会检查图片识别、中文标签、相似度排序和商品过滤。后台 AI 草稿测试会检查 JSON 格式、字段长度和缺失字段处理。",
            "项目还保留了 Playwright 截图作为界面运行证据。截图无法替代自动化测试，但能直观看到页面在浏览器中的实际样子。本文使用首页、商品详情、AI 导购客服、AI 拍照搜商品和后台 AI 商品信息生成截图，是为了让读者把文字描述和真实界面对应起来。对小学生读者来说，截图也能帮助理解“系统实现”不是纯文字，而是有可见页面和可操作流程。",
            "从测试内容可以看出，项目不仅检查页面是否能打开，也检查了业务边界。例如库存不足时订单不能创建，取消订单会恢复库存，服务时段满员会返回错误，后台接口缺少管理员密钥时会被拒绝。这些测试能帮助项目在持续修改后保持基本稳定。",
            "测试覆盖仍有继续扩展空间。当前项目主要验证核心流程和关键边界，若面向真实生产环境，还需要补充支付回调、退款、物流、图片上传安全、并发下单、并发预约、权限分级和审计日志等测试。考虑到本文是示范论文，当前测试材料已经足以支撑对系统质量的基本说明。",
            "从论文写作角度看，测试章节的作用是回答“系统是否真的能按预期工作”。如果论文只有需求和实现，而没有测试，就像只说造了一座桥，却没有说明桥能不能承重。PetLife 的测试材料虽然不是大型项目级别，但覆盖了用户端、后台端和服务端三个层面，能让读者看到软件项目需要被验证，而不是写完代码就结束。",
        ],
    )


def add_conclusion(doc):
    add_heading(doc, "6 总结", 1)
    add_body_many(
        doc,
        [
            "PetLife 项目展示了一个小型移动端微商城从需求分析到系统实现的完整轮廓。它的核心价值不是某一个页面，而是把商品、服务、宠物档案、会员优惠和后台运营串联成闭环。通过前端路由和状态管理，用户可以顺畅完成浏览、加购、结算和预约；通过后端分层和数据库事务，系统能够集中处理库存、优惠券、订单快照和预约容量。",
            "从技术结构看，项目没有追求复杂架构，而是使用 Vue 3、Pinia、Vue Router、Express 和 SQLite 这些直接、常见、容易运行的工具。这样的选择适合课程项目和家庭阅读示范：读者可以把一个功能从页面追到接口，再从接口追到服务和数据库，不会被过多基础设施遮住业务逻辑。",
            "从业务规则看，项目最值得保留的部分是订单和预约的可靠性处理。订单使用事务处理库存、购物车、优惠券和订单明细；预约在创建前校验宠物、服务、门店、时段和容量；优惠券在商品和服务场景中复用同一套可用性判断。这些规则虽然朴素，却体现了真实系统中“数据要对得上”的基本要求。",
            "从用户体验看，系统把移动端消费场景和后台运营场景分开实现。用户端更关注顺畅、清晰和可见反馈，后台端更关注列表、表单和状态管理。AI 导购客服、拍照搜商品和后台 AI 商品信息生成进一步把“选择商品”和“录入商品资料”这两类高成本动作做成可辅助流程，但最终交易、库存、预约和表单数据仍由后端规则校验。这种差异说明软件界面设计不能只看技术栈，还要看使用者是谁。",
            "项目仍然有继续完善的空间。若面向真实生产环境，需要补充更完整的注册登录、权限分级、支付、物流、退款、审计日志、图片云存储、限流、输入安全、日志监控和更严格的数据备份策略。AI 功能也需要更完整的安全策略，例如敏感内容过滤、提示词版本管理、模型响应审计和失败降级。",
            "若面向教学展示，当前版本已经足以说明论文中常见的“背景、需求、设计、实现、测试、总结”是如何围绕一个真实代码项目展开的。论文并不是把代码逐行翻译成文字，而是从代码中抽取有意义的问题、结构、规则和证据，再用清楚的章节组织起来。希望这份示范材料能让孩子看到，技术论文的本质是在认真说明一件事情为什么值得做、怎样做、做到了什么程度。",
        ],
    )

    add_heading(doc, "参考资料", 1)
    for item in [
        "项目源码：src、admin/src、server/src。",
        "数据库迁移文件：server/src/db/migrations/*.sql。",
        "系统设计资料：docs/superpowers/specs/2026-04-21-petlife-backend-api-sqlite-design.md。",
        "图表源码：docs/petlife-mermaid-diagrams.md。",
        "答辩材料：PetLife_宠物生活馆系统设计与实现_PPT。",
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
