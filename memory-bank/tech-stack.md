# 技术栈选型
## 1. 核心技术栈
- 开发语言：Python 3.10+ (后端) / HTML + CSS + 原生JavaScript (前端)
- 核心框架/库：FastAPI (后端) / OpenAI Python SDK (大模型API接入) / ChromaDB (本地向量库)
- 构建工具：无，纯文本源码直接运行
- 数据存储：SQLite (关系型业务数据与进度) / ChromaDB (向量化知识库) / 本地文件系统 (多模态原始文件)

## 2. 选型理由
- Python与原生JS结合：零前端构建配置，所见即所得，适合单体极简部署和快速MVP落地。
- FastAPI：无冗长样板代码，自带接口文档，适合异步AI响应处理。
- OpenAI Python SDK：通过兼容接口无缝对接国产大模型（DeepSeek/通义千问），无多余依赖。
- SQLite与ChromaDB：纯本地数据库，即插即用，无需配置独立服务器环境。

## 3. 项目初始化命令与目录结构
### 初始化命令
pip install fastapi uvicorn python-multipart openai chromadb

### 最终目录结构
```text
project-root/
├── main.py
├── rag_engine.py
├── database.py
├── static/
│   ├── index.html
│   ├── style.css
│   └── app.js
└── memory-bank/
    ├── product-requirements-document.md
    ├── tech-stack.md
    ├── implementation-plan.md
    ├── progress.md
    ├── architecture.md
    └── CLAUDE.md
```

## 4. 绝对禁止使用的技术
- ❌ 禁止使用任何需要复杂配置的构建工具（Webpack、Vite等，除非是项目必需）
- ❌ 禁止使用任何你不熟悉的新技术
- ❌ 禁止引入不必要的第三方依赖（如重量级的Langchain/LlamaIndex，优先手写核心RAG调度）
- ❌ 禁止使用微服务架构，单体应用即可
- ❌ 禁止使用需独立部署的数据库服务（如MySQL、Redis），坚守本地化原则