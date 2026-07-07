from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Inches, Pt, RGBColor
from PIL import Image


BASE_DIR = Path(__file__).resolve().parents[1]
OUT_DOCX = BASE_DIR / "PetLife_课程报告_按模板填写.docx"
SUBMISSION_DOCX = BASE_DIR / "大作业报告.docx"

DIAGRAM_DIR = BASE_DIR / "work" / "original_media" / "word" / "media"
SCREEN_DIR = BASE_DIR / "work" / "screenshots"


FIGURES = {
    "architecture": DIAGRAM_DIR / "image1.png",
    "mobile_structure": DIAGRAM_DIR / "image2.png",
    "home_modules": DIAGRAM_DIR / "image3.png",
    "backend_layers": DIAGRAM_DIR / "image4.png",
    "purchase_flow": DIAGRAM_DIR / "image5.png",
    "booking_flow": DIAGRAM_DIR / "image6.png",
    "home": SCREEN_DIR / "petlife-mobile-home.png",
    "product": SCREEN_DIR / "petlife-mobile-product-detail.png",
    "cart": SCREEN_DIR / "petlife-mobile-cart.png",
    "order_confirm": SCREEN_DIR / "petlife-mobile-order-confirm.png",
    "booking_confirm": SCREEN_DIR / "petlife-mobile-booking-confirm.png",
    "admin_dashboard": SCREEN_DIR / "petlife-admin-dashboard-desktop.png",
    "admin_products": SCREEN_DIR / "petlife-admin-products-desktop.png",
}


ACCENT = RGBColor(46, 116, 181)
DARK_ACCENT = RGBColor(31, 77, 120)
MUTED = RGBColor(89, 89, 89)


def set_font(run, size=None, bold=None, color=None, font="SimSun"):
    run.font.name = font
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.font.bold = bold
    if color is not None:
        run.font.color.rgb = color
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.rFonts
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    for key in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
        rfonts.set(qn(key), font)


def set_paragraph_font(paragraph, size=11, bold=False, color=None, font="SimSun"):
    for run in paragraph.runs:
        set_font(run, size=size, bold=bold, color=color, font=font)


