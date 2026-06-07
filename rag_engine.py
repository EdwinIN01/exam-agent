import os
import time
import chromadb
import uuid
import chromadb.utils.embedding_functions as embedding_functions

import io
import fitz  # PyMuPDF，提取PDF文本
import docx  # python-docx，提取Word文本
from openai import OpenAI
from dotenv import load_dotenv

# 加载 .env 环境变量配置
load_dotenv()

# 设置 HuggingFace 国内加速镜像源，防止下载超时
os.environ["HF_ENDPOINT"] = "https://hf-mirror.com"

# 定义 ChromaDB 本地持久化存储数据目录
CHROMA_DATA_PATH = os.path.join(os.path.dirname(__file__), 'chroma_data')

# 全局缓存：嵌入模型（1.3GB）只加载一次，避免每次查询重新加载（34s）
_client = None
_embedding_fn = None
_collection = None

def get_chroma_client():
    """获取 ChromaDB 持久化客户端连接（单例）"""
    global _client
    if _client is None:
        _client = chromadb.PersistentClient(path=CHROMA_DATA_PATH)
    return _client

def get_embedding_function():
    """获取本地的中文专属 Embedding 模型（单例，只加载一次）"""
    global _embedding_fn
    if _embedding_fn is None:
        print("[初始化] 正在加载嵌入模型 BAAI/bge-base-zh-v1.5（首次启动约需 30s）...")
        _embedding_fn = embedding_functions.SentenceTransformerEmbeddingFunction(model_name="BAAI/bge-base-zh-v1.5")
        print("[初始化] 嵌入模型加载完成")
    return _embedding_fn

def get_collection(collection_name="exam_knowledge_bge"):
    """获取或创建一个集合（单例）"""
    global _collection
    if _collection is None:
        client = get_chroma_client()
        embedding_fn = get_embedding_function()
        _collection = client.get_or_create_collection(
            name=collection_name,
            embedding_function=embedding_fn
        )
    return _collection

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

def query_knowledge_base(question: str, history: list = None) -> dict:
    """
    根据问题在向量维度进行相似度检索，并组合 Prompt 发送给第三方大模型以获取考点拆解与答案。
    支持传入对话历史以实现多轮对话上下文记忆。
    严格执行 PRD 中的"非目标"，禁止信息幻觉。
    """
    t_start = time.time()
    collection = get_collection()

    # 1. 检索最相关的 3 个文档片段作为上下文
    results = collection.query(
        query_texts=[question],
        n_results=3
    )
    t_retrieve = time.time()

    contexts = results.get('documents', [[]])[0]
    sources = results.get('metadatas', [[]])[0]

    if contexts:
        context_text = "\n\n---\n\n".join(contexts)
    else:
        context_text = "（知识库中暂无相关资料）"

    # 2. 构造严格的 RAG Prompt
    prompt = f"""
你是一个严格、专业的考试辅助AI，专门服务于考试备考的。请**仅**基于下面提供的【参考资料】来回答用户的提问。

核心规则：
1. 如果用户问的是"你会什么""你是谁""你能做什么""介绍一下自己"之类的自我介绍问题，请用 2-3 句话简单介绍：你可以基于用户上传的考试资料进行考点拆解、题目解析、模拟出题和错题分析。
2. 对于学习相关的提问，如果【参考资料】中没有包含回答所需的信息，请明确回答："本地资料库中查无该考点或相关内容，为了保证准确性，我拒绝回答"。绝对不要编造或使用你自带的通用知识。
3. 回答格式：
   考点：（一句话概括考察的知识点）
   要点：（用 1. 2. 3. 列出核心内容，每条不超过一行）

【参考资料】开始：
{context_text}
【参考资料】结束。

用户的提问是：{question}
"""

    # 3. 增强生成：通过 OpenAI Python SDK 调用兼容的国产大模型 (例如 DeepSeek)
    api_key = os.getenv("LLM_API_KEY", "sk-your-default-api-key")
    base_url = os.getenv("LLM_BASE_URL", "https://api.deepseek.com")
    model_name = os.getenv("LLM_MODEL", "deepseek-chat")

    try:
        client = OpenAI(api_key=api_key, base_url=base_url)
        messages = [
            {"role": "system", "content": "你是一个专注的应试陪学助教老师，请严格遵循我的指令和限制回答。"},
        ]
        if history:
            for msg in history:
                messages.append({"role": msg.get("role", "user"), "content": msg.get("content", "")})
        messages.append({"role": "user", "content": prompt})
        response = client.chat.completions.create(
            model=model_name,
            messages=messages,
            temperature=0.1,
            max_tokens=400
        )
        answer = response.choices[0].message.content
    except Exception as e:
        answer = f"系统错误：调用大模型推理接口失败。详情: {str(e)}"

    t_total = time.time() - t_start
    t_llm = time.time() - t_retrieve
    print(f"[计时] 向量检索: {t_retrieve - t_start:.1f}s | LLM调用: {t_llm:.1f}s | 合计: {t_total:.1f}s")

    return {
        "answer": answer,
        "sources": sources
    }

