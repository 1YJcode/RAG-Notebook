# 后端代码详细讲解

本文档只讲解 `backend` 目录中的后端代码，不包含 `front` 前端代码。讲解粒度以“文件、变量、类、函数、主要逻辑块”为单位，目标是让你能够对照源码理解每个模块在系统中的作用。

> 注意：当前仓库中不少中文注释出现了乱码，像 `鍔犺浇鐜...` 这类文本大概率是 UTF-8 内容被错误编码方式显示造成的。本文按代码真实行为重新解释，不依赖这些乱码注释。

## 1. 后端整体架构

后端是一个基于 FastAPI 的智能笔记与 RAG 知识库服务，核心能力包括：

- 用户注册、登录、JWT 鉴权、个人资料与头像上传。
- 对话 Agent，支持流式响应、会话历史保存。
- 知识库上传、文档切片、向量化、ChromaDB 检索、MD5 去重。
- 笔记 CRUD、笔记向量化、语义搜索、相关资料推荐。
- 复习系统，按间隔重复算法生成每日复习任务。
- RAG 管线，结合知识库、笔记库、HyDE、混合检索和重排。
- Redis 缓存、限流、统一成功/失败响应、后台初始化。

主要依赖：

- `FastAPI` / `Starlette`：HTTP API 与中间件。
- `SQLAlchemy async` + `aiomysql`：MySQL 异步数据库访问。
- `Redis`：缓存、token 黑名单、限流计数。
- `LangChain`：模型、Prompt、工具、Document、检索链。
- `ChromaDB`：向量数据库。
- `DashScope` / `Ollama`：聊天模型、Embedding、视觉模型。
- `PyMuPDF`、`python-docx`、`pptx` 等：文档解析。

## 2. 启动入口

### `backend/main.py`

这是 FastAPI 应用入口。

#### 导入区

导入内容分成几类：

- 标准库：`os`、`time`。
- FastAPI/Starlette：`FastAPI`、`Request`、`CORSMiddleware`、`StaticFiles`。
- 项目模块：
  - `init_manager`：后台初始化模型、重排器、笔记服务。
  - `register_exception_handlers`：注册统一异常处理。
  - `init_db`、`seed_test_user`：初始化数据库和测试用户。
  - 各个 router：聊天、知识库、健康检查、用户、笔记、模板、复习。
  - `init_database_session_manager`：初始化数据库版会话管理器。

#### `load_dotenv(override=True)`

加载 `backend/.env` 中的环境变量，并允许覆盖已有变量。后端大多数模型、数据库、Redis 配置都依赖这里。

#### `app = FastAPI()`

创建 FastAPI 应用对象，后续中间件、路由、事件都挂载到这个对象上。

#### `add_process_time_header`

HTTP 中间件：

1. 请求进入时记录开始时间。
2. 调用下一个处理器。
3. 计算耗时。
4. 在响应头写入 `X-Process-Time`。

这个代码块用于调试接口性能。

#### `app.include_router(...)`

注册所有后端 API：

- `/chat/*`：聊天与 RAG。
- `/knowledge/*`：知识库。
- `/health/*`：健康检查。
- `/user/*`：用户认证与资料。
- `/file/*`：文件上传，主要是头像。
- `/note/*`：笔记。
- `/note-template/*`：笔记模板。
- `/review/*`：复习。

#### `CORSMiddleware`

允许跨域请求。当前 `allow_origins=["*"]`，开发环境方便，但生产环境建议改成指定前端域名。

#### `/media` 静态文件挂载

创建并挂载 `backend/media`，用于访问头像等静态资源。

#### `register_exception_handlers(app)`

把自定义异常、HTTP 异常、参数校验异常、数据库异常等统一注册成 JSON 响应。

#### `/` 与 `/hello/{name}`

简单测试接口，用于确认应用可访问。

#### `startup_event`

应用启动时执行：

1. `init_db()`：创建或迁移 MySQL 表。
2. `seed_test_user()`：确保测试用户 `admin/admin1234` 存在。
3. `init_database_session_manager()`：准备会话管理器。
4. `connect_redis()`：建立 Redis 连接池。
5. `init_manager.start()`：后台初始化模型、Chroma、笔记服务、重排模型。

这是整个后端最重要的初始化流程。

#### `shutdown_event`

应用关闭时：

1. 关闭 Redis 连接。
2. 释放 SQLAlchemy 异步引擎连接池。

## 3. 配置与项目路径

### `backend/app/utils/config_handler.py`

#### `load_config(path)`

读取 YAML 配置文件并返回 Python 字典。项目里的 `chroma.yaml`、`prompt.yaml` 都通过它加载。

### `backend/app/utils/config.py`

#### `chroma_config`

加载 `app/config/chroma.yaml`，包含向量库集合名、持久化目录、切片参数、允许上传的知识库文件类型等。

#### `prompt_config`

加载 `app/config/prompt.yaml`，记录不同 prompt 类型对应的文件路径。

#### `agent_config`

目前同样加载 `prompt.yaml`，主要供 Agent 相关逻辑使用。

### `backend/app/utils/path_tool.py`

#### `get_project_root()`

返回后端项目根目录。

#### `get_abstract_path(path)`

把相对路径转换成以后端根目录为基准的绝对路径。

#### `get_data_path()`

返回 `backend/data` 的绝对路径。ChromaDB、MD5 记录、PDF 提取图片都依赖这个目录。

#### `get_config_path()`

返回 `backend/app/config` 的绝对路径。

### `backend/app/utils/prompt_loader.py`

#### `load_prompt(prompt_type)`

根据 `prompt.yaml` 找到 prompt 文件路径并读取文本。RAG 总结、自动标签、复习问题、写作辅助等都使用这个函数。

## 4. 数据库与 Redis

### `backend/app/db/db_config.py`

#### `ASYNC_DATABSE_URL`

根据环境变量拼出 MySQL 异步连接字符串：

- `MYSQL_USER`
- `MYSQL_PASSWORD`
- `MYSQL_HOST`
- `MYSQL_PORT`
- `MYSQL_DATABASE`

默认数据库名是 `chat_history`。

#### `async_engine`

SQLAlchemy 异步引擎，使用 `mysql+aiomysql`，配置了连接池大小和溢出连接数。

#### `AsyncSessionLocal`

异步 session 工厂。后端所有数据库操作都通过它创建 `AsyncSession`。

#### `_MYSQL_TYPE_MAP`

把 SQLAlchemy 字段类型映射成 MySQL DDL 字符串，用于自动补字段。

#### `_get_mysql_type_ddl(col)`

根据字段类型返回对应的 MySQL 类型。

#### `_migrate_columns(conn)`

自动迁移逻辑：

1. 读取当前数据库已有表。
2. 遍历 SQLAlchemy metadata 中定义的表。
3. 如果表存在但缺少某个字段，就执行 `ALTER TABLE ADD COLUMN`。

它只会补列，不会删除列，也不会处理复杂迁移。

#### `init_db()`

导入所有模型，使它们注册到 `Base.metadata`；然后：

1. `create_all` 创建缺失表。
2. `_migrate_columns` 补缺失字段。