def set_cell_shading(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_cell_width(cell, width_dxa):
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_w = tc_pr.find(qn("w:tcW"))
    if tc_w is None:
        tc_w = OxmlElement("w:tcW")
        tc_pr.append(tc_w)
    tc_w.set(qn("w:type"), "dxa")
    tc_w.set(qn("w:w"), str(width_dxa))


def set_table_width(table, width_dxa=9360, indent_dxa=120):
    tbl_pr = table._tbl.tblPr
    tbl_w = tbl_pr.find(qn("w:tblW"))
    if tbl_w is None:
        tbl_w = OxmlElement("w:tblW")
        tbl_pr.append(tbl_w)
    tbl_w.set(qn("w:type"), "dxa")
    tbl_w.set(qn("w:w"), str(width_dxa))

    tbl_ind = tbl_pr.find(qn("w:tblInd"))
    if tbl_ind is None:
        tbl_ind = OxmlElement("w:tblInd")
        tbl_pr.append(tbl_ind)
    tbl_ind.set(qn("w:type"), "dxa")
    tbl_ind.set(qn("w:w"), str(indent_dxa))


def set_table_grid(table, widths):
    tbl_grid = table._tbl.tblGrid
    if tbl_grid is None:
        tbl_grid = OxmlElement("w:tblGrid")
        table._tbl.insert(0, tbl_grid)
    for child in list(tbl_grid):
        tbl_grid.remove(child)
    for width in widths:
        grid_col = OxmlElement("w:gridCol")
        grid_col.set(qn("w:w"), str(width))
        tbl_grid.append(grid_col)
    for row in table.rows:
        for cell, width in zip(row.cells, widths):
            set_cell_width(cell, width)


def add_heading(doc, text, level=1):
    paragraph = doc.add_paragraph(style=f"Heading {level}")
    run = paragraph.add_run(text)
    if level == 1:
        set_font(run, size=16, bold=True, color=ACCENT, font="SimHei")
        paragraph.paragraph_format.space_before = Pt(16)
        paragraph.paragraph_format.space_after = Pt(8)
    elif level == 2:
        set_font(run, size=13, bold=True, color=ACCENT, font="SimHei")
        paragraph.paragraph_format.space_before = Pt(12)
        paragraph.paragraph_format.space_after = Pt(6)
    else:
        set_font(run, size=12, bold=True, color=DARK_ACCENT, font="SimHei")
        paragraph.paragraph_format.space_before = Pt(8)
        paragraph.paragraph_format.space_after = Pt(4)
    return paragraph


def add_body(doc, text, first_line=True):
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.space_after = Pt(6)
    paragraph.paragraph_format.line_spacing = 1.1
    if first_line:
        paragraph.paragraph_format.first_line_indent = Cm(0.74)
    run = paragraph.add_run(text)
    set_font(run, size=11, font="SimSun")
    return paragraph


def add_bullet(doc, text):
    paragraph = doc.add_paragraph(style="List Bullet")
    paragraph.paragraph_format.space_after = Pt(4)
    run = paragraph.add_run(text)
    set_font(run, size=11, font="SimSun")
    return paragraph


def add_numbered(doc, text):
    paragraph = doc.add_paragraph(style="List Number")
    paragraph.paragraph_format.space_after = Pt(4)
    run = paragraph.add_run(text)
    set_font(run, size=11, font="SimSun")
    return paragraph


def add_caption(doc, text):
    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.space_before = Pt(3)
    paragraph.paragraph_format.space_after = Pt(9)
    run = paragraph.add_run(text)
    set_font(run, size=9, color=MUTED, font="SimSun")
    return paragraph


def usable_image_width(path, max_width):
    with Image.open(path) as image:
        width, height = image.size
    if width == 0:
        return max_width
    return max_width


def add_figure(doc, path, caption, width_inches=6.25):
    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.space_before = Pt(4)
    paragraph.paragraph_format.space_after = Pt(0)
    run = paragraph.add_run()
    run.add_picture(str(path), width=Inches(usable_image_width(path, width_inches)))
    add_caption(doc, caption)


def add_table(doc, headers, rows, widths=None):
    table = doc.add_table(rows=1, cols=len(headers))
    table.style = "Table Grid"
    table.alignment = WD_ALIGN_PARAGRAPH.CENTER
    table.autofit = False
    set_table_width(table)
    if widths:
        set_table_grid(table, widths)

    header_cells = table.rows[0].cells
    for idx, text in enumerate(headers):
        cell = header_cells[idx]
        set_cell_shading(cell, "F2F4F7")
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        cell.text = ""
        paragraph = cell.paragraphs[0]
        paragraph.paragraph_format.space_after = Pt(0)
        run = paragraph.add_run(text)
        set_font(run, size=10.5, bold=True, font="SimHei")

    for row in rows:
        cells = table.add_row().cells
        for idx, text in enumerate(row):
            cell = cells[idx]
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            cell.text = ""
            paragraph = cell.paragraphs[0]
            paragraph.paragraph_format.space_after = Pt(0)
            paragraph.paragraph_format.line_spacing = 1.1
            run = paragraph.add_run(str(text))
            set_font(run, size=10, font="SimSun")

    doc.add_paragraph()
    return table


def add_code_block(doc, code):
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.left_indent = Cm(0.5)
    paragraph.paragraph_format.space_before = Pt(3)
    paragraph.paragraph_format.space_after = Pt(8)
    for line_no, line in enumerate(code.splitlines()):
        if line_no:
            paragraph.add_run().add_break()
        run = paragraph.add_run(line)
        set_font(run, size=9.5, font="Menlo")
    return paragraph


def configure_document(doc):
    section = doc.sections[0]
    section.page_width = Cm(21.0)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2.54)
    section.bottom_margin = Cm(2.54)
    section.left_margin = Cm(2.54)
    section.right_margin = Cm(2.54)
    section.header_distance = Cm(1.25)
    section.footer_distance = Cm(1.25)

    normal = doc.styles["Normal"]
    normal.font.name = "SimSun"
    normal.font.size = Pt(11)
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), "SimSun")
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.1

    for style_name in ("Heading 1", "Heading 2", "Heading 3"):
        style = doc.styles[style_name]
        style.font.name = "SimHei"
        style._element.rPr.rFonts.set(qn("w:eastAsia"), "SimHei")


def set_section_break_type(section, value="nextPage"):
    sect_pr = section._sectPr
    type_el = sect_pr.find(qn("w:type"))
    if type_el is None:
        type_el = OxmlElement("w:type")
        sect_pr.insert(0, type_el)
    type_el.set(qn("w:val"), value)


