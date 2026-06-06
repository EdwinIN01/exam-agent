import os
import chromadb
import uuid
import chromadb.utils.embedding_functions as embedding_functions

import io
import fitz  # PyMuPDF，提取PDF文本
import docx  # python-docx，提取Word文本

# 设置 HuggingFace 国内加速镜像源，防止下载超时
os.environ["HF_ENDPOINT"] = "https://hf-mirror.com"

# 定义 ChromaDB 本地持久化存储数据目录
CHROMA_DATA_PATH = os.path.join(os.path.dirname(__file__), 'chroma_data')

def get_chroma_client():
    """获取 ChromaDB 持久化客户端连接"""
    client = chromadb.PersistentClient(path=CHROMA_DATA_PATH)
    return client

def get_embedding_function():
    """获取本地的中文专属 Embedding 模型"""
    # 采用 BAAI/bge-base-zh-v1.5 提取中文效果更好，如果本已有缓存会自动加载
    return embedding_functions.SentenceTransformerEmbeddingFunction(model_name="BAAI/bge-base-zh-v1.5")

def get_collection(collection_name="exam_knowledge_bge"):
    """获取或创建一个集合（Collection）用于存储测试资料和相关向量"""
    client = get_chroma_client()
    embedding_fn = get_embedding_function()
    
    # 获取集合，若不存在则自动创建，并指定自定义的 embedding 函数
    collection = client.get_or_create_collection(
        name=collection_name, 
        embedding_function=embedding_fn
    )
    return collection

def init_vector_db():
    """初始化并验证向量数据库"""
    collection = get_collection()
    return collection

def extract_text_from_bytes(filename: str, file_bytes: bytes) -> str:
    """根据文件类型，从字节流中解析纯文本"""
    ext = filename.lower().split('.')[-1]
    
    if ext in ['txt', 'md']:
        return file_bytes.decode('utf-8', errors='ignore')
    
    elif ext == 'pdf':
        # 使用 PyMuPDF 解析 PDF
        doc = fitz.open(stream=file_bytes, filetype="pdf")
        text = ""
        for page in doc:
            text += page.get_text() + "\n"
        return text
        
    elif ext in ['doc', 'docx']:
        # 使用 python-docx 解析 Word
        doc = docx.Document(io.BytesIO(file_bytes))
        paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
        return "\n\n".join(paragraphs)
        
    else:
        raise ValueError(f"不支持的文件扩展名: {ext}")

def process_and_store_document(doc_id: int, filename: str, file_bytes: bytes) -> int:
    """
    处理文档，将其解析、进行切片并存入 ChromaDB 向量数据库
    :param doc_id: SQLite 中生成的文档ID
    :param filename: 文件名
    :param file_bytes: 文件的原始字节流
    :return: 插入的切片数量
    """
    # 1. 提取全部文本
    content = extract_text_from_bytes(filename, file_bytes)
    
    collection = get_collection()
    
    # 基础分块策略：按双换行切分（段落），之后过滤掉空字符串
    raw_chunks = [c.strip() for c in content.split('\n\n') if c.strip()]
    
    # 如果文本没有双换行结构，按固定长度强行切分（例如每 500 字符切分一次）
    if not raw_chunks:
        chunk_size = 500
        raw_chunks = [content[i:i+chunk_size] for i in range(0, len(content), chunk_size)]
        
    documents = []
    metadatas = []
    ids = []
    
    # 包装符合 ChromaDB 格式的数据
    for i, chunk in enumerate(raw_chunks):
        documents.append(chunk)
        # 将结构化元数据附加到向量片段中，便于以后的定点检索
        metadatas.append({"doc_id": doc_id, "filename": filename, "chunk_index": i})
        ids.append(str(uuid.uuid4()))
        
    if documents:
        # 添加数据到向量库
        # 注: 当前默认使用 Chroma 内部自带的嵌入模型 (all-MiniLM-L6-v2) 
        collection.add(
            documents=documents,
            metadatas=metadatas,
            ids=ids
        )
        
    return len(documents)

if __name__ == '__main__':
    collection = init_vector_db()
    print(f"ChromaDB 初始化成功！集合 '{collection.name}' 已就绪。")
    print(f"数据持久化目录: {CHROMA_DATA_PATH}")
