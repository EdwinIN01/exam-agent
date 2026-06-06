# Exam Agent - AI 考试陪学系统

基于本地知识库的 AI 闭环陪学工具，服务于单一垂直考试的备考全流程：资料上传 → 智能问答 → 模拟测验 → 复盘报告。

## 技术栈

| 层 | 技术 |
|----|------|
| 后端框架 | Python 3.10+ / FastAPI |
| 向量数据库 | ChromaDB（本地持久化） |
| 业务数据库 | SQLite |
| 大模型 | DeepSeek（通过 OpenAI 兼容 API 接入） |
| 前端 | HTML + CSS + 原生 JavaScript |

## 项目结构

```
├── main.py              # FastAPI 入口，路由调度
├── database.py           # SQLite 连接与业务查询
├── rag_engine.py         # RAG 检索、文档解析、大模型调用
├── static/
│   ├── index.html        # 前端页面骨架
│   ├── style.css         # 全局样式
│   └── app.js            # 前端交互逻辑
├── memory-bank/          # 项目文档（需求、计划、进度）
├── chroma_data/          # ChromaDB 本地向量存储（自动生成）
├── exam_agent.db         # SQLite 数据库文件（自动生成）
├── .env                  # 环境变量（API Key，不提交）
└── README.md
```

## 快速开始

### 1. 安装依赖

```bash
pip install fastapi uvicorn python-multipart openai chromadb python-docx PyMuPDF python-dotenv
```

### 2. 配置 API Key

在项目根目录创建 `.env` 文件：

```
LLM_API_KEY="你的API Key"
LLM_BASE_URL="https://api.deepseek.com"
LLM_MODEL="deepseek-chat"
```

支持任意兼容 OpenAI 接口的大模型（DeepSeek、通义千问等），修改 `LLM_BASE_URL` 和 `LLM_MODEL` 即可切换。

### 3. 启动后端

```bash
python main.py
```

服务运行在 `http://127.0.0.1:8000`，首次启动会自动创建数据库和 ChromaDB 存储。

### 4. 打开前端

浏览器打开 `static/index.html`。

## 四个核心功能

### 📁 知识库
- 上传教材、笔记、真题（支持 .txt / .md / .pdf / .docx）
- 文件自动解析、切片、向量化入库
- 文档列表查看与删除

### 💬 智能问答
- 严格基于已上传资料回答，不编造外部信息
- 支持考点拆解与关联知识点拓展

### 📝 背诵与测验
- 一键生成背诵提纲
- AI 出题（选择题/简答题），选择题可点击选项交互
- 提交后 AI 批改并给出解析，错题自动入库

### 📊 学习报告
- 知识库文档统计、错题数量与复习进度
- 薄弱点按原因分类展示
- 错题逐条回顾，支持「标记已复习」和「删除」

## 部署

局域网自用：`python main.py` + 浏览器访问即可。

对外部署建议用 Nginx 反向代理 `/api/*` 到 uvicorn，静态文件由 Nginx 直接托管，通过 `systemd` 守护进程。`.env` 和数据库文件不要提交到 Git。