def add_cover(doc):
    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.space_before = Pt(60)
    run = paragraph.add_run("浙江万里学院 2025/2026 学年第二学期")
    set_font(run, size=16, bold=True, font="SimHei")

    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.space_after = Pt(36)
    run = paragraph.add_run("《移动互联网软件高级开发技术》大作业课程报告")
    set_font(run, size=15, bold=True, font="SimHei")

    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = paragraph.add_run("题  目")
    set_font(run, size=18, bold=True, font="SimHei")

    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.space_after = Pt(42)
    run = paragraph.add_run("PetLife 宠物生活馆移动端 Web 与后台管理系统设计与实现")
    set_font(run, size=18, bold=True, font="SimHei")

    fields = [
        "★姓名：____________  班级：____________  学号：____________",
        "姓名：______________  班级：____________  学号：____________",
        "姓名：______________  班级：____________  学号：____________",
        "姓名：______________  班级：____________  学号：____________",
        "完成日期：2026 年 7 月",
    ]
    for field in fields:
        paragraph = doc.add_paragraph()
        paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
        paragraph.paragraph_format.space_after = Pt(10)
        run = paragraph.add_run(field)
        set_font(run, size=13, font="SimSun")

    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.space_before = Pt(96)
    run = paragraph.add_run("（★为本项目的主要负责同学）")
    set_font(run, size=10.5, font="SimSun")

    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.space_before = Pt(18)
    run = paragraph.add_run("大数据与软件学院")
    set_font(run, size=13, bold=True, font="SimHei")

    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = paragraph.add_run("二零二六年七月")
    set_font(run, size=13, font="SimSun")



def add_overview(doc):
    heading = add_heading(doc, "一、项目概述（500字以内）", 1)
    heading.paragraph_format.page_break_before = True
    add_body(
        doc,
        "PetLife 宠物生活馆系统面向养宠用户的商品购买、到店服务预约、宠物档案和会员优惠场景，采用前后端分离架构实现移动端用户应用、后台管理应用和 Express 服务端。用户端使用 Vue 3、Vite、Vue Router 与 Pinia 完成首页推荐、分类筛选、商品详情、购物车、订单、预约、优惠券、AI 导购客服和拍照搜商品；后台端完成分类、商品、服务、门店、时段、优惠券、订单、预约管理和 AI 商品/服务资料生成；服务端使用 Node.js、Express、SQLite 与分层仓储实现 API、鉴权、事务和数据持久化。项目已形成浏览商品、加入购物车、结算下单、服务预约、后台履约的闭环，并通过 Vitest、Supertest 与 Playwright 截图材料验证核心页面和接口。项目亮点是在课程要求的宠物网站购物车模块基础上，进一步整合服务预约、优惠券运营和 AI 辅助决策。"
    )


def add_deployment(doc):
    add_heading(doc, "二、部署指南", 1)
    add_body(
        doc,
        "项目提交物包含移动端前台、后台管理端和服务端三个子系统。部署时需要准备 Node.js 与 npm 环境，服务端使用 SQLite 文件数据库，不依赖额外安装的 MySQL 或 PostgreSQL。前后台开发服务器通过 Vite 代理访问后端 `/api` 和 `/uploads`；AI 导购、拍照搜商品和后台 AI 草稿为增强功能，若未配置模型密钥，普通商品、购物车、订单、预约和后台管理流程仍可运行。"
    )
    add_table(
        doc,
        ["项目", "目录", "启动命令", "访问地址或说明"],
        [
            ["服务端", "server/", "npm run dev:server", "默认监听 http://127.0.0.1:8787，提供 API 与上传文件访问。"],
            ["用户前台", "根目录 src/", "npm run dev", "默认访问 http://127.0.0.1:5173，Vite 代理到后端。"],
            ["后台管理", "admin/", "npm run dev:admin", "默认访问 http://127.0.0.1:5174，管理员密钥来自环境变量 ADMIN_KEY。"],
        ],
        widths=[1600, 1900, 2100, 3760],
    )
    add_heading(doc, "2.1 从代码到首页访问的闭环步骤", 2)
    for step in [
        "在项目根目录执行 `npm install`，在 `admin/` 和 `server/` 目录分别执行 `npm install`，确保三个子项目依赖完整。",
        "检查环境配置。服务端默认 `PORT=8787`、`DB_PATH=./data/petlife.sqlite`、`ADMIN_KEY=petlife-admin-demo`、`UPLOAD_DIR=./uploads`；若需要 AI 功能，可补充 `SILICONFLOW_API_KEY`、`DEEPSEEK_API_KEY` 或视觉识别相关配置。",
        "执行 `npm run dev:server` 启动后端。后端启动时会执行数据库迁移，若用户表为空会装填演示种子数据，并确保演示优惠券存在。",
        "执行 `npm run dev` 启动移动端前台，浏览器访问 `http://127.0.0.1:5173` 可看到 PetLife 首页。",
        "执行 `npm run dev:admin` 启动后台管理端，访问 `http://127.0.0.1:5174`，输入管理员密钥后进入电脑端后台概览。",
    ]:
        add_numbered(doc, step)
    add_body(doc, "生产构建可分别执行 `npm run build` 与 `npm run build:admin`；服务端可通过 `npm --prefix server run test` 运行接口测试，前端与后台可通过 `npm run test`、`npm --prefix admin run test` 运行组件和流程测试。")


