import os
import chromadb

# 定义 ChromaDB 本地持久化存储数据目录
CHROMA_DATA_PATH = os.path.join(os.path.dirname(__file__), 'chroma_data')

def get_chroma_client():
    """获取 ChromaDB 持久化客户端连接"""
    client = chromadb.PersistentClient(path=CHROMA_DATA_PATH)
    return client

def get_collection(collection_name="exam_knowledge"):
    """获取或创建一个集合（Collection）用于存储测试资料和相关向量"""
    client = get_chroma_client()
    # 获取集合，若不存在则自动创建
    collection = client.get_or_create_collection(name=collection_name)
    return collection

def init_vector_db():
    """初始化并验证向量数据库"""
    collection = get_collection()
    return collection

if __name__ == '__main__':
    collection = init_vector_db()
    print(f"ChromaDB 初始化成功！集合 '{collection.name}' 已就绪。")
    print(f"数据持久化目录: {CHROMA_DATA_PATH}")
