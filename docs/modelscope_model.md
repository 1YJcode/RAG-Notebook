# BAAI/bge-reranker-v2-m3 重排序模型配置

## 模型介绍

`BAAI/bge-reranker-v2-m3` 是当前项目 `.env` 中配置使用的重排序模型。本地模型目录为：

```text
D:\Program Files\modelscope\models\BAAI--bge-reranker-v2-m3
```

它用于 RAG 检索后的二次排序：向量库先召回候选文档，重排序模型再对「用户问题 + 候选文档」逐对打分，把更相关的文档排到前面。

主要特点：

- **CrossEncoder 重排序**：直接对 query-document 文本对打分，适合精排。
- **多语言能力**：支持中文、英文等多语言检索场景。
- **长上下文**：官方模型支持较长文本；项目默认使用 `max_length=512`，优先保证本地稳定。
- **本地部署**：模型放在 ModelScope 本地缓存目录，服务启动后按需加载。

## 环境变量配置

在 `backend/.env` 中配置：

```env
RERANKER_ENABLED=true
RERANKER_MODEL_NAME=BAAI/bge-reranker-v2-m3
RERANKER_MODEL_PATH=D:\Program Files\modelscope\models\BAAI--bge-reranker-v2-m3
```

说明：

- `RERANKER_ENABLED=true`：启动时检查重排序模型。
- `RERANKER_MODEL_NAME`：ModelScope 官方模型 ID，自动下载时使用。
- `RERANKER_MODEL_PATH`：本地模型目录。你的路径中包含空格，直接写在 `.env` 中即可，不需要加引号。

## 安装依赖

项目依赖已在 `backend/pyproject.toml` 中声明。首次部署时执行：

```bash
cd backend
uv sync
```

如果只补齐重排序依赖：

```bash
cd backend
uv add sentence-transformers transformers torch modelscope
```

## 模型获取方式

### 自动检查和下载

当 `RERANKER_ENABLED=true` 时，FastAPI 启动后会：

1. 检查 `RERANKER_MODEL_PATH` 是否存在。
2. 如果不存在，使用 `modelscope.snapshot_download` 下载 `RERANKER_MODEL_NAME`。
3. 真正执行重排序时再懒加载模型，减少启动等待。

### 手动下载

也可以手动访问 ModelScope 页面下载：

[BAAI/bge-reranker-v2-m3 - ModelScope](https://www.modelscope.cn/models/BAAI/bge-reranker-v2-m3)

下载后确认目录中能找到 `config.json`、模型权重和 tokenizer 文件。项目会递归查找 `config.json`，因此外层多一层缓存目录也能识别。

## 项目加载方式

当前项目在 [backend/app/rag/reorder_service.py](../backend/app/rag/reorder_service.py) 中通过 `sentence_transformers.CrossEncoder` 加载：

```python
CrossEncoder(
    actual_model_path,
    max_length=512,
    device="cuda" 或 "cpu",
    local_files_only=True,
)
```

重排序调用流程：

1. ChromaDB 根据用户问题召回候选文档。
2. `ReorderService.reorder_documents()` 构造 `(query, document)` 文本对。
3. `BAAI/bge-reranker-v2-m3` 对每个文本对打分。
4. 文档按分数降序排序后注入 Agent/RAG 回答。

## 常见问题

### 1. 启动时跳过重排序

检查：

```env
RERANKER_ENABLED=true
```

如果不是 `true`，服务会跳过模型下载检查。

### 2. 找不到模型文件

确认 `RERANKER_MODEL_PATH` 指向的目录存在，并且目录内或子目录内包含 `config.json`。

### 3. 显存不足

可以先使用 CPU，或在 `reorder_service.py` 中把 `max_length=512` 降低到 `256`。

### 4. 本地目录混入其他模型

删除错误目录后重启服务，让 ModelScope 重新下载，或手动把正确模型文件放到：

```text
D:\Program Files\modelscope\models\BAAI--bge-reranker-v2-m3
```

## 版本信息

- 模型：`BAAI/bge-reranker-v2-m3`
- 本地目录：`D:\Program Files\modelscope\models\BAAI--bge-reranker-v2-m3`
- 加载器：`sentence_transformers.CrossEncoder`
- 自动下载：`modelscope.snapshot_download`
- 项目默认最大长度：`max_length=512`

---

[← 返回首页](../README.md)