def add_requirements(doc):
    add_heading(doc, "三、需求分析", 1)
    add_body(
        doc,
        "项目用户分为普通养宠用户和后台管理员两类。普通用户关注商品购买、服务预约、宠物资料、优惠券和智能导购；管理员关注商品目录、门店服务、时段配置、优惠券运营、订单履约和预约处理。"
    )
    add_heading(doc, "1、用户需求分析", 2)
    add_table(
        doc,
        ["用户角色", "使用场景", "对应功能"],
        [
            ["普通用户", "第一次进入平台，希望快速理解平台提供什么服务。", "首页主视觉、宠物类型切换、快捷入口、热门服务、热卖商品、AI 咨询和会员权益入口。"],
            ["商品购买用户", "浏览宠物食品、零食、清洁和出行用品，并完成购买。", "分类筛选、商品列表、拍照搜商品、商品详情、规格选择、加入购物车、数量修改、优惠券选择、确认订单和订单详情。"],
            ["服务预约用户", "为宠物预约洗护、美容、健康护理或寄养服务。", "服务列表、服务详情、门店选择、日期时段选择、宠物档案选择、预约确认和预约详情。"],
            ["长期养宠用户", "需要维护宠物信息，使服务预约更准确。", "宠物档案新增、编辑、头像、品种、体重、过敏项和偏好信息维护。"],
            ["管理员", "维护商品/服务资料并处理运营记录。", "后台概览、分类、商品、服务、门店、时段、优惠券、订单、预约管理，以及 AI 商品/服务资料草稿生成。"],
        ],
        widths=[1450, 3300, 4610],
    )
    add_heading(doc, "2、系统需求分析", 2)
    add_table(
        doc,
        ["需求类型", "具体要求", "项目实现方式"],
        [
            ["性能需求", "局域网开发环境下前台页面和后台列表应能秒级响应；商品、服务和预约数据通过分页或列表接口加载。", "Vite 前端开发服务器提供快速热更新；Express 只承担 API 入口；SQLite 用轻量查询支撑课程项目规模。"],
            ["安全性需求", "后台管理需要管理员校验，用户订单和预约接口需要会话鉴权与参数校验，密码或密钥不应直接写在前端。", "用户接口使用 Bearer Token 会话；后台 API 使用 `x-admin-key` 校验；后端 validators 统一校验必填字段、日期、状态和 JSON 草稿。"],
            ["可用性需求", "移动端主要流程应适合手机单手操作，后台应适合电脑端表格管理。", "前台使用底部导航、吸底操作条和卡片式移动页面；后台使用电脑端左侧导航和表格列表。"],
            ["数据一致性需求", "订单创建要扣减库存、清理购物车并记录优惠券；取消订单要回滚库存；预约要检查时段容量。", "订单服务使用数据库事务写订单项、快照和优惠券状态；预约服务在事务内检查时段容量并生成宠物、服务、门店快照。"],
            ["智能辅助需求", "AI 只能辅助导购、视觉搜索和后台录入，不能绕开真实商品、库存和表单校验。", "AI 咨询推荐会回查真实商品目录；视觉搜索返回识别标签和相似度；后台 AI 草稿必须通过 JSON 结构和字段长度校验。"],
            ["可维护性需求", "前台、后台、服务端职责清晰，便于小组协作和后续二次开发。", "根目录按 `src/`、`admin/`、`server/`、`docs/` 分层，服务端按 routes/controllers/services/repositories/db 划分。"],
        ],
        widths=[1500, 3900, 3960],
    )