#### `get_db()`

FastAPI 依赖函数：

1. 创建数据库 session。
2. yield 给路由使用。
3. 正常结束 commit。
4. 异常 rollback。
5. 最后 close。

#### `seed_test_user()`

确保测试用户 `admin` 存在。不存在就创建，密码为 `admin1234`。

#### `check_mysql_connection()`

执行 `SELECT 1` 测试 MySQL 是否可用。

### `backend/app/db/redis_config.py`

#### Redis 配置变量

从环境变量读取：

- `REDIS_HOST`
- `REDIS_PORT`
- `REDIS_DB`

#### `_pool` / `_pool_loop_id`

保存 Redis 连接池及其所属事件循环 ID。这样可以避免异步环境下跨事件循环复用连接池导致错误。

#### `_get_pool()`

懒加载 Redis 连接池。如果当前事件循环变化，会重建连接池。

#### `connect_redis()`

返回 Redis 客户端对象。

#### `close_redis()`

关闭 Redis 连接池。

#### `check_redis_connection()`

执行 `PING` 检查 Redis 是否正常。

#### `get_redis_cache_str(key)`

读取字符串缓存。

#### `get_redis_cache_json(key)`

读取 JSON 缓存并反序列化。

#### `set_redis_cache(key, value, expire)`

写入 Redis 缓存。如果 value 不是字符串，会转成 JSON。

## 5. 数据模型

所有模型共用 `app.models.chat_history.Base` 作为 declarative base。

### `backend/app/models/user_model.py`

#### `generate_uuid()`

生成 24 位十六进制字符串作为用户 UUID。

#### `UserStatusChoice`

用户状态常量：

- `LOCKED = 2`
- `ACTIVE = 1`
- `DISABLED = 0`

#### `User`

对应 `user_service` 表。

主要字段：

- `uuid`：主键，用户唯一 ID。
- `username`：用户名。
- `email`：邮箱，唯一。
- `telephone`：手机号，唯一，可为空。
- `password`：哈希密码。
- `is_active`、`status`：账号状态。
- `gender`、`bio`、`avatar`：资料字段。
- `date_joined`、`last_login`：时间字段。

### `backend/app/models/chat_history.py`

#### `Base`

SQLAlchemy declarative base，其他模型复用它。

#### `ChatSession`

对应 `chat_sessions` 表。

字段：

- `id`：会话 ID。
- `user_id`：所属用户 UUID。
- `title`：会话标题。
- `metadata_`：JSON 元数据，数据库列名为 `metadata`。
- `created_at` / `updated_at`：创建和更新时间。

关系：

- `messages`：一对多关联 `ChatMessage`，级联删除。

#### `ChatMessage`

对应 `chat_messages` 表。

字段：

- `id`：自增主键。
- `session_id`：所属会话。
- `role`：`user` 或 `assistant`。
- `content`：消息正文。
- `metadata_`：JSON 元数据。
- `created_at`：创建时间。

关系：

- `session`：反向关联 `ChatSession`。

### `backend/app/models/note.py`

#### `Note`

笔记表。

主要字段：

- `id`：笔记 UUID。
- `user_id`：所属用户。
- `title`：标题。
- `content`：正文。
- `tags`：JSON 标签列表。
- `category`：分类。
- `is_pinned`：是否置顶。
- `created_at` / `updated_at`：时间字段。

### `backend/app/models/note_template.py`

#### `NoteTemplate`

笔记模板表。

字段通常包括：

- 模板 ID。
- 用户 ID。
- 名称、描述、内容模板。
- 图标、颜色、排序字段。
- 是否系统模板。

模板服务会为用户自动生成默认模板。

### `backend/app/models/review_record.py`

#### `ReviewRecord`

复习记录表。

核心字段：

- `note_id`：关联笔记。
- `user_id`：所属用户。
- `review_count`：复习次数。
- `next_review_at`：下次复习时间。
- `last_reviewed_at`：上次复习时间。
- `quality`：用户反馈质量。

## 6. Pydantic Schema

### `backend/app/schemas/user_schemas.py`

#### `LoginRequest`

登录请求，包含用户名/邮箱和密码。

#### `RegisterRequest`

注册请求，包含用户名、邮箱、手机号、密码等。

#### `ResetPasswordRequest`

重置密码请求。

#### `UserUpdateRequest`

更新用户资料请求。

#### `TokenRefreshRequest`

刷新 token 请求。

#### `UserResponse`

用户信息响应模型，同时包含 `uuid`、`user_id`、`id`，方便前端兼容不同字段名。

#### `LoginResponse` / `RegisterResponse`

登录和注册响应，包含 token、过期时间、用户信息。

#### `ActionResponse`

通用操作响应。

#### `UserDetailResponse`

用户详情响应。

### `backend/app/schemas/models.py`

这个文件集中定义业务响应模型。

#### 聊天相关

- `QueryRequest`：Agent 查询请求，包含 `query`、可选 `session_id`。
- `RAGRequest`：普通 RAG 查询请求。
- `SessionResponse`：会话详情，包含历史列表。
- `AgentStep` / `AgentResponse`：Agent 过程和响应结构。
- `RAGResponse`：RAG 答案。

#### 重排相关

- `ReorderRequest`：查询与待重排文档。
- `ReorderResponse`：重排后的文档列表。

#### 知识库相关

- `KnowledgeDocument`：知识库文件列表项。
- `KnowledgeListResponse`：文件列表响应。
- `ChunkDetail`：切片详情。
- `KnowledgeDocumentDetail`：文档完整详情。
- `ChunkInfo` / `DocumentChunksResponse`：切片列表响应。
- `MD5Record` / `MD5ListResponse`：MD5 去重记录响应。

#### 笔记相关

- `NoteCreate`：创建笔记。
- `NoteUpdate`：更新笔记。
- `NoteResponse`：笔记响应。
- `NoteListResponse`：笔记列表。
- `NoteSearchRequest`：搜索请求。
- `RelatedNoteItem` / `RelatedNotesResponse`：相关笔记/知识库片段。
- `PageRequest`：分页请求。
- `BatchIdsRequest`、`BatchCategoryRequest`、`BatchPinRequest`：批量操作请求。

#### 模板相关

- `NoteTemplateCreate`
- `NoteTemplateUpdate`
- `NoteTemplateResponse`
- `NoteTemplateReorder`

## 7. 统一响应、异常、日志、限流

### `backend/app/core/success_response.py`

#### `success_response(data=None, message="success", code=200)`

统一成功响应格式，一般返回：

```json
{
  "code": 200,
  "message": "success",
  "data": {}
}
```

### `backend/app/core/failed_response.py`

#### `Settings`

读取环境标识等配置，用于控制调试/生产响应细节。

#### `setup_logger()`

配置错误日志 logger。

#### `BusinessException`

自定义业务异常，允许显式携带错误码、消息、状态码。

#### `mask_sensitive_info(data)`

对敏感字段脱敏，例如 password、token、secret 等。

#### `business_exception_handler`

处理 `BusinessException`。

#### `http_exception_handler`

处理 FastAPI `HTTPException`。

