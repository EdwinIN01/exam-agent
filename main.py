from fastapi import FastAPI, UploadFile, File, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
import uvicorn
from database import get_connection, get_documents, get_wrong_questions, get_knowledge_base_stats, save_wrong_question, mark_wrong_question_reviewed, delete_wrong_question, delete_document
from rag_engine import process_and_store_document, query_knowledge_base, generate_quiz, delete_document_chunks

app = FastAPI(title="Exam Agent API", description="AI 考试陪学系统后端接口")

# 配置 CORS，允许前端跨域调用
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _process_document_task(doc_id: int, filename: str, content_bytes: bytes):
    """后台任务：解析文档、生成嵌入并更新状态"""
    conn = get_connection()
    cursor = conn.cursor()
    try:
        chunk_count = process_and_store_document(doc_id, filename, content_bytes)
        cursor.execute("UPDATE documents SET status = ? WHERE id = ?", ("completed", doc_id))
        conn.commit()
    except Exception as e:
        cursor.execute("UPDATE documents SET status = ? WHERE id = ?", ("failed", doc_id))
        conn.commit()
        print(f"后台处理文档 {doc_id} 失败: {str(e)}")
    finally:
        conn.close()


@app.post("/api/upload")
async def upload_document(file: UploadFile = File(...), background_tasks: BackgroundTasks = None):
    """
    文档上传与解析入库 API
    支持 .txt, .md, .pdf, .docx
    文件立即返回，解析与嵌入在后台执行
    """
    # 1. 基础校验
    allowed_extensions = ('.txt', '.md', '.pdf', '.doc', '.docx')
    if not file.filename.lower().endswith(allowed_extensions):
        raise HTTPException(status_code=400, detail="目前仅支持 .txt, .md, .pdf, .docx 格式文件")

    try:
        content_bytes = await file.read()
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"文件读取失败: {str(e)}")

    # 2. 先将元数据存入 SQLite
    conn = get_connection()
    cursor = conn.cursor()
    try:
        file_type = file.filename.split('.')[-1].lower()
        cursor.execute(
            "INSERT INTO documents (filename, file_type, status) VALUES (?, ?, ?)",
            (file.filename, file_type, "processing")
        )
        doc_id = cursor.lastrowid
        conn.commit()

        # 3. 后台执行文本解析和向量嵌入
        background_tasks.add_task(_process_document_task, doc_id, file.filename, content_bytes)

        return {
            "message": "文件已接收，正在后台处理",
            "doc_id": doc_id,
            "filename": file.filename,
            "status": "processing"
        }
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"保存文档失败: {str(e)}")
    finally:
        conn.close()

@app.get("/api/documents")
async def list_documents():
    """
    文档列表查询 API
    返回所有已上传文档的元数据
    """
    try:
        documents = get_documents()
        return {"documents": documents}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取文档列表失败：{str(e)}")


@app.delete("/api/document/{doc_id}")
async def remove_document(doc_id: int):
    """
    删除文档 API
    同时删除 SQLite 记录和 ChromaDB 向量数据
    """
    try:
        if not delete_document(doc_id):
            raise HTTPException(status_code=404, detail="文档不存在")
        chunk_count = delete_document_chunks(doc_id)
        return {"message": "文档已删除", "doc_id": doc_id, "chunks_removed": chunk_count}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"删除文档失败：{str(e)}")


class ChatRequest(BaseModel):
    question: str

@app.post("/api/chat")
async def chat_with_docs(request: ChatRequest):
    """
    大模型智能问答与考点拆解 API（RAG检索）
    接收用户提问，关联知识库回答
    """
    if not request.question or not request.question.strip():
        raise HTTPException(status_code=400, detail="提问不能为空")
        
    try:
        # 核心：交由 rag_engine 检索本地资料并请求大模型
        result = query_knowledge_base(request.question)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"问答服务出错：{str(e)}")

@app.post("/api/quiz")
async def generate_outline_and_quiz():
    """
    背诵提纲与模拟测验生成 API
    根据知识库已有内容生成提纲和对应题目
    """
    try:
        result = generate_quiz()
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"测验生成服务出错：{str(e)}")

@app.get("/api/report")
async def get_report():
    """
    学习复盘报告 API
    返回错题记录、薄弱点数据分析与知识库概况
    """
    try:
        wrong_questions = get_wrong_questions()
        stats = get_knowledge_base_stats()

        # 薄弱点分析：按错误原因分组计数
        weak_areas = {}
        for wq in wrong_questions:
            reason = wq.get("mistake_reason") or "未分类"
            weak_areas[reason] = weak_areas.get(reason, 0) + 1

        reviewed_count = sum(1 for wq in wrong_questions if wq.get("review_count", 0) > 0)

        return {
            "wrong_questions": wrong_questions,
            "total_wrong": len(wrong_questions),
            "reviewed_count": reviewed_count,
            "unreviewed_count": len(wrong_questions) - reviewed_count,
            "weak_areas": weak_areas,
            "knowledge_base_stats": stats
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取报告失败：{str(e)}")


class WrongAnswerRequest(BaseModel):
    question: str
    standard_answer: str
    user_answer: str
    mistake_reason: str = ''


@app.post("/api/wrong_answer")
async def record_wrong_answer(request: WrongAnswerRequest):
    """
    错题记录入库 API
    接收错题信息并存入 SQLite
    """
    if not request.question.strip() or not request.standard_answer.strip():
        raise HTTPException(status_code=400, detail="题目和标准答案不能为空")
    try:
        wrong_id = save_wrong_question(
            request.question.strip(),
            request.standard_answer.strip(),
            request.user_answer.strip(),
            request.mistake_reason.strip()
        )
        return {"message": "错题已记录", "wrong_id": wrong_id}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"保存错题失败：{str(e)}")


@app.post("/api/review/{wrong_id}")
async def mark_reviewed(wrong_id: int):
    """
    标记错题已复习 API
    将指定错题的 review_count 递增 1
    """
    try:
        if not mark_wrong_question_reviewed(wrong_id):
            raise HTTPException(status_code=404, detail="错题记录不存在")
        return {"message": "已标记为已复习", "wrong_id": wrong_id}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"标记复习失败：{str(e)}")


@app.delete("/api/wrong_answer/{wrong_id}")
async def remove_wrong_answer(wrong_id: int):
    """
    删除错题记录 API
    从 SQLite 中删除指定错题
    """
    try:
        if not delete_wrong_question(wrong_id):
            raise HTTPException(status_code=404, detail="错题记录不存在")
        return {"message": "错题记录已删除", "wrong_id": wrong_id}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"删除错题失败：{str(e)}")


@app.get("/")
async def serve_index():
    """根路径直接返回前端页面"""
    return FileResponse("static/index.html")


# 挂载静态文件目录（必须放在所有 API 路由之后）
app.mount("/static", StaticFiles(directory="static"), name="static")

if __name__ == "__main__":
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)