def add_tech_stack(doc):
    add_heading(doc, "四、技术选型", 1)
    add_body(
        doc,
        "技术选型围绕移动互联网课程要求和项目规模确定。前后台均采用 Vue 3 生态，便于组件化开发、路由组织和状态复用；服务端采用 Node.js 与 Express，能够快速建立 REST API；数据库采用 SQLite，便于随项目代码一起提交和演示；AI 与视觉搜索能力作为服务端辅助模块接入，避免让模型直接决定业务数据。"
    )
    add_table(
        doc,
        ["层次", "技术", "选择原因及与需求的契合度"],
        [
            ["移动端前台", "Vue 3、Vite、Vue Router、Pinia", "Vue 3 适合组件化页面开发，Vite 启动和构建速度快，Router 支撑首页、分类、商品、服务、订单、我的等页面，Pinia 管理购物车和预约状态。"],
            ["后台管理端", "Vue 3、Vite、Vue Router、Pinia", "后台需要多列表和表单管理，复用同一技术栈能减少学习成本；独立 admin 目录便于与用户端分开部署。"],
            ["服务端", "Node.js、Express、dotenv、multer", "Express 适合实现 REST API；dotenv 管理端口、数据库和管理员密钥；multer 处理商品、服务和宠物图片上传。"],
            ["数据库", "SQLite、better-sqlite3", "SQLite 无需独立数据库服务，适合课程项目演示；better-sqlite3 支持同步事务，便于保证订单和预约数据一致性。"],
            ["AI 与视觉搜索", "OpenAI 兼容 Chat API、TensorFlow.js/MobileNet", "AI 导购和后台草稿通过服务端代理请求模型；视觉搜索结合识别标签、候选商品和相似度评分，返回可解释推荐。"],
            ["测试与验证", "Vitest、Supertest、Playwright MCP", "Vitest/Supertest 用于接口、组件和业务边界验证；Playwright MCP 用于从真实页面截取前台移动端和后台电脑端界面。"],
        ],
        widths=[1500, 2500, 5360],
    )


def add_design(doc):
    add_heading(doc, "五、项目设计", 1)
    add_body(
        doc,
        "系统采用三端协同设计：移动端前台负责用户体验，后台管理端负责运营维护，Node.js 后端负责业务规则、数据持久化和统一响应。前后台通过 `/api/public`、`/api/auth`、`/api/user`、`/api/admin` 等接口访问服务端，数据最终保存在 SQLite 数据库和上传目录中；AI 咨询、视觉搜索和后台资料生成均作为服务端受控接口接入。"
    )
    add_heading(doc, "1、框架设计", 2)
    add_figure(doc, FIGURES["architecture"], "图1 项目总体架构图", 6.25)
    add_body(
        doc,
        "移动端页面被统一纳入 Vue Router，底部导航覆盖首页、分类、服务、订单和我的五个主入口；商品详情、确认订单、预约确认等深层流程通过独立路由承载。"
    )
    add_figure(doc, FIGURES["mobile_structure"], "图2 移动端页面结构图", 6.25)
    add_body(
        doc,
        "首页承担品牌展示和业务分流，包含运营横幅、宠物类型切换、快捷入口、热门服务、组合推荐、热卖商品和会员权益等模块。"
    )
    add_figure(doc, FIGURES["home_modules"], "图3 首页功能模块结构图", 6.25)
    add_body(
        doc,
        "服务端分为路由层、控制器层、服务层、仓储层和数据库层。路由层只负责 URL 分发，控制器层处理请求与响应，服务层实现业务规则，仓储层封装 SQL 操作，数据库层负责迁移和演示数据。"
    )
    add_figure(doc, FIGURES["backend_layers"], "图4 后端分层结构图", 5.4)

    add_heading(doc, "1.1 数据库与业务对象设计", 3)
    add_body(
        doc,
        "数据库围绕用户、地址、宠物、商品、服务、门店、时段、购物车、订单、预约、优惠券和会话展开。订单明细保存商品标题、规格、单价和封面快照；预约记录保存宠物、服务、门店和时段快照。这样即使后台后续修改商品或服务资料，历史订单和预约仍能保持创建时的业务含义。"
    )
    add_table(
        doc,
        ["数据对象", "核心字段或关系", "设计目的"],
        [
            ["用户与会话", "users、user_sessions、Bearer Token", "保存用户身份，支撑登录保护和用户接口鉴权。"],
            ["商品与分类", "categories、products、product_images、specs_json", "支撑分类筛选、商品详情、规格选择、库存状态和图片展示。"],
            ["购物车与订单", "cart_items、orders、order_items、库存与优惠券状态", "支撑加购、数量修改、确认订单、库存扣减和历史快照。"],
            ["服务预约", "pets、services、stores、time_slots、bookings", "支撑宠物档案、门店日期时段选择、预约容量和预约状态流转。"],
            ["优惠券", "coupon_campaigns、user_coupons", "支撑后台发券、用户可用券筛选、商品或服务场景抵扣。"],
        ],
        widths=[1900, 3600, 3860],
    )

    add_heading(doc, "1.2 核心业务流程", 3)
    add_body(doc, "商品购买流程从首页或分类页进入商品列表，再进入商品详情选择规格，加入购物车后修改数量并结算，最终进入订单详情。")
    add_figure(doc, FIGURES["purchase_flow"], "图5 商品购买流程图", 6.25)
    add_body(doc, "服务预约流程从服务页进入服务详情，选择门店、日期和时间段后进入预约确认页，选择宠物档案并提交，最后查看预约详情。")
    add_figure(doc, FIGURES["booking_flow"], "图6 服务预约流程图", 6.25)

    add_heading(doc, "1.3 新版界面运行截图", 3)
    add_body(
        doc,
        "以下界面截图来自项目现有运行材料。前台为 430×932 的移动端视口；后台管理端为 1440×900 的电脑端视口，可直观看到用户端与后台端的不同布局。"
    )
    add_figure(doc, FIGURES["home"], "图7 前台首页运行截图（移动端）", 4.2)
    add_figure(doc, FIGURES["product"], "图8 商品详情运行截图（移动端）", 4.2)
    add_figure(doc, FIGURES["cart"], "图9 购物车运行截图（移动端）", 4.2)
    add_figure(doc, FIGURES["order_confirm"], "图10 确认订单运行截图（移动端）", 4.2)
    add_figure(doc, FIGURES["booking_confirm"], "图11 预约确认运行截图（移动端）", 4.2)
    add_figure(doc, FIGURES["admin_dashboard"], "图12 后台概览运行截图（电脑端）", 6.25)
    add_figure(doc, FIGURES["admin_products"], "图13 后台商品管理运行截图（电脑端）", 6.25)