#### `validation_exception_handler`

处理请求参数校验错误。

#### `integrity_error_handler`

处理数据库完整性错误，比如唯一键冲突、外键错误。

#### `sqlalchemy_error_handler`

处理 SQLAlchemy 通用数据库错误。

#### `general_exception_handler`

兜底异常处理，避免未捕获异常直接暴露堆栈。

### `backend/app/core/failed_response_register.py`

#### `register_exception_handlers(app)`

把上面的异常处理器注册到 FastAPI 应用上。

### `backend/app/core/logger_handler.py`

#### 路径变量

- `project_path`：后端项目路径。
- `logs_dir`：日志目录。
- `DEFAULT_LOGGING_FORMAT`：日志格式。

#### `get_logger()`

创建名为 `agent` 的 logger，输出到控制台和日志文件。

#### `logger`

全局 logger 实例。

### `backend/app/core/rate_limit.py`

#### `_RATE_LIMIT_ENABLED`

读取 `RATE_LIMIT_ENABLED`，可以一键关闭限流。

#### `rate_limit(limit, window)`

FastAPI 依赖函数形式的限流器：

1. 从请求中识别客户端。
2. 使用 Redis 计数。
3. 超过次数则抛出 429。

#### `RateLimitMiddleware`

中间件形式的限流器，当前在 `main.py` 中被注释掉。它可以对所有请求统一限流。

### `backend/app/cache/redis_decorator.py`

#### `RedisCache`

Redis 缓存工具类。

#### `get_or_set`

先尝试从缓存读取；没有命中时执行函数并写入缓存。

#### `cache_key`

根据函数名和参数生成缓存 key。

#### `delete`

删除指定 key。

#### `delete_pattern`

按模式批量删除 key。

#### `cache_with_redis`

装饰器形式的缓存封装，可包裹异步函数。

## 8. 后台初始化

### `backend/app/core/background_init.py`

#### `_BackgroundInitManager`

后台初始化管理器，集中保存模型和服务对象。

核心属性：

- `chat_model`：聊天模型。
- `embed_model`：Embedding 模型。
- `vision_model`：视觉模型。
- `reorder_service`：重排服务。
- `note_service`：笔记服务。
- `ready`：初始化是否完成。

#### `start()`

启动后台初始化任务。避免应用启动被大模型加载完全阻塞。

#### `_initialize_all()`

串联执行初始化：

1. 初始化聊天、Embedding、视觉模型。
2. 初始化笔记服务。
3. 初始化重排模型。

#### `_init_models()`

通过模型工厂创建模型。

#### `_init_note_service()`

创建 `NoteService`，并传入 embedding 模型，使笔记能写入 ChromaDB。

#### `_init_reranker()`

初始化重排服务。

#### `init_manager`

全局单例，其他模块通过它拿模型和服务。

## 9. 用户认证与资料

### `backend/app/utils/auth_utils.py`

#### 配置变量

- `SECRET_KEY`
- `ALGORITHM`
- `security = HTTPBearer()`
- `pwd_context`

`pwd_context` 支持 `bcrypt`，同时保留 `django_pbkdf2_sha256` 兼容旧密码。

#### `hash_password(password)`

把明文密码哈希化。

#### `verify_password(plain_password, hashed_password)`

校验明文密码是否匹配哈希。

#### `generate_token(user_id, username, email)`

生成 JWT，payload 包含：

- `user_id`
- `username`
- `email`
- `exp`
- `iat`
- `jti`

#### `decode_access_token(token)`

解析 JWT，失败返回 `None`。

#### `blacklist_token(token)`

把 token 的 `jti` 写入 Redis 黑名单，用于登出或刷新 token 后让旧 token 失效。

#### `get_current_user_id(credentials)`

FastAPI 鉴权依赖：

1. 从 `Authorization: Bearer xxx` 读取 token。
2. 解码 token。
3. 检查 Redis 黑名单。
4. 返回 payload 中的 `user_id`。

后端几乎所有需要登录的接口都依赖它。

#### `get_user_info_from_db(user_id)`

从 MySQL 查询用户详情。

#### `get_user_info_from_redis(user_id, credentials)`

先查 Redis 缓存；未命中再查数据库并写缓存。

### `backend/app/router/user.py`

#### `user_router` / `file_router`

- `user_router`：用户接口前缀 `/user`。
- `file_router`：文件接口前缀 `/file`。

#### `_user_to_response(user)`

把 ORM 用户对象转成前端需要的字典，同时返回 `uuid`、`user_id`、`id` 三个等价字段。

#### `login(req)`

登录流程：

1. 用用户名或邮箱查用户。
2. 校验密码。
3. 检查账号状态。
4. 更新 `last_login`。
5. 生成 JWT。
6. 返回用户信息和 token。

#### `register(req)`

注册流程：

1. 检查用户名/邮箱/手机号是否冲突。
2. 创建用户。
3. 哈希密码。
4. 默认激活。
5. 生成 JWT 并返回。

当前用户名不是唯一字段，因此可能出现同名不同邮箱账号。

#### `reset_password`

登录状态下修改密码：

1. 找到当前用户。
2. 写入新密码哈希。
3. 拉黑旧 token。
4. 清理用户缓存。
5. 返回新 token。

#### `refresh_token`

刷新 token：

1. 解码旧 token。
2. 找到用户。
3. 拉黑旧 token。
4. 生成新 token。

#### `get_user_info`

返回当前登录用户详情，优先读 Redis 缓存。

#### `update_user`

更新用户名、手机号、性别、简介等信息。更新后清 Redis 缓存并重新签发 token。

#### `logout`

把当前 token 加入黑名单。

#### `_get_media_dir()`

返回头像等媒体文件存储目录。

#### `upload_file`

头像上传接口：

1. 校验文件类型。
2. 保存到 `backend/media/avatar`。
3. 更新用户 `avatar` 字段。
4. 清用户缓存。

## 10. 会话管理

### `backend/app/services/database_session_manager.py`

#### `DatabaseSessionManager`

数据库版会话管理器，负责 `chat_sessions` 与 `chat_messages`。

#### `__init__`

初始化异步锁。

#### `create`

异步工厂方法，创建管理器实例。

#### `get_session(session_id, user_id)`

读取会话：

1. 按 `session_id + user_id` 查会话。
2. 找到则查消息并组装成 `(user_message, assistant_message)` 历史。
3. 如果会话 ID 存在但属于别人，返回 403。
4. 如果不存在，创建一个空会话。

这就是会话按账号隔离的关键代码。

#### `add_message(session_id, user_id, user_message, assistant_message)`

保存一轮对话：

1. 查会话是否存在。
2. 不存在则创建。
3. 存在但用户不匹配则拒绝。
4. 如果标题还是默认值，用用户第一句话生成标题。
5. 插入 user 和 assistant 两条消息。

#### `get_history(session_id, user_id)`

调用 `get_session` 并返回历史列表。

#### `clear_session(session_id, user_id)`

只删除当前用户拥有的会话。

#### `get_all_session_ids(user_id=None)`

返回全部会话 ID，或者指定用户的会话 ID。

