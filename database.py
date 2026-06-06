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

    conn.commit()
    conn.close()

if __name__ == '__main__':
    init_db()
    print("数据库初始化成功，所有基础表已创建！")