def add_interfaces(doc):
    add_heading(doc, "2、关键接口", 2)
    add_body(
        doc,
        "关键接口分为前端内部模块接口和后端 REST API 两类。前端内部接口主要体现路由、状态管理和页面之间的协作；后端 API 面向前台和后台提供数据读写能力。"
    )
    add_heading(doc, "2.1 前端内部关键模块", 3)
    add_table(
        doc,
        ["模块", "关键接口或方法", "作用"],
        [
            ["src/router/index.js", "`/`、`/category`、`/search`、`/product/:id`、`/ai-consult`、`/cart`、`/order/confirm`、`/service/:id`、`/booking/confirm`、`/coupons`", "统一管理移动端页面入口，使商品购买、AI 辅助、优惠券和服务预约流程可以按路由串联。"],
            ["src/stores/cart.js", "`fetchCart()`、`addProduct(product, specLabel, quantity, specKey)`、`updateQuantity(id, delta)`、`removeItem(id)`", "管理购物车拉取、添加、选择、数量修改、删除和失效商品清理。"],
            ["src/stores/booking.js", "`prepareFromService(service, selection)`、`fetchSlots()`、`submitBooking()`、`cancelBooking(id)`", "管理服务预约的服务、门店、日期、时段、宠物档案和提交状态。"],
            ["admin/src/router/index.js", "`/login`、`/products`、`/services`、`/stores`、`/time-slots`、`/orders`、`/bookings`、`/coupons`", "管理后台路由和登录守卫，未登录时重定向到管理员登录页。"],
        ],
        widths=[2100, 3950, 3310],
    )
    add_heading(doc, "2.2 后端对外关键 API", 3)
    add_table(
        doc,
        ["接口", "方法", "参数/请求体", "返回或作用"],
        [
            ["/api/public/categories", "GET", "可选 `petType`", "返回启用分类列表，供首页和分类页展示。"],
            ["/api/public/products", "GET", "`petType`、`categoryId`、`keyword`", "返回商品列表，包含价格、库存、标签和封面。"],
            ["/api/public/products/:id", "GET", "`id`", "返回商品详情、规格、图集、摘要和推荐信息。"],
            ["/api/public/ai-consult", "POST", "`message`、`messages`、可选 `productId`", "返回中文导购回复，并把模型推荐映射为真实商品。"],
            ["/api/public/visual-search/recognize", "POST", "图片或示例图信息", "返回识别标签、宠物类型、分类提示和候选商品线索。"],
            ["/api/auth/wechat-login", "POST", "演示登录参数", "建立移动端用户会话并返回 Token。"],
            ["/api/user/cart", "GET", "Header: `Authorization: Bearer <token>`", "返回当前用户购物车列表和选中状态。"],
            ["/api/user/cart/items", "POST", "`product_id`、`spec_key`、`spec_label`、`quantity`", "新增购物车项；若商品规格相同则按后端逻辑合并或更新。"],
            ["/api/user/cart/items/:id", "PUT/DELETE", "`quantity`、`selected` 或 `id`", "修改购物车数量/选中状态或移除指定商品。"],
            ["/api/user/orders", "POST", "`address_id`、`remark`、可选 `coupon_id`", "根据已选购物车项创建订单，事务化写入订单项、扣减库存并处理优惠券。"],
            ["/api/user/bookings", "POST", "`pet_id`、`service_id`、`store_id`、`time_slot_id`、`booking_date`、`contact_phone`、可选 `coupon_id`", "创建服务预约，校验宠物、服务、门店、时段、容量和优惠券。"],
            ["/api/user/coupons", "GET", "用户 Token", "返回用户优惠券及可用/不可用原因。"],
            ["/api/admin/products", "GET/POST", "Header: `x-admin-key`", "后台商品列表读取和新增。"],
            ["/api/admin/products/ai-draft", "POST", "商品上下文、生成模式", "生成商品标签、摘要、适用描述或规格 JSON 草稿。"],
            ["/api/admin/products/:id", "PUT/DELETE", "Header: `x-admin-key`", "后台商品编辑、上下架或删除。"],
            ["/api/admin/coupon-campaigns", "GET/POST", "活动名称、门槛、金额、有效期", "管理优惠券活动并支持向用户发券。"],
            ["/api/admin/orders/:id/status", "POST", "`status`", "后台更新订单履约状态。"],
            ["/api/admin/bookings/:id/status", "POST", "`status`", "后台更新预约服务状态。"],
        ],
        widths=[2500, 900, 3300, 2660],
    )
    add_heading(doc, "2.3 关键业务服务签名", 3)
    add_code_block(
        doc,
        "createUserOrder(db, userId, payload) -> OrderDetail\n"
        "createUserBooking(db, userId, payload) -> Booking\n"
        "getUserCart(db, userId) -> Cart\n"
        "createAiConsultReply({ db, config, chatClient, body }) -> AiReply\n"
        "createAdminProductAiDraft({ config, chatClient, body }) -> ProductDraft\n"
        "listAdminProducts(db, query) -> Product[]\n"
        "updateAdminOrder(db, id, payload) -> Order\n"
        "updateAdminBooking(db, id, payload) -> Booking",
    )
    add_body(
        doc,
        "订单服务的核心点是事务处理：读取已选购物车项、生成订单和订单项、扣减库存、处理优惠券并删除已结算购物车项。预约服务的核心点是容量校验：提交前检查宠物、服务、门店和时段是否有效，并确认该时段未超过可预约容量。AI 相关服务的核心点是输出受控：模型返回内容需要被解析、裁剪、校验，并最终映射回真实商品或表单字段。"
    )