#### `get_user_sessions(user_id)`

返回指定用户的会话列表，按更新时间倒序。

#### `database_session_manager`

模块级全局变量，启动后初始化。

#### `init_database_session_manager()`

创建全局会话管理器。

### `backend/app/services/__init__.py`

#### `SessionManagerProxy`

代理对象，访问 `session_manager.session_manager` 时，如果全局实例未初始化，就懒创建一个。

#### `session_manager`

对外暴露的代理实例。Agent 和 ChatService 都通过它访问会话管理器。

## 11. 聊天与 Agent API

### `backend/app/router/chat_service.py`

#### `ChatService`

聊天业务服务，封装路由层背后的逻辑。

#### `handle_agent_query(query, session_id, user_id)`

非流式 Agent 查询逻辑：

1. 没有 session_id 就创建 UUID。
2. 获取历史。
3. 调用 Agent。
4. 保存消息。
5. 返回 session_id、response、steps。

#### `handle_rag_query(query, user_id)`

创建 `RagService`，返回 RAG 总结。

#### `handle_get_session`

读取指定会话历史。

#### `handle_delete_session`

删除指定会话。

#### `handle_get_all_sessions`

读取所有会话 ID。

#### `handle_get_user_sessions(user_id, current_user_id)`

先校验只能读取自己的会话，再返回列表。

#### `handle_reorder`

调用重排服务，对文档按 query 相关性排序。

#### `get_router_service`

FastAPI 依赖注入函数，返回 `ChatService`。

### `backend/app/router/chat.py`

#### `chat_router`

聊天路由，前缀 `/chat`。

#### `query_stream`

核心流式聊天接口：`POST /chat/agent/query/stream`。

主要流程：

1. 从 JWT 获取当前用户 ID。
2. 确定会话 ID。
3. 使用 `VectorStoreService.compute_route_score` 快速判断 query 是否需要 RAG。
4. 如果相关度高，先执行 RAG 前置管线：
   - 初始化 `RagService`。
   - 检索知识库和笔记。
   - 重排。
   - 取前几个文档组成 `rag_context`。
   - 同时通过 SSE 推送 thinking 事件。
5. 调用 `get_agent_stream_response` 生成 Agent 流式回答。
6. 返回 `StreamingResponse`。

这是项目“聊天 + 知识库增强”的总入口。

#### `query_rag`

普通 RAG 查询接口，不经过 Agent 工具调用，只返回 RAG 总结。

#### `get_session`

获取指定会话历史。

#### `delete_session`

删除指定会话。

#### `get_all_sessions`

获取所有会话 ID。这个接口没有用户过滤，生产环境建议谨慎开放。

#### `get_user_sessions`

获取当前用户自己的会话列表。

#### `reorder_documents`

对传入文档进行重排。

## 12. Agent 实现

### `backend/app/agent/agent.py`

#### `AgentFactory`

Agent 工厂，统一创建 LangChain Agent。

#### `__init__`

初始化默认工具、中间件、系统 prompt 等。

#### `_get_default_tools`

返回 Agent 可调用的工具列表，例如查笔记、创建笔记、复习等。

#### `_get_default_middleware`

返回 Agent 中间件，用于记录模型调用、工具调用等。

#### `_get_default_system_prompt`

加载主 prompt，定义 Agent 的角色和工具使用规则。

#### `_create_chat_model`

创建聊天模型。通常从 `init_manager.chat_model` 获取，底层可能是阿里云百炼或 Ollama。

#### `_create_prompt`

构造聊天 prompt，包含：

- 系统 prompt。
- 历史消息占位符。
- 用户输入。
- Agent scratchpad。

#### `create_agent_executor`

创建 Agent executor，绑定工具、模型、prompt。

#### `agent_factory`

全局 Agent 工厂实例。

#### `get_agent_executor`

获取 Agent executor。

#### `get_agent_response(query, history=None, user_id=None)`

非流式 Agent 调用：

1. 设置当前用户上下文。
2. 把历史 `(user, assistant)` 转成 LangChain message。
3. 调用 Agent。
4. 返回回答与中间步骤。

#### `get_agent_stream_response(query, session_id, user_id, rag_context=None)`

流式 Agent 调用：

1. 设置当前用户上下文。
2. 获取会话历史。
3. 如果有 `rag_context`，注入到用户问题前。
4. 使用 Agent `astream` 流式输出。
5. SSE 推送响应片段。
6. 完成后把完整回答写入会话历史。
7. 出错时推送 error 事件。

### `backend/app/agent/agent_tools.py`

这个文件定义 Agent 可用工具，并用 `ContextVar` 保存当前用户上下文。

#### `current_user_id_var`

当前请求用户 ID 的上下文变量。工具函数通过它知道为哪个用户查询笔记或复习。

#### `thinking_callback_var`

thinking 回调上下文变量，用于流式推送思考过程。

#### `set_current_user_id`

写入当前用户 ID。

#### `get_current_user_id_from_context`

读取当前用户 ID。

#### `set_thinking_callback`

设置 thinking 回调。

#### `get_thinking_callback_from_context`

读取 thinking 回调。

#### `get_user_info_tools`

解析 JWT，返回用户 ID、用户名等信息。

#### `what_time_is_now`

返回当前时间。

#### `search_notes_tool`

搜索当前用户笔记。

#### `get_note_stats_tool`

获取当前用户笔记分类统计。

#### `get_today_reviews_tool`

获取今日待复习内容。

#### `mark_reviewed_tool`

标记某条笔记已复习。

#### `create_note_tool`

让 Agent 帮用户创建笔记。

#### `get_related_notes_tool`

获取与某条笔记相关的笔记或知识库内容。

### `backend/app/agent/agent_middleware.py`

#### `log_before_agent` / `log_after_agent`

记录 Agent 调用前后日志。

#### `log_before_model` / `log_after_model`

记录模型调用前后日志。

#### `model_call_hook`

模型调用 hook。

#### `tool_call_hook`

工具调用 hook。

#### `get_middleware`

返回中间件列表。

## 13. 模型工厂

### `backend/app/utils/factory.py`

#### `DashScopeEmbeddingsWrapper`

把阿里云 DashScope embedding API 封装成 LangChain `Embeddings` 接口。

##### `__init__`

导入 `dashscope`，设置 API key 和模型名。

##### `embed_documents`

批量 embedding 文档。内部按 batch_size=10 分批请求 DashScope。

##### `embed_query`

对单个查询文本做 embedding。

#### `BaseModelFactory`

抽象工厂基类，要求实现 `generator()`。

#### `ChatModelFactory`

根据 `LLM_TYPE` 创建聊天模型。

- `OLLAMA`：返回 `ChatOllama`。
- `ALIYUN`：返回 `ChatTongyi`。

#### `EmbedModelFactory`

根据 `EMBED_MODEL_TYPE` 创建 embedding 模型。

- `OLLAMA`：返回 `OllamaEmbeddings`。
- `ALIYUN`：返回 `DashScopeEmbeddingsWrapper`。

#### `VisionModelFactory`

创建视觉模型，用于 PDF 页面图片理解。

