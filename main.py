from fastapi import FastAPI, UploadFile, File, HTTPException, BackgroundTasks, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from typing import Optional
from pydantic import BaseModel
import uvicorn
import os
from database import get_connection, get_documents, get_wrong_questions, get_knowledge_base_stats, save_wrong_question, mark_wrong_question_reviewed, delete_wrong_question, delete_document, save_quiz_session, get_quiz_sessions, get_due_review_questions
from rag_engine import process_and_store_document, query_knowledge_base, generate_quiz, delete_document_chunks, grade_answer

STATIC_DIR = os.path.join(os.path.dirname(__file__), "static")

app = FastAPI(title="Exam Agent API", description="AI 考试陪学系统后端接口")

@app.get("/")
async def serve_index():
    """根路径直接返回前端页面"""
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))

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
    allowed_extensions = ('.txt', '.md', '.pdf', '.doc', '.docx')
    if not file.filename.lower().endswith(allowed_extensions):
        raise HTTPException(status_code=400, detail="目前仅支持 .txt, .md, .pdf, .docx 格式文件")

    try:
        content_bytes = await file.read()
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"文件读取失败: {str(e)}")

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
    """文档列表查询 API"""
    try:
        documents = get_documents()
        return {"documents": documents}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取文档列表失败：{str(e)}")


@app.delete("/api/document/{doc_id}")
async def remove_document(doc_id: int):
    """删除文档 API"""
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
    history: Optional[list] = None

class QuizRequest(BaseModel):
    question_count: int = 3
    question_type: str = "mixed"
    doc_ids: Optional[list[int]] = None

class QuizSessionRequest(BaseModel):
    total_questions: int
    correct_count: int
    quiz_type: str = 'mixed'

@app.post("/api/chat")
async def chat_with_docs(request: ChatRequest):
    """大模型智能问答与考点拆解 API（RAG检索）"""
    if not request.question or not request.question.strip():
        raise HTTPException(status_code=400, detail="提问不能为空")

    try:
        result = query_knowledge_base(request.question, request.history)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"问答服务出错：{str(e)}")

@app.post("/api/quiz")
async def generate_outline_and_quiz(payload: Optional[QuizRequest] = Body(None)):
    """
    背诵提纲与模拟测验生成 API
    无请求体：生成背诵提纲（向后兼容）
    带请求体：按参数生成自定义测验（数量、题型、文档范围）
    """
    try:
        if payload is None:
            result = generate_quiz()
        else:
            result = generate_quiz(
                question_count=payload.question_count,
                question_type=payload.question_type,
                doc_ids=payload.doc_ids
            )
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"测验生成服务出错：{str(e)}")

@app.get("/api/redo_quiz")
async def get_redo_quiz():
    """错题重做 API：从错题库获取所有错题，直接拼装为测验数据"""
    try:
        wrong_questions = get_wrong_questions()
        return {"questions": wrong_questions, "total": len(wrong_questions)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取错题失败：{str(e)}")


@app.post("/api/quiz_session")
async def save_quiz_session_result(request: QuizSessionRequest):
    """保存测验记录 API"""
    try:
        sid = save_quiz_session(request.total_questions, request.correct_count, request.quiz_type)
        return {"message": "已保存", "session_id": sid}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"保存测验记录失败：{str(e)}")


@app.get("/api/report")
async def get_report():
    """学习复盘报告 API"""
    try:
        wrong_questions = get_wrong_questions()
        stats = get_knowledge_base_stats()
        sessions = get_quiz_sessions()
        due = get_due_review_questions()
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
            "knowledge_base_stats": stats,
            "quiz_sessions": sessions,
            "due_count": len(due),
            "due_questions": due
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取报告失败：{str(e)}")


@app.get("/api/export/wrong_questions")
async def export_wrong_questions():
    """导出错题本为 Markdown 文件下载"""
    try:
        questions = get_wrong_questions()
        md = "# 📝 错题本\n\n"
        for i, q in enumerate(questions, 1):
            md += f"## {i}. {q['question']}\n\n"
            md += f"- **你的作答**：{q['user_answer'] or '（未作答）'}\n"
            md += f"- **标准答案**：{q['standard_answer']}\n"
            md += f"- **错误原因**：{q['mistake_reason'] or '未分类'}\n"
            md += f"- **复习次数**：{q['review_count']}  |  记录时间：{q['created_at']}\n\n---\n\n"
        if not questions:
            md += "暂无错题记录，继续加油！\n"
        return Response(content=md, media_type="text/markdown; charset=utf-8",
                        headers={"Content-Disposition": "attachment; filename=wrong_questions.md"})
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"导出失败：{str(e)}")


class WrongAnswerRequest(BaseModel):
    question: str
    standard_answer: str
    user_answer: str
    mistake_reason: str = ''


@app.post("/api/grade")
async def grade_student_answer(request: WrongAnswerRequest):
    """批改 API：直接调大模型批改，跳过向量检索"""
    if not request.question.strip() or not request.standard_answer.strip():
        raise HTTPException(status_code=400, detail="题目和标准答案不能为空")
    if not request.user_answer.strip():
        raise HTTPException(status_code=400, detail="学生作答不能为空")
    try:
        result = grade_answer(
            request.question.strip(),
            request.standard_answer.strip(),
            request.user_answer.strip()
        )
        return {"result": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"批改服务出错：{str(e)}")


@app.post("/api/wrong_answer")
async def record_wrong_answer(request: WrongAnswerRequest):
    """错题记录入库 API"""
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
    """标记错题已复习 API"""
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
    """删除错题记录 API"""
    try:
        if not delete_wrong_question(wrong_id):
            raise HTTPException(status_code=404, detail="错题记录不存在")
        return {"message": "错题记录已删除", "wrong_id": wrong_id}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"删除错题失败：{str(e)}")


@app.get("/static/{file_path:path}")
async def serve_static(file_path: str):
    """托管静态文件（CSS、JS 等）"""
    return FileResponse(os.path.join(STATIC_DIR, file_path))


if __name__ == "__main__":
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