def add_tests(doc):
    add_heading(doc, "六、系统测试", 1)
    add_body(
        doc,
        "系统测试围绕用户最常用路径和关键业务边界设计，包括首页访问、登录鉴权、商品购物车、确认订单、服务预约、优惠券、AI 功能和后台管理。测试材料来自项目中的 Vitest、Supertest 用例以及 Playwright 页面截图。"
    )
    add_table(
        doc,
        ["功能点", "预期行为", "边界条件", "实际行为"],
        [
            ["前台首页访问", "访问 `http://127.0.0.1:5173/#/` 后显示品牌主视觉、快捷入口、热门服务和底部导航。", "后端接口可用；图片资源可加载。", "Playwright 截图显示首页正常渲染，页面标题为 PetLife 宠物生活馆。"],
            ["商品详情与购物车", "进入商品详情页后能查看规格、价格、评分和购物车入口；购物车页能显示商品、数量按钮、已选件数和结算按钮。", "库存为 0 的商品应显示售罄或无法结算；数量不能小于 1。", "实测商品详情、购物车和确认订单页面均正常展示；购物车提供减少/增加数量和去结算入口。"],
            ["确认订单与优惠券", "从购物车进入确认订单页，展示地址、商品明细、优惠券、金额和提交订单入口。", "未选择有效商品、库存不足、优惠券过期或门槛不满足时应禁止或提示。", "测试用例覆盖下单后清理购物车、扣减库存、优惠券状态写入和取消订单回补库存。"],
            ["服务预约", "进入服务详情选择门店、日期、时段后点击立即预约，进入预约确认页并显示宠物、门店和价格。", "服务与宠物类型不匹配、时段容量已满、联系电话缺失时应阻止提交。", "预约测试覆盖宠物适配、时段容量、创建预约、取消预约和列表详情。"],
            ["AI 导购与拍照搜商品", "AI 咨询返回中文回复和真实商品推荐；视觉搜索返回标签、相似度和候选商品。", "AI 上游失败、模型返回坏 JSON、推荐不存在商品或相似度异常时应降级或过滤。", "AI 咨询、视觉搜索和后台 AI 草稿测试覆盖 JSON 解析、商品过滤、字段长度和异常转换。"],
            ["后台登录与运营管理", "访问后台后输入管理员密钥进入概览，商品、服务、优惠券、订单和预约页面可管理数据。", "未带 `x-admin-key` 的后台 API 请求应返回未授权；有关联数据的分类或商品删除应受限制。", "后台测试覆盖会话守卫、目录 CRUD、图片字段、优惠券活动、订单和预约状态更新。"],
            ["后端公开接口", "`GET /api/public/products`、`GET /api/public/services` 等返回统一 `code=0` 响应。", "接口路径错误时应返回 not found；参数非法时应返回业务错误码。", "public-api、cart-api、user-orders、user-bookings 等测试覆盖公开读取和用户业务接口。"],
            ["构建验证", "前台和后台能完成生产构建，说明依赖和模块引用完整。", "构建阶段若路由、组件或导入错误应失败。", "项目提供 `npm run build`、`npm run build:admin`、`npm run test:*` 脚本，便于提交前统一验证。"],
        ],
        widths=[1600, 3000, 2300, 2460],
    )


def add_summary(doc):
    add_heading(doc, "七、总结与反思", 1)
    add_body(
        doc,
        "通过 PetLife 项目开发，可以更直观地理解移动互联网软件开发不是简单堆叠页面，而是要同时处理业务流程、用户体验、状态管理、接口契约和数据一致性。商品购买链路和服务预约链路表面相似，实际约束差异明显：商品侧重点在购物车、库存、优惠券和订单快照；服务侧重点在宠物档案、门店时段和容量校验。如果没有清晰的状态边界，两条链路很容易互相影响。"
    )
    add_body(
        doc,
        "本项目的优点在于前台、后台和服务端边界较清楚，目录结构便于小组分工；移动端组件如商品卡片、服务卡片、吸底操作条、宠物卡片等提升了页面复用性；后端按 routes、controllers、services、repositories 分层，关键业务逻辑可以在服务层集中维护。AI 导购、拍照搜商品和后台 AI 草稿没有直接替代业务规则，而是先生成建议，再由服务端回查真实商品或校验结构化字段，这一点能降低智能功能带来的数据风险。"
    )
    add_body(
        doc,
        "开发过程中也暴露出一些问题。第一，需求持续扩展后，测试用例需要及时跟随业务字段变化，否则容易出现旧断言和新接口不一致的情况。第二，图片上传、商品状态、预约容量、优惠券门槛和 AI 上游异常等边界场景需要更多自动化测试覆盖。第三，当前鉴权和后台密钥适合课程项目，真实上线时还应补充正式注册登录、密码加密、Token 刷新、权限分级和审计日志。"
    )
    add_body(
        doc,
        "后续改进方向包括：补齐完整的支付、物流、退款和权限体系；为后台增加更明确的表单校验、操作确认和批量维护能力；为订单创建、取消、预约容量、优惠券抵扣和 AI 失败降级等关键路径增加更稳定的单元测试和接口测试。总体来看，项目已经覆盖宠物网站所要求的购物车模块，并在此基础上增加服务预约、优惠券运营、后台管理和 AI 辅助能力，能够体现移动端 Web 项目从需求分析到部署验证的完整过程。"
    )


def build_document():
    missing = [str(path) for path in FIGURES.values() if not path.exists()]
    if missing:
        raise FileNotFoundError("Missing figure files:\n" + "\n".join(missing))

    doc = Document()
    configure_document(doc)
    add_cover(doc)
    add_overview(doc)
    add_deployment(doc)
    add_requirements(doc)
    add_tech_stack(doc)
    add_design(doc)
    add_interfaces(doc)
    add_tests(doc)
    add_summary(doc)
    doc.save(OUT_DOCX)
    doc.save(SUBMISSION_DOCX)
    print(OUT_DOCX)
    print(SUBMISSION_DOCX)


if __name__ == "__main__":
    build_document()