def grade_answer(question: str, standard_answer: str, user_answer: str) -> str:
    """
    批改学生作答，直接调用大模型而无需向量检索。
    输入题目、标准答案、学生作答，返回批改结果。
    """
    prompt = f"""你是一位严格的考试批改老师。请批改以下学生的作答。

【题目】
{question}

【标准答案】
{standard_answer}

【学生作答】
{user_answer}

请严格判断对错，并按以下格式回复：
判断：正确 或 错误
正确答案：（给出标准答案）
解析：（简要说明理由，指出学生答案的对错之处）"""

    api_key = os.getenv("LLM_API_KEY", "sk-your-default-api-key")
    base_url = os.getenv("LLM_BASE_URL", "https://api.deepseek.com")
    model_name = os.getenv("LLM_MODEL", "deepseek-chat")

    try:
        client = OpenAI(api_key=api_key, base_url=base_url)
        response = client.chat.completions.create(
            model=model_name,
            messages=[
                {"role": "system", "content": "你是一个专注的应试陪学助教老师，请严格批改学生作答。"},
                {"role": "user", "content": prompt}
            ],
            temperature=0.1
        )
        return response.choices[0].message.content
    except Exception as e:
        return f"批改失败：{str(e)}"

def generate_quiz(question_count=None, question_type="mixed", doc_ids=None) -> dict:
    """
    根据本地知识库生成背诵提纲与模拟测验题目。
    当 question_count 为 None 时：生成提纲+题目（向后兼容提纲模式）
    当 question_count 有值时：仅按参数生成自定义测验（数量/题型/文档范围）
    """
    collection = get_collection()
    is_quiz_only = question_count is not None
    if not is_quiz_only:
        question_count = 3
    # 文档范围过滤：指定 doc_ids 时只从对应文档检索切片
    where_filter = {"doc_id": {"$in": doc_ids}} if doc_ids else None
    limit = max(question_count * 3, 10)  # 根据题目数量动态调整检索切片数
    results = collection.get(limit=limit, where=where_filter) if where_filter else collection.get(limit=limit)
    documents = results.get('documents', [])
    if not documents:
        return {"quiz_content": "本地知识库为空或指定范围内无可检索内容，请先上传并解析考试资料。"}
    context_text = "\n\n---\n\n".join(documents)
    # 根据题型参数构建题型指令
    if question_type == "all_mc":
        type_instruction = f"全部 {question_count} 道题都必须是选择题（每题必须包含 A/B/C/D 四个选项）。"
    elif question_type == "all_open":
        type_instruction = f"全部 {question_count} 道题都必须是简答题（不可出选择题）。"
    else:
        type_instruction = f"共 {question_count} 道题，题型混合（选择题和简答题均可，选择题必须包含 A/B/C/D 四个选项）。"
    if is_quiz_only:
        # 仅测验模式：只生成题目，不生成提纲
        prompt = f"""
你是一个专业的考试辅导专家。请**仅**基于下面提供的【参考资料】为用户生成模拟测验题。
核心规则：
1. 绝对不能使用【参考资料】以外的知识。
2. {type_instruction}
3. 输出格式（仅输出题目和答案，严格按以下格式，不要加任何额外说明）：
【题目1】
题型：选择题 或 简答题
（题目内容。如为选择题必须包含 A/B/C/D 四个选项）
【答案1】
正确答案：（正确选项或答案要点）
解析：（简要解析）
（逐题重复...共 {question_count} 道）
4. 如果参考资料太少不足以出题，请在输出中说明。
【参考资料】开始：
{context_text}
【参考资料】结束。
"""
    else:
        # 提纲模式：生成提纲+题目（向后兼容原有行为）
        prompt = f"""
你是一个专业的考试辅导专家。请**仅**基于下面提供的【参考资料】为用户生成一段背诵提纲和几道模拟测验题。
核心规则：
1. 绝对不能使用【参考资料】以外的知识，避免脱离考生实际使用的教材。
2. 输出格式要求：
   - 【背诵提纲】：提炼出参考资料中的核心知识点。
   - 【模拟测验】：基于提纲知识点出 3 道相关题目（可以是选择题或简答题，并附标准答案和解析）。
3. 如果参考资料太少不足以出题，请在输出中说明。
【参考资料】开始：
{context_text}
【参考资料】结束。
"""

    api_key = os.getenv("LLM_API_KEY", "sk-your-default-api-key")
    base_url = os.getenv("LLM_BASE_URL", "https://api.deepseek.com")
    model_name = os.getenv("LLM_MODEL", "deepseek-chat")

    try:
        client = OpenAI(api_key=api_key, base_url=base_url)
        response = client.chat.completions.create(
            model=model_name,
            messages=[
                {"role": "system", "content": "你是一个专注的应试陪学助教老师，专注生成背诵提纲与测验题。"},
                {"role": "user", "content": prompt}
            ],
            temperature=0.3  # 生成题纲与题目，可以适当给一点温度增加多样性，但总体保持较低
        )
        quiz_content = response.choices[0].message.content
    except Exception as e:
        quiz_content = f"系统错误：调用大模型生成提纲失败。详情: {str(e)}"

    return {
        "quiz_content": quiz_content
    }

def delete_document_chunks(doc_id: int) -> int:
    """
    从 ChromaDB 向量数据库中删除指定文档的所有切片
    :param doc_id: SQLite 文档 ID
    :return: 删除的切片数量（估算）
    """
    collection = get_collection()
    try:
        before_count = collection.count()
        collection.delete(where={"doc_id": doc_id})
        after_count = collection.count()
        return before_count - after_count
    except Exception as e:
        print(f"ChromaDB 删除文档 {doc_id} 时出错：{str(e)}")
        return 0


if __name__ == '__main__':
    collection = init_vector_db()
    print(f"ChromaDB 初始化成功！集合 '{collection.name}' 已就绪。")
    print(f"数据持久化目录: {CHROMA_DATA_PATH}")
