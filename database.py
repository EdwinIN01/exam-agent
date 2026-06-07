import sqlite3
import os

DB_PATH = os.path.join(os.path.dirname(__file__), 'exam_agent.db')

def get_connection():
    """获取 SQLite 数据库连接"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    """初始化数据库基础表结构"""
    conn = get_connection()
    cursor = conn.cursor()

    # 创建文档元数据表 (用于记录上传的资料)
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS documents (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            filename TEXT NOT NULL,
            file_type TEXT NOT NULL,
            upload_time DATETIME DEFAULT CURRENT_TIMESTAMP,
            status TEXT NOT NULL
        )
    ''')

    # 创建学习进度表 (用于背诵与整体进度)
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS study_progress (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            topic TEXT NOT NULL,
            mastery_level INTEGER DEFAULT 0,
            last_reviewed DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ''')

    # 创建错题记录表 (用于模拟测验统计)
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS wrong_questions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            question TEXT NOT NULL,
            standard_answer TEXT NOT NULL,
            user_answer TEXT,
            mistake_reason TEXT,
            review_count INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ''')

    # 创建测验记录表 (用于正确率趋势分析)
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS quiz_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            total_questions INTEGER NOT NULL,
            correct_count INTEGER NOT NULL,
            quiz_type TEXT NOT NULL DEFAULT 'mixed',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ''')

    # 迁移：为旧版错题表补充 last_reviewed_at 字段
    try:
        cursor.execute("ALTER TABLE wrong_questions ADD COLUMN last_reviewed_at DATETIME")
    except sqlite3.OperationalError:
        pass

    conn.commit()
    conn.close()

def get_documents():
    """获取所有已上传的文档记录，按上传时间倒序"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT id, filename, file_type, upload_time, status "
        "FROM documents ORDER BY upload_time DESC"
    )
    rows = cursor.fetchall()
    conn.close()
    return [dict(row) for row in rows]


def get_wrong_questions():
    """获取所有错题记录，按创建时间倒序排列"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT id, question, standard_answer, user_answer, mistake_reason, review_count, created_at "
        "FROM wrong_questions ORDER BY created_at DESC"
    )
    rows = cursor.fetchall()
    conn.close()
    return [dict(row) for row in rows]


def get_knowledge_base_stats():
    """获取知识库统计数据：已成功处理的文档数量"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) as doc_count FROM documents WHERE status = 'completed'")
    row = cursor.fetchone()
    conn.close()
    return {"total_documents": row["doc_count"]}


def save_quiz_session(total_questions, correct_count, quiz_type='mixed'):
    """保存一次测验记录"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO quiz_sessions (total_questions, correct_count, quiz_type) VALUES (?, ?, ?)",
        (total_questions, correct_count, quiz_type)
    )
    conn.commit()
    session_id = cursor.lastrowid
    conn.close()
    return session_id


def get_quiz_sessions(limit=20):
    """获取最近的测验记录，按时间倒序"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT id, total_questions, correct_count, quiz_type, created_at "
        "FROM quiz_sessions ORDER BY created_at DESC LIMIT ?",
        (limit,)
    )
    rows = cursor.fetchall()
    conn.close()
    return [dict(row) for row in rows]


def get_due_review_questions():
    """获取今日到期待复习的错题（基于艾宾浩斯遗忘曲线间隔）
    间隔规则：0次→1天  1次→3天  2次→7天  3次→30天  ≥4次→60天
    """
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT id, question, standard_answer, user_answer, mistake_reason, review_count, created_at, last_reviewed_at "
        "FROM wrong_questions WHERE "
        "(review_count = 0) OR "
        "(review_count = 1 AND julianday('now') - julianday(COALESCE(last_reviewed_at, created_at)) >= 3) OR "
        "(review_count = 2 AND julianday('now') - julianday(COALESCE(last_reviewed_at, created_at)) >= 7) OR "
        "(review_count = 3 AND julianday('now') - julianday(COALESCE(last_reviewed_at, created_at)) >= 30) OR "
        "(review_count >= 4 AND julianday('now') - julianday(COALESCE(last_reviewed_at, created_at)) >= 60) "
        "ORDER BY created_at DESC"
    )
    rows = cursor.fetchall()
    conn.close()
    return [dict(row) for row in rows]


def save_wrong_question(question, standard_answer, user_answer, mistake_reason=''):
    """保存一条错题记录"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO wrong_questions (question, standard_answer, user_answer, mistake_reason) "
        "VALUES (?, ?, ?, ?)",
        (question, standard_answer, user_answer, mistake_reason)
    )
    conn.commit()
    wrong_id = cursor.lastrowid
    conn.close()
    return wrong_id


def mark_wrong_question_reviewed(wrong_id):
    """将指定错题的复习次数加 1，同步更新最近复习时间，返回是否更新成功"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        "UPDATE wrong_questions SET review_count = review_count + 1, last_reviewed_at = CURRENT_TIMESTAMP WHERE id = ?",
        (wrong_id,)
    )
    conn.commit()
    updated = cursor.rowcount > 0
    conn.close()
    return updated


def delete_wrong_question(wrong_id):
    """删除指定错题记录，返回是否删除成功"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM wrong_questions WHERE id = ?", (wrong_id,))
    conn.commit()
    deleted = cursor.rowcount > 0
    conn.close()
    return deleted


def delete_document(doc_id):
    """根据文档 ID 删除 SQLite 中的文档记录"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
    conn.commit()
    deleted = cursor.rowcount > 0
    conn.close()
    return deleted


if __name__ == '__main__':
    init_db()
    print("数据库初始化成功，所有基础表已创建！")