设计点：

- 视觉模型关闭 streaming。
- 可独立于聊天模型配置。
- 支持 Ollama 和阿里云。

#### `RerankerModelFactory`

保留的工厂类，目前返回 `None`，实际重排模型由 `reorder_service.py` 处理。

#### 全局模型变量

- `chat_model`
- `embed_model`
- `reranker_model`
- `vision_model`

这些变量本身初始化为 `None`，真正可用实例主要在 `init_manager` 中。

## 14. 知识库上传与管理

### `backend/app/router/knowledge_router.py`

#### `knowledge_router`

知识库路由，前缀 `/knowledge`。

#### `add_vector_single`

上传单个文件到知识库。

#### `add_vector_multiple`

上传多个文件，非流式返回。

#### `add_vector_multiple_stream`

上传多个文件，使用 SSE 返回处理进度。

#### `clean_user_vectors`

删除当前用户所有知识库向量。

#### `clear_user_md5`

清空当前用户 MD5 记录，可选择是否同时删除向量文档。

#### `delete_single_md5`

按 MD5 删除某个文档记录与向量。

#### `delete_by_filename`

按文件名删除文档。

#### `get_all_md5_records`

获取当前用户所有 MD5 上传记录。

#### `get_md5_info`

获取某个 MD5 对应文件信息。

#### `get_user_knowledge_list`

获取当前用户知识库文件列表。

#### `get_document_detail`

获取某个文件的完整内容、切片、图片引用。

#### `get_document_chunks`

获取某个文件所有切片。

#### `serve_knowledge_image`

返回 PDF 中提取出的某张图片文件。

#### `serve_batch_images`

一次返回某个文档的所有图片，base64 data URL 格式。

### `backend/app/router/knowledge_service.py`

#### 常量区

- `ALLOWED_EXTENSIONS`：允许的扩展名。
- `ALLOWED_MIME_TYPES`：允许的 MIME。
- `MAX_FILE_SIZE`：单文件 20MB。
- `MAX_FOLDER_SIZE`：总上传 200MB。

#### `ProcessingState`

SSE 上传过程状态：

- 文件总数。
- 已切片数量。
- 已写入数量。
- 成功/失败数量。

##### `current_progress`

进度算法：切片阶段占 60%，写入阶段占 40%。

#### `_sync_slice_file`

在线程池中执行的同步切片函数：

1. 把上传内容写入临时文件。
2. 计算 MD5。
3. 调用 `VectorStoreService.get_file_document_sync` 解析文档。
4. 调用 `split_documents_sync` 切片。
5. 给每个切片补充 `user_id`、`original_filename`、`md5`。
6. 把成功或失败结果放入 `TaskQueue`。

#### `KnowledgeService`

知识库业务服务。

##### `handle_add_vector_single`

单文件上传：

1. 校验大小。
2. 读取内容。
3. 检查 MIME 和扩展名。
4. 调用向量库服务写入文档。

##### `handle_add_vector_multiple`

多文件上传，循环调用单文件处理。

##### `_yield_*_event`

一组 SSE 事件构造函数，包括：

- 开始。
- 大小超限。
- 校验失败。
- 切片完成。
- 写入中。
- 单文件完成。
- 写入错误。
- 切片错误。
- 全部完成。

##### `_validate_and_read_files`

读取所有上传文件，校验总大小、MIME 和扩展名。返回有效文件列表和错误事件列表。

##### `_start_slicing`

启动线程池并行切片，把每个文件切片任务提交到 `ThreadPoolExecutor`。

##### `_process_slice_results`

消费切片队列：

1. 拿到一个切片结果。
2. 如果成功，写入 ChromaDB。
3. 保存 MD5 记录。
4. 推送对应 SSE。
5. 如果失败，推送错误 SSE。

##### `handle_add_vector_multiple_stream`

完整 SSE 上传流程：

1. 推送 start。
2. 校验文件。
3. 启动并行切片。
4. 串行写入向量库。
5. 推送 finish。

##### `_calculate_progress`

独立进度计算函数。

##### `clean_user_upload`

清理当前用户所有知识库文档。

##### `handle_clear_user_md5`

清理 MD5 记录，可选择删除向量。

##### `handle_delete_single_md5`

按 MD5 删除。

##### `handle_delete_by_filename`

按文件名删除。

##### `handle_get_md5_info`

查询单个 MD5 信息。

##### `handle_get_all_md5_records`

查询全部 MD5 记录。

##### `handle_get_user_knowledge`

查询当前用户知识库文档列表。

##### `handle_get_document_detail`

查询文档详情，不存在则 404。

##### `handle_get_document_chunks`

查询文档切片，不存在或无切片则 404。

##### `handle_get_batch_images`

读取 `data/extracted_images/<user_id>/<md5>` 下的所有图片并转成 base64。

#### `get_knowledge_service`

FastAPI 依赖注入函数。

## 15. 向量库、文档处理、MD5

### `backend/app/rag/vector_store.py`

#### `_clear_chroma_cache`

清理 ChromaDB 内部共享客户端缓存，避免重复初始化时出现 KeyError。

#### `_reset_chroma_db(persist_dir)`

删除 ChromaDB 持久化目录并清理缓存。用于初始化失败后的自恢复。

#### `_LazyEmbedding`

延迟加载 embedding 模型。Chroma 初始化时先拿到包装器，真正调用 embedding 时再从 `init_manager` 获取模型。

##### `_get_model`

如果 embedding 模型尚未初始化，抛出错误；否则返回模型。

##### `embed_documents` / `embed_query`

转发给真实 embedding 模型。

#### `VectorStoreService`

向量库服务，线程安全单例。

##### `__new__`

双重检查锁实现单例。

##### `__init__`

初始化 Chroma、MD5Store、HybridRetriever、DocumentProcessor。初始化失败时尝试重建 Chroma 数据库。

##### `_init_chroma`

创建 `Chroma` 实例，集合名来自 `chroma.yaml`。

##### `_get_embed_model`

返回 `_LazyEmbedding`。

##### `compute_route_score`

快速查询当前用户知识库 Top-1 相似度，将距离转换为 `1 / (1 + distance)`，供聊天路由判断是否启用 RAG。

##### `get_bm25_retriever`

获取 BM25 检索器。

##### `_get_all_documents`

获取所有向量库文档。

##### `get_retriever`

获取混合检索器。

##### `get_dynamic_weights`

根据 query 动态选择向量/BM25 权重。

##### `check_md5_hex`

检查用户是否已上传某个 MD5。

##### `save_md5_hex` / `save_md5_hex_sync`

保存 MD5 上传记录。

##### `delete_user_documents`

删除用户所有知识库内容。

##### `delete_user_md5`

删除用户 MD5 记录，可同步删除向量和提取图片。

##### `delete_by_filename`

按文件名删除 MD5、向量、图片目录。

##### `delete_single_md5`

按 MD5 删除。

##### `get_md5_info`

查询某个 MD5 的上传记录。

##### `get_all_md5_records`

查询用户全部 MD5 记录。

##### `get_user_documents`

从 ChromaDB 按 `user_id` 获取文档，按文件名聚合，返回文件列表。

##### `get_document_detail`

获取某个文件所有切片，拼接完整内容，同时生成图片 URL。

##### `get_document_chunks`

获取某个文件的切片列表。

##### `get_file_document` / `get_file_document_sync`

调用 `DocumentProcessor` 解析文件。

##### `split_documents_sync`

调用 `DocumentProcessor` 切片。

##### `get_document`

处理上传文件并写入向量库。

### `backend/app/rag/document_handler/processor.py`

#### `DocumentProcessor`

文档解析与切片封装。

##### `__init__`

保存 ChromaDB、MD5Store、embedding 模型引用。

##### `get_file_document`

异步解析某个路径的文件，根据扩展名选择 PDF/TXT/Word/Markdown/PPT 解析器。

##### `get_file_document_sync`

同步版本，供线程池上传流程使用。

##### `split_documents_sync`

同步切片。

##### `get_document`

面向上传文件的完整处理：去重、解析、切片、写入 ChromaDB、保存 MD5。

### `backend/app/rag/md5_manager/md5_store.py`

#### `MD5Store`

用户级 MD5 记录管理器。记录存储在：

`backend/data/md5_hex_store/user_md5/<user_id>/md5_hex_store.txt`

##### `__init__`

初始化存储根目录。

##### `_get_md5_store_dir(user_id)`

返回用户专属 MD5 目录。

##### `check_md5_hex`

检查某用户是否已有相同 MD5。

##### `save_md5_hex`

异步保存记录。

##### `save_md5_hex_sync`

同步保存记录。

##### `_read_md5_records`

读取文本文件中的 JSON 行记录。

##### `_write_md5_records`

写回 JSON 行记录。

##### `delete_user_md5`

删除用户全部 MD5 文件。

##### `delete_by_filename`

按文件名删除记录，并返回对应 MD5。

##### `delete_single_md5`

按 MD5 删除记录。

##### `get_md5_info`

查询单条记录。

##### `get_all_md5_records`

查询全部记录。

### `backend/app/rag/text_spliter.py`

#### `AsyncTextSplitter`

文本切片器。

##### `__init__`

设置 chunk size、overlap、分隔符、是否优化切片等。

##### `split_text`

异步切分文本。

##### `split_documents`

异步切分 LangChain Document。

##### `split_documents_sync`

同步切分 Document。

##### `split_text_sync`

同步切分文本。

##### `_optimize_chunks_sync`

同步优化切片，尝试合并语义相近或过短的片段。

##### `_calculate_similarity_sync`

同步计算相似度。

##### `_optimize_chunks`

异步优化切片。

##### `_calculate_similarity`

异步计算相似度。

##### `_cosine_similarity`

计算两个向量的余弦相似度。

### `backend/app/rag/task_queue.py`

#### `TaskQueue`

线程安全任务队列，用于 SSE 上传中线程池和异步消费者之间传递切片结果。

方法：

- `set_total_count`
- `put`
- `get`
- `task_done`
- `get_completed_count`
- `get_total_count`
- `is_finished`
- `set_finished`
- `join`
- `qsize`
- `empty`
- `full`

### `backend/app/rag/sse_models.py`

#### 事件常量

- `EVENT_RESPONSE`
- `EVENT_ERROR`
- `EVENT_DONE`

#### `SSEEvent`

SSE 事件数据模型。

##### `to_sse`

把事件转成 `data: ...\n\n` 格式。

#### `SliceResult`

文件切片结果对象。

##### `success_result`

构造成功结果。

##### `error_result`

构造失败结果。

##### `to_dict`

转成字典。

## 16. 文件解析与图片/视觉能力

### `backend/app/utils/file_handler.py`

#### `FontBBoxStreamFilter`

辅助过滤 PDF 字体 bbox 警告输出。

#### `get_file_md5_hex`

异步计算文件 MD5。

#### `listdir_allowed_type`

列出目录下允许类型的文件。

#### `pdf_loader`

异步 PDF 加载，项目中会结合多模态 PDF loader。

#### `txt_loader`

读取 TXT 文件为 Document。

#### `word_loader`

读取 Word 文档。

#### `_load_docx_with_python_docx`

使用 `python-docx` 解析 docx。

#### `markdown_loader`

读取 Markdown。

#### `ppt_loader`

读取 PPT/PPTX。

#### 同步版本

- `get_file_md5_hex_sync`
- `pdf_loader_sync`
- `txt_loader_sync`
- `word_loader_sync`
- `markdown_loader_sync`
- `ppt_loader_sync`

同步版本主要服务于线程池上传流程。

### `backend/app/utils/image_extractor.py`

#### `get_image_storage_dir(user_id, md5)`

返回 PDF 提取图片保存目录。

#### `extract_images_from_pdf`

用 PyMuPDF 提取 PDF 内嵌图片，保存到磁盘，并返回页码到图片文件名的映射。

#### `delete_image_directory`

删除某用户某文档的图片目录。

#### `delete_user_all_images`

删除某用户全部提取图片。

### `backend/app/utils/pdf_multimodal_loader.py`

#### 配置变量

- `_BATCH_SIZE`：视觉模型批处理页数。
- `_DEDUP_ENABLED`：是否启用页面视觉去重。
- `_DEDUP_THRESHOLD`：感知哈希距离阈值。
- `_LOW_RES_BATCH`：是否低分辨率渲染。

#### `_PageVisionData`

保存单页 PDF 的处理中间状态：

- 页码。
- 文本。
- 是否有图片。
- 提取图片列表。
- 临时渲染图片路径。
- 视觉模型描述。
- 感知哈希。

#### `_build_document`

把页面内容和 metadata 封装成 LangChain `Document`。

metadata 包括：

- `page`
- `md5`
- `source`
- `image_paths`
- `has_images`

#### `pdf_multimodal_loader`

异步多模态 PDF 加载器：

1. 打开 PDF。
2. 提取内嵌图片。
3. 逐页提取文本。
4. 对有图片或文本过少的页面渲染成图片。
5. 对渲染图片做感知哈希去重。
6. 批量调用视觉模型描述页面。
7. 把视觉描述合并回 Document 内容。
8. 清理临时文件。

#### `pdf_multimodal_loader_sync`

同步版本，逻辑一致，只是视觉调用用线程池执行，适合在线程池上传流程里调用。

### `backend/app/utils/vision_service.py`

#### Prompt 模板变量

- `_BATCH_PROMPT_TEMPLATE`
- `_BATCH_TEXT_REF_TEMPLATE`

#### `VisionService`

视觉模型服务。

##### `__init__`

初始化模型引用。

##### `_get_model`

从 `init_manager` 获取视觉模型。

##### `_is_ollama`

判断当前视觉模型是否为 Ollama。

##### `_encode_image`

把图片转 base64。

##### `_build_prompt`

构造单页视觉理解 prompt。

##### `_build_batch_prompt`

构造批量页面视觉理解 prompt。

##### `_parse_batch_response`

解析批量视觉模型返回，把每页描述映射到页码。

##### `_build_message_from_b64`

构造单图模型消息。

##### `_build_batch_message_from_b64`

构造多图模型消息。

##### `_dashscope_describe`

调用 DashScope 视觉模型描述单页。

##### `_dashscope_describe_batch`

调用 DashScope 视觉模型批量描述页面。

##### `describe_page`

异步描述单页。

##### `describe_page_sync`

同步描述单页。

##### `describe_pages_batch`

异步批量描述页面。

##### `describe_pages_batch_sync`

同步批量描述页面。

##### `compute_image_hash`

计算图片感知哈希。

##### `hamming_distance`

计算两个哈希的汉明距离。

## 17. 检索、RAG、重排

### `backend/app/rag/retrievers/empty_retriever.py`

#### `EmptyRetriever`

空检索器，适合没有文档时返回空列表。

##### `_aget_relevant_documents`

异步返回空列表。

##### `_get_relevant_documents`

同步返回空列表。

### `backend/app/rag/retrievers/hybrid_retriever.py`

#### `HybridRetriever`

混合检索器，组合向量检索与 BM25。

##### `__init__`

保存 ChromaDB 实例。

##### `get_bm25_retriever`

从向量库文档构建 BM25 检索器。

##### `_get_all_documents`

读取 ChromaDB 中所有文档。

##### `get_retriever`

根据 query 和 user_id 返回组合检索器。

##### `get_dynamic_weights`

根据 query 特征动态调整向量检索和 BM25 检索的权重。

### `backend/app/rag/rag_service.py`

#### `RagService`

RAG 业务管线。

##### `__init__`

初始化：

- `VectorStoreService`
- `note_service`
- 当前用户 ID。
- RAG summary prompt。
- 聊天模型。
- HyDE prompt。
- thinking 回调。

##### `initialize_retriever`

初始化混合检索器，并通过 thinking callback 推送检索权重信息。

##### `_init_chain`

构造 `prompt_template | chat_model | StrOutputParser()`。

##### `generate_hypothetical_document`

HyDE 技术：先让模型根据问题生成一个“假设性答案”，再用这个答案去检索，提升召回效果。

##### `retrieve_document`

完整检索流程：

1. 确认 user_id 存在。
2. 初始化检索器。
3. 生成 HyDE 文档。
4. 用 HyDE 文档检索知识库。
5. 同时检索笔记库。
6. 给结果标注 `source_type`。
7. 合并笔记和知识库结果。
8. 通过 thinking callback 推送检索过程。

##### `reorder_documents`

调用重排服务，对检索结果按 query 相关性重新排序。

##### `get_documents_and_summary`

RAG 总结主流程：

1. 检索文档。
2. 格式化来源。
3. 重排。
4. 取前几个文档分别总结。
5. 多文档时再合并总结。
6. 返回文档和最终 summary。

##### `rag_summary`

只返回 summary 字符串。

### `backend/app/rag/reorder_service.py`

#### `find_model_path`

尝试在本地查找重排模型路径。

#### `check_and_download_reranker_model`

检查模型是否存在，不存在时尝试下载。

#### `ReorderService`

基于 CrossEncoder 的重排服务。

##### `__init__`

保存模型名、路径、设备等。

##### `_get_device`

判断使用 CUDA 还是 CPU。

##### `_get_model`

懒加载 CrossEncoder 模型。

##### `model`

异步属性形式获取模型。

##### `reorder_documents`

输入 query 和 documents：

1. 构造 query-document pair。
2. 用 CrossEncoder 打分。
3. 按分数排序。
4. 返回带分数和排名的结果。

##### `format_reorder_result`

把重排结果格式化为纯文档列表。

#### `reorder_service`

全局重排服务实例。

## 18. 笔记系统

### `backend/app/router/note_router.py`

#### `note_router`

笔记路由，前缀 `/note`。

#### `ensure_note_service`

确保后台初始化中的 `note_service` 可用。

#### `create_note`

创建笔记。

#### `list_notes`

分页获取笔记，支持分类、标签、排序。

#### `search_notes`

语义搜索笔记。

#### `batch_delete_notes`

批量删除笔记。

#### `batch_download_notes`

批量导出 Markdown ZIP。

#### `batch_update_category`

批量修改分类。

#### `batch_pin_notes`

批量置顶/取消置顶。

#### `get_stats`

获取分类统计。

#### `delete_category`

删除某个分类及其下笔记。

#### `AutocompleteRequest`

内联补全请求模型。

#### `autocomplete`

调用 AI 补全文本。

#### `AssistRequest`

写作辅助请求模型。

#### `assist_stream`

SSE 输出写作辅助结果。

#### `update_note`

更新笔记。

#### `toggle_pin`

切换置顶状态。

#### `delete_note`

删除笔记。

#### `get_note`

获取单条笔记详情。

#### `regenerate_tags`

重新生成标签和复习计划。

#### `get_related_notes`

获取相关笔记和知识库资料。

#### `export_note`

导出 Markdown 文本。

#### `download_note`

下载 Markdown 文件。

### `backend/app/services/note_service.py`

#### `NOTES_COLLECTION_NAME`

笔记向量集合名：`notes_collection`。

#### `_message_content_to_text`

兼容不同模型返回格式，把字符串、列表、字典片段转成纯文本。

#### `NoteService`

笔记业务服务。

##### `__init__`

创建 ChromaDB `notes_collection`，用于笔记语义搜索。

##### `notes_store`

返回笔记 Chroma 集合。

##### `_doc_to_response`

ORM `Note` 转 Pydantic `NoteResponse`。

##### `create_note`

创建笔记：

1. 写入 MySQL。
2. 创建复习记录。
3. 写入 ChromaDB。
4. 如果用户没传标签/分类，后台自动生成。

##### `update_note`

更新笔记。正文变化时同步更新 ChromaDB 向量。

##### `delete_note`

删除 MySQL 笔记并删除对应向量。

##### `get_note`

按 note_id 和 user_id 查询单条笔记。

##### `list_notes`

分页查询笔记，置顶优先，支持分类、标签和排序。

##### `search_notes`

用 ChromaDB 语义搜索笔记，再回 MySQL 补完整数据。

##### `get_related_notes`

用当前笔记内容同时检索：

- 其他笔记。
- 知识库文档。

然后按相似度排序返回。

##### `_extract_json`

从 LLM 输出中提取 JSON，兼容 markdown 代码块和前后解释文字。

##### `_auto_tag_and_review`

后台自动标签任务：

1. 读取自动标签 prompt。
2. 调用聊天模型。
3. 提取 JSON。
4. 更新笔记 tags/category。
5. 确保复习记录存在。

##### `autocomplete`

根据当前输入上下文生成续写内容。

##### `assist_stream`

写作辅助 SSE：支持扩写、缩写、续写等 action。

##### `get_category_stats`

统计用户笔记分类数量、未分类数量、总数。

##### `delete_category`

删除某分类下所有笔记，并清理向量。

##### `export_note_markdown`

把单条笔记导出为带 frontmatter 的 Markdown。

##### `batch_delete_notes`

批量删除笔记和向量。

##### `batch_update_category`

批量修改分类。

##### `batch_export_zip`

