# 项目架构与文件说明

- `main.py`：项目的主入口文件，提供 FastAPI 核心服务，负责路由调度
- `rag_engine.py`：检索增强生成（RAG）核心逻辑封装，负责与大模型和向量数据库通信
- `database.py`：关系型数据库连接与业务存储交互管理
- `static/index.html`：前端单页面应用的 HTML 基础布局骨架
- `static/style.css`：前端页面的全局与组件样式
- `static/app.js`：前端应用核心交互逻辑、UI响应与后端API请求处理
- `.env`：本地环境变量及敏感配置（大模型API Key等）
- `.gitignore`：Git 忽略规则，排除密钥、本地数据库、缓存等敏感文件
- `memory-bank/product-requirements-document.md`：产品需求文档（PRD）
- `memory-bank/tech-stack.md`：技术栈选型与规范约定
- `memory-bank/implementation-plan.md`：分步开发的任务列表与验证标准
- `memory-bank/CLAUDE.md`：开发全过程需要绝对遵守的红线规则
- `memory-bank/progress.md`：记录开发步骤推进的里程碑
- `memory-bank/architecture.md`：项目内的代码和架构文件作用清单
- `README.md`：项目说明文档，包含技术栈、目录结构、快速开始和功能简介