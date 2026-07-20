import { useEffect, useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Upload, FileText, Trash2, Loader2, CheckCircle2, AlertCircle } from 'lucide-react'
import { knowledgeApi } from '../api/knowledge'
import { useSSE } from '../hooks/useSSE'
import type { KnowledgeSSEMessage } from '../types/api'
import EmptyState from '../components/common/EmptyState'
import ConfirmDialog from '../components/common/ConfirmDialog'
import DocumentDetailDrawer from '../components/knowledge/DocumentDetailDrawer'

interface UploadFile {
  file: File
  progress: number
  status: 'pending' | 'uploading' | 'success' | 'fail'
  error?: string
}

export default function KnowledgeBase() {
  const { t } = useTranslation()
  const { start: startSSE } = useSSE()
  const [docs, setDocs] = useState<Array<{ id: string; filename: string; chunk_count: number; created_at: string }>>([])
  const [loading, setLoading] = useState(true)
  const [uploadFiles, setUploadFiles] = useState<UploadFile[]>([])
  const [uploadTotal, setUploadTotal] = useState(0)
  const [uploadDone, setUploadDone] = useState(0)
  const [dragOver, setDragOver] = useState(false)
  const [showClean, setShowClean] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; filename: string } | null>(null)
  const [detailFilename, setDetailFilename] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const loadDocs = async () => {
    setLoading(true)
    try {
      const res = await knowledgeApi.list()
      const documents = (res.data as { documents: Array<{ id: string; filename: string; chunk_count: number; created_at: string }> } | undefined)?.documents || []
      setDocs(documents)
    } catch {
      toast.error('加载文档列表失败')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadDocs() }, [])

  const handleFilesSelected = (files: FileList) => {
    const newFiles: UploadFile[] = Array.from(files).map((f) => ({ file: f, progress: 0, status: 'pending' }))
    setUploadFiles(newFiles)
    setUploadTotal(newFiles.length)
    setUploadDone(0)

    const formData = new FormData()
    newFiles.forEach((f) => formData.append('files', f.file))

    startSSE(
      '/knowledge/add/multiple/stream',
      formData,
      {
        onKnowledgeProgress: (data: KnowledgeSSEMessage) => {
          if (data.event_type === 'processing') {
            setUploadFiles((prev) =>
              prev.map((uf) =>
                uf.file.name === data.filename
                  ? { ...uf, progress: data.progress || 0, status: 'uploading' }
                  : uf
              )
            )
          } else if (data.event_type === 'completed') {
            setUploadFiles((prev) =>
              prev.map((uf) =>
                uf.file.name === data.filename
                  ? { ...uf, progress: 100, status: 'success' }
                  : uf
              )
            )
            setUploadDone((c) => c + 1)
          } else if (data.event_type === 'finish') {
            loadDocs()
          }
        },
        onError: () => {
          setUploadFiles((prev) =>
            prev.map((uf) =>
              uf.status === 'uploading' ? { ...uf, status: 'fail' as const } : uf
            )
          )
        },
      }
    )
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(true)
  }

  const handleDragLeave = () => setDragOver(false)

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files.length > 0) {
      handleFilesSelected(e.dataTransfer.files)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await knowledgeApi.deleteByFilename(deleteTarget.filename)
      setDocs((prev) => prev.filter((d) => d.id !== deleteTarget.id))
    } catch {
      toast.error('删除文档失败')
    }
    setDeleteTarget(null)
  }

  const handleCleanAll = async () => {
    try {
      await knowledgeApi.cleanAll()
      setDocs([])
    } catch {
      toast.error('清空知识库失败')
    }
    setShowClean(false)
  }

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes}B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)}MB`
  }

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  }

  const totalChunks = docs.reduce((sum, doc) => sum + doc.chunk_count, 0)

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('knowledge.title')}</h1>
          <p className="page-subtitle">集中管理文档、切片和可检索知识源</p>
        </div>
        {docs.length > 0 && (
          <button
            onClick={() => setShowClean(true)}
            className="danger-button"
          >
            <Trash2 size={14} />
            {t('knowledge.cleanAll')}
          </button>
        )}
      </div>

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`surface relative grid gap-6 border-2 border-dashed p-6 transition-colors md:grid-cols-[1.4fr_1fr] ${
          dragOver ? 'border-[var(--color-accent)] bg-[var(--color-accent-bg)]' : 'border-[var(--color-border)] hover:border-[var(--color-accent)]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.txt,.md,.doc,.docx,.pptx"
          className="hidden"
          onChange={(e) => e.target.files && handleFilesSelected(e.target.files)}
        />
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[var(--color-accent-soft)] text-[var(--color-accent)]">
            <Upload size={22} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--color-text)]">{t('knowledge.dragDrop')}</p>
            <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{t('knowledge.fileTypes')}</p>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="primary-button mt-5"
            >
              {t('knowledge.upload')}
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="metric-card">
            <p className="text-xs text-[var(--color-text-tertiary)]">文档数</p>
            <p className="mt-1 text-xl font-semibold text-[var(--color-text)]">{docs.length}</p>
          </div>
          <div className="metric-card">
            <p className="text-xs text-[var(--color-text-tertiary)]">切片数</p>
            <p className="mt-1 text-xl font-semibold text-[var(--color-text)]">{totalChunks}</p>
          </div>
        </div>
      </div>

      {uploadFiles.length > 0 && (
        <div className="mt-4 space-y-2">
          {uploadFiles.map((uf, i) => (
            <div key={i} className="surface flex items-center gap-3 px-4 py-3">
              {uf.status === 'success' ? (
                <CheckCircle2 size={16} className="text-[var(--color-success)] shrink-0" />
              ) : uf.status === 'fail' ? (
                <AlertCircle size={16} className="text-[var(--color-danger)] shrink-0" />
              ) : (
                <Loader2 size={16} className="animate-spin text-[var(--color-accent)] shrink-0" />
              )}
              <span className="text-sm text-[var(--color-text)] flex-1 truncate">{uf.file.name}</span>
              <span className="text-xs text-[var(--color-text-tertiary)]">{formatSize(uf.file.size)}</span>
              {uf.status === 'uploading' && (
                <div className="w-24 h-1.5 rounded-full bg-[var(--color-bg-tertiary)] overflow-hidden">
                  <div className="h-full bg-[var(--color-accent)] rounded-full transition-all" style={{ width: `${uf.progress}%` }} />
                </div>
              )}
            </div>
          ))}
          {uploadDone === uploadTotal && uploadDone > 0 && (
            <p className="text-xs text-[var(--color-success)] text-center">{t('knowledge.success')}</p>
          )}
        </div>
      )}

      <div className="mt-8">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--color-text)]">{t('knowledge.title')} ({docs.length})</h2>
          <span className="text-xs text-[var(--color-text-tertiary)]">点击文档查看切片详情</span>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 bg-[var(--color-bg-tertiary)] rounded-lg animate-pulse" />
            ))}
          </div>
        ) : docs.length === 0 ? (
          <EmptyState icon={<FileText size={48} />} message={t('knowledge.empty')} />
        ) : (
          <div className="space-y-2">
            {docs.map((doc) => (
              <div
                key={doc.id}
                onClick={() => setDetailFilename(doc.filename)}
                className="surface-hover flex cursor-pointer items-center justify-between px-4 py-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--color-bg-secondary)] text-[var(--color-text-secondary)]">
                    <FileText size={16} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--color-text)] truncate">{doc.filename}</p>
                    <p className="text-xs text-[var(--color-text-tertiary)]">
                      {doc.chunk_count} chunks · {formatDate(doc.created_at)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={(e) => { e.stopPropagation(); setDeleteTarget(doc) }}
                    className="icon-button hover:text-[var(--color-danger)]"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog open={showClean} onOpenChange={setShowClean} title={t('knowledge.cleanAll')} message={t('knowledge.cleanConfirm')} variant="danger" confirmText={t('knowledge.cleanAll')} onConfirm={handleCleanAll} />
      <ConfirmDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)} title={t('common.confirm')} message={t('knowledge.deleteConfirm')} variant="danger" confirmText={t('note.delete')} onConfirm={handleDelete} />
      <DocumentDetailDrawer filename={detailFilename} onClose={() => setDetailFilename(null)} />
    </div>
  )
}