批量导出 Markdown ZIP。

##### `batch_update_pin`

批量置顶/取消置顶。

#### `_note_service_instance`

模块级单例缓存。

#### `get_note_service`

依赖注入函数，从 `init_manager` 取笔记服务。

## 19. 笔记模板

### `backend/app/router/note_template_router.py`

#### `note_template_router`

模板路由，前缀 `/note-template`。

#### `list_templates`

列出当前用户模板。

#### `create_template`

创建模板。

#### `update_template`

更新模板。

#### `delete_template`

删除模板。

#### `reorder_templates`

更新模板排序。

### `backend/app/services/note_template_service.py`

#### `DEFAULT_TEMPLATES`

默认模板定义，例如学习笔记、会议纪要、读书笔记等。

#### `NoteTemplateService`

模板业务服务。

##### `_to_response`

ORM 转响应字典。

##### `_seed_defaults`

如果用户没有模板，为用户创建默认模板。

##### `list_templates`

列出模板，必要时先初始化默认模板。

##### `create_template`

创建自定义模板。

##### `update_template`

更新模板内容、名称、排序等。

##### `delete_template`

删除模板。

##### `reorder_templates`

按前端传入顺序批量更新 `sort_order`。

#### `_note_template_service`

全局服务实例。

#### `get_note_template_service`

依赖注入函数。

## 20. 复习系统

### `backend/app/router/review_router.py`

#### `review_router`

复习路由，前缀 `/review`。

#### `ReviewDoneRequest`

标记复习完成时的请求模型，包含质量评价。

#### `get_today_reviews`

获取今天需要复习的笔记。

#### `mark_reviewed`

标记某条笔记完成复习。

#### `get_review_question`

为某条笔记生成复习问题。

### `backend/app/services/review_service.py`

#### `INTERVALS`

复习间隔列表，类似简化版间隔重复。

#### `VALID_QUALITIES`

允许的复习质量值。

#### `get_next_interval(review_count, quality)`

根据复习次数和质量计算下次间隔。

#### `calculate_review_schedule`

计算下一次复习时间。

#### `ReviewService`

复习业务服务。

##### `ensure_note_review`

确保某条笔记有复习记录。

##### `ensure_user_reviews`

确保用户所有笔记都有复习记录。

##### `get_today_reviews`

查询今天到期的复习任务。

##### `mark_reviewed`

更新复习次数、质量、下次复习时间。

##### `generate_review_question`

调用 LLM 为笔记生成复习问题。

##### `get_review_question_for_note`

读取笔记并生成问题。

#### `review_service`

全局复习服务实例。

#### `get_review_service`

依赖注入函数。

## 21. 健康检查

### `backend/app/router/health.py`

#### `health_router`

健康检查路由，前缀通常是 `/health`。

#### `get_health_application_status`

返回应用存活状态。

#### `get_health_readiness`

返回依赖是否准备好，例如数据库、Redis、模型初始化状态。

## 22. 关键业务流程串讲

### 22.1 用户登录后访问数据

1. 前端请求带 `Authorization: Bearer <token>`。
2. 路由依赖 `get_current_user_id`。
3. 后端从 JWT 解析 `user_id`。
4. 会话、笔记、知识库全部用 `user_id` 过滤。

因此不同账号的数据天然隔离。

### 22.2 发送聊天消息

1. `/chat/agent/query/stream` 接收 query。
2. 计算知识库相关度。
3. 相关度高则执行 RAG 前置检索。
4. 把 RAG context 注入 Agent。
5. Agent 使用工具和历史生成回答。
6. SSE 流式推送给前端。
7. 回答完成后保存到 MySQL 会话表。

### 22.3 上传知识库文档

1. `/knowledge/add/multiple/stream` 接收文件。
2. 校验大小和类型。
3. 线程池并发解析与切片。
4. 写入 ChromaDB。
5. 保存用户级 MD5 记录。
6. PDF 图片保存到 `data/extracted_images/<user_id>/<md5>`。
7. 前端通过 SSE 获得进度。

### 22.4 RAG 检索回答

1. `RagService` 用 HyDE 生成假设文档。
2. 混合检索知识库。
3. 同时检索笔记向量集合。
4. 合并结果。
5. CrossEncoder 重排。
6. LLM 总结前几个高相关文档。

### 22.5 创建笔记

1. 写入 MySQL `notes`。
2. 创建复习记录。
3. 写入 ChromaDB `notes_collection`。
4. 后台调用 LLM 自动生成标签和分类。

## 23. 当前代码中值得注意的点

### 23.1 `.env` 中不要提交真实密钥

当前 `backend/.env` 包含真实模型 API Key。建议：

- 立即轮换密钥。
- `.env` 加入 `.gitignore`。
- 仓库只保留 `.env.example`。

### 23.2 用户名没有唯一约束

`User.username` 没有 unique，注册逻辑虽然检查用户名冲突，但数据库层没有强约束。建议数据库层也加唯一索引，避免并发注册或历史数据造成同名账号。

### 23.3 `get_all_sessions` 没有鉴权过滤

`/chat/sessions` 返回所有会话 ID，生产环境建议改成管理员接口或移除。

### 23.4 自动迁移能力有限

`_migrate_columns` 只能补字段，不能处理字段类型变化、索引变化、删除字段。正式项目建议引入 Alembic。

### 23.5 ChromaDB 与 MySQL 双写存在一致性风险

笔记、知识库都涉及 MySQL/文件/ChromaDB 多处写入。如果中途失败，可能出现部分成功。后续可以增加补偿任务或一致性检查脚本。

### 23.6 后台初始化与首次请求竞争

`_LazyEmbedding` 会在模型未初始化时抛错。启动后模型还没 ready 时，首次上传/检索可能失败。可以在相关接口增加 readiness 检查。

## 24. 目录速查

```text
backend/
  main.py                         FastAPI 启动入口
  app/
    agent/                        Agent、工具、中间件
    cache/                        Redis 缓存装饰器
    core/                         日志、异常、限流、后台初始化
    db/                           MySQL 与 Redis 连接
    models/                       SQLAlchemy ORM 模型
    rag/                          RAG、向量库、检索器、切片、重排
    router/                       FastAPI 路由层
    schemas/                      Pydantic 请求/响应模型
    services/                     业务服务层
    utils/                        配置、模型工厂、文件解析、视觉能力
  data/                           ChromaDB、MD5、提取图片等运行数据
  media/                          用户上传媒体文件
  logs/                           后端日志
```

## 25. 推荐阅读顺序

如果你是第一次读这个后端，建议按下面顺序：

1. `backend/main.py`
2. `app/router/user.py` + `app/utils/auth_utils.py`
3. `app/models/*.py`
4. `app/db/db_config.py`
5. `app/router/chat.py`
6. `app/agent/agent.py` + `app/agent/agent_tools.py`
7. `app/router/knowledge_service.py`
8. `app/rag/vector_store.py`
9. `app/rag/rag_service.py`
10. `app/services/note_service.py`
11. `app/services/review_service.py`

读完这 11 组文件，基本就能理解项目后端的主干逻辑。
