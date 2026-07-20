import { useEffect, useState, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Plus, Search, FileText, Tag, CheckSquare, Square, Settings2, Pin } from 'lucide-react'
import { notesApi } from '../api/notes'
import type { Note, NoteListResponse } from '../types/api'
import EmptyState from '../components/common/EmptyState'
import TagBadge from '../components/common/TagBadge'
import ConfirmDialog from '../components/common/ConfirmDialog'
import BatchActionBar from '../components/note/BatchActionBar'
import CategoryManageDialog from '../components/note/CategoryManageDialog'

const PREDEFINED_CATEGORIES = [
  { label: '全部', value: '' },
  { label: '工作', value: 'work' },
  { label: '学习', value: 'study' },
  { label: '生活', value: 'life' },
  { label: '技术', value: 'project' },
  { label: '其他', value: 'other' },
]

const CATEGORY_LABEL_MAP: Record<string, string> = {
  work: '工作',
  study: '学习',
  life: '生活',
  project: '技术',
  other: '其他',
}

const PREDEFINED_VALUES = new Set(['work', 'study', 'life', 'project', 'other'])

const CATEGORY_ORDER_KEY = 'note_category_order'

function getSavedOrder(): string[] {
  try {
    const raw = localStorage.getItem(CATEGORY_ORDER_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function buildCategoryList(customCategories: string[]) {
  const list = PREDEFINED_CATEGORIES.slice()
  for (const cat of customCategories) {
    if (!PREDEFINED_VALUES.has(cat)) {
      list.push({ label: cat, value: cat })
    }
  }

  const order = getSavedOrder()
  if (order.length === 0) return list

  const orderIndex = new Map(order.map((v, i) => [v, i]))
  return list.sort((a, b) => {
    if (a.value === '') return -1
    if (b.value === '') return 1
    const ai = orderIndex.get(a.value)
    const bi = orderIndex.get(b.value)
    if (ai !== undefined && bi !== undefined) return ai - bi
    if (ai !== undefined) return -1
    if (bi !== undefined) return 1
    return 0
  })
}

export default function NoteList() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [notes, setNotes] = useState<Note[]>([])
  const [page, setPage] = useState(1)
  const [category, setCategory] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const sentinelRef = useRef<HTMLDivElement>(null)

  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pressStartPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const enteredViaLongPress = useRef(false)
  const pointerMoved = useRef(false)

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [categoryModalOpen, setCategoryModalOpen] = useState(false)
  const [customCategory, setCustomCategory] = useState('')
  const [allCategories, setAllCategories] = useState(PREDEFINED_CATEGORIES)
  const [manageOpen, setManageOpen] = useState(false)
  const [extraCategories, setExtraCategories] = useState<string[]>([])
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({})

  const loadNotes = useCallback(async (pageNum: number, reset = false) => {
    setLoading(true)
    try {
      let result: { data?: NoteListResponse; message?: string }
      if (searchQuery) {
        result = await notesApi.search(searchQuery)
      } else {
        result = await notesApi.list({
          page: pageNum,
          page_size: 20,
          category: category || undefined,
        })
      }
      const items = (result.data?.notes || []) as Note[]
      const totalCount = result.data?.total_count || 0
      if (reset) {
        setNotes(items)
      } else {
        setNotes((prev) => [...prev, ...items])
      }
      setHasMore(pageNum * 20 < totalCount)
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }, [category, searchQuery])

  const refreshCategories = useCallback(async (extra: string[] = []) => {
    try {
      const res = await notesApi.stats()
      const statsCats = res.data?.categories ?? []
      const counts: Record<string, number> = {}
      for (const c of statsCats) {
        counts[c.category] = c.count
      }
      setCategoryCounts(counts)
      const all = [...new Set([...statsCats.map((c) => c.category), ...extra])]
      setAllCategories(buildCategoryList(all))
    } catch {
      setAllCategories(buildCategoryList(extra))
    }
  }, [])

  useEffect(() => {
    setPage(1)
    loadNotes(1, true)
  }, [category, searchQuery])

  useEffect(() => {
    refreshCategories(extraCategories)
  }, [extraCategories])

  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && hasMore && !loading && page > 1) {
          loadNotes(page)
        }
      },
      { threshold: 0.1 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasMore, loading, page])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setPage(1)
    loadNotes(1, true)
  }

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr)
    return d.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
  }

  const handlePin = async (e: React.MouseEvent, noteId: string) => {
    e.stopPropagation()
    try {
      await notesApi.pin(noteId)
      setNotes((prev) => {
        const updated = prev.map((n) =>
          n.id === noteId ? { ...n, is_pinned: !n.is_pinned } : n
        )
        updated.sort((a, b) => {
          if (a.is_pinned && !b.is_pinned) return -1
          if (!a.is_pinned && b.is_pinned) return 1
          return 0
        })
        return updated
      })
    } catch {
      // ignore
    }
  }

  const clearLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = undefined
    }
  }

  const handlePointerDown = (noteId: string, e: React.PointerEvent) => {
    pressStartPos.current = { x: e.clientX, y: e.clientY }
    enteredViaLongPress.current = false
    pointerMoved.current = false
    clearLongPress()
    longPressTimer.current = setTimeout(() => {
      longPressTimer.current = undefined
      if (!selectMode) {
        enteredViaLongPress.current = true
        setSelectMode(true)
        setSelectedIds(new Set([noteId]))
      }
    }, 500)
  }

  const handlePointerUp = (noteId: string) => {
    const timerWasSet = longPressTimer.current !== undefined
    const wasLongPress = enteredViaLongPress.current
    enteredViaLongPress.current = false
    clearLongPress()

    if (wasLongPress || pointerMoved.current) {
      return
    }
    if (selectMode) {
      toggleNoteSelection(noteId)
    } else if (timerWasSet) {
      navigate(`/notes/${noteId}`)
    }
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!longPressTimer.current) return
    const dx = e.clientX - pressStartPos.current.x
    const dy = e.clientY - pressStartPos.current.y
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      pointerMoved.current = true
      clearLongPress()
    }
  }

  const toggleNoteSelection = (noteId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(noteId)) {
        next.delete(noteId)
        if (next.size === 0) {
          setSelectMode(false)
        }
      } else {
        next.add(noteId)
      }
      return next
    })
  }

  const exitSelectMode = () => {
    setSelectMode(false)
    setSelectedIds(new Set())
  }

  const handleBatchPin = async () => {
    const selectedNotes = notes.filter((n) => selectedIds.has(n.id))
    const allPinned = selectedNotes.every((n) => n.is_pinned)
    const newPinned = !allPinned
    try {
      await notesApi.batchPin(Array.from(selectedIds), newPinned)
      setNotes((prev) => {
        const updated = prev.map((n) =>
          selectedIds.has(n.id) ? { ...n, is_pinned: newPinned } : n
        )
        updated.sort((a, b) => {
          if (a.is_pinned && !b.is_pinned) return -1
          if (!a.is_pinned && b.is_pinned) return 1
          return 0
        })
        return updated
      })
      exitSelectMode()
    } catch {
      // ignore
    }
  }

  const handleBatchDelete = async () => {
    try {
      await notesApi.batchDelete(Array.from(selectedIds))
      exitSelectMode()
      setPage(1)
      refreshCategories()
      loadNotes(1, true)
    } catch {
      // ignore
    }
  }

  const handleBatchDownload = async () => {
    try {
      const blob = await notesApi.batchDownload(Array.from(selectedIds))
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `notes_${new Date().toISOString().slice(0, 10)}.zip`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      exitSelectMode()
    } catch {
      // ignore
    }
  }

  const handleBatchCategory = async (cat: string) => {
    try {
      await notesApi.batchUpdateCategory(Array.from(selectedIds), cat)
      setCategoryModalOpen(false)
      setCustomCategory('')
      exitSelectMode()
      setPage(1)
      refreshCategories()
      loadNotes(1, true)
    } catch {
      // ignore
    }
  }

  const pinnedCount = notes.filter((note) => note.is_pinned).length
  const currentCategoryLabel = allCategories.find((cat) => cat.value === category)?.label || '全部'

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {selectMode ? t('note.batch.selected', { count: selectedIds.size }) : t('note.title')}
          </h1>
          <p className="page-subtitle">
            {selectMode ? t('note.batch.selectHint') : `当前筛选：${currentCategoryLabel} · 已加载 ${notes.length} 条笔记`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!selectMode && (
            <button
              onClick={() => navigate('/notes/new')}
              className="primary-button"
            >
              <Plus size={16} />
              {t('note.newNote')}
            </button>
          )}
          {selectMode && (
            <button
              onClick={exitSelectMode}
              className="secondary-button"
            >
              {t('note.batch.cancel')}
            </button>
          )}
        </div>
      </div>

      {!selectMode && (
        <div className="surface mb-5 p-4">
          <div className="grid gap-3 md:grid-cols-[1fr_auto]">
            <form onSubmit={handleSearch} className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-placeholder)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('note.search')}
                className="control-input h-10 pl-9 pr-4"
              />
            </form>
            <button
              onClick={() => setManageOpen(true)}
              className="secondary-button h-10 shrink-0"
            >
              <Settings2 size={14} />
              管理分类
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {allCategories.map((cat) => (
              <button
                key={cat.value}
                onClick={() => setCategory(cat.value)}
                className={`chip ${category === cat.value ? 'chip-active' : ''}`}
              >
                {cat.label}
                {cat.value && categoryCounts[cat.value] ? (
                  <span className="text-[10px] opacity-70">{categoryCounts[cat.value]}</span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      )}

      {!selectMode && notes.length > 0 && (
        <div className="mb-5 grid gap-3 md:grid-cols-3">
          <div className="metric-card">
            <p className="text-xs text-[var(--color-text-tertiary)]">已加载笔记</p>
            <p className="mt-1 text-xl font-semibold text-[var(--color-text)]">{notes.length}</p>
          </div>
          <div className="metric-card">
            <p className="text-xs text-[var(--color-text-tertiary)]">置顶内容</p>
            <p className="mt-1 text-xl font-semibold text-[var(--color-text)]">{pinnedCount}</p>
          </div>
          <div className="metric-card">
            <p className="text-xs text-[var(--color-text-tertiary)]">分类数量</p>
            <p className="mt-1 text-xl font-semibold text-[var(--color-text)]">{Math.max(allCategories.length - 1, 0)}</p>
          </div>
        </div>
      )}

      {selectMode && selectedIds.size > 0 && (
        <BatchActionBar
          selectedCount={selectedIds.size}
          onDelete={() => setDeleteConfirmOpen(true)}
          onDownload={handleBatchDownload}
          onCategory={() => setCategoryModalOpen(true)}
          onPin={handleBatchPin}
          onCancel={exitSelectMode}
        />
      )}

      {notes.length === 0 && !loading ? (
        <EmptyState
          icon={<FileText size={48} />}
          message={t('note.empty')}
          action={
            <button onClick={() => navigate('/notes/new')} className="primary-button">
              {t('note.newNote')}
            </button>
          }
        />
      ) : (
        <div className="grid gap-3">
          {notes.map((note) => {
            const isSelected = selectedIds.has(note.id)
            return (
              <div
                key={note.id}
                onPointerDown={(e) => handlePointerDown(note.id, e)}
                onPointerUp={() => handlePointerUp(note.id)}
                onPointerMove={handlePointerMove}
                onPointerLeave={clearLongPress}
                className={`surface-hover cursor-pointer px-5 py-4 ${
                  isSelected
                    ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent-bg)]'
                    : ''
                }`}
              >
                <div className="flex items-start gap-4">
                  {selectMode && (
                    <div className="mt-0.5 text-[var(--color-accent)] shrink-0">
                      {isSelected ? <CheckSquare size={18} /> : <Square size={18} className="text-[var(--color-text-tertiary)]" />}
                    </div>
                  )}
                  {!selectMode && (
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--color-accent-soft)] text-[var(--color-accent)]">
                      <FileText size={17} />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="mb-1 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <h3 className="truncate text-[15px] font-semibold text-[var(--color-text)]">{note.title || '无标题'}</h3>
                        <p className="mt-0.5 text-xs text-[var(--color-text-tertiary)]">{formatDate(note.created_at)}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={(e) => handlePin(e, note.id)}
                          onPointerDown={(e) => e.stopPropagation()}
                          onPointerUp={(e) => e.stopPropagation()}
                          className="icon-button h-8 w-8"
                          title={note.is_pinned ? '取消置顶' : '置顶'}
                        >
                          <Pin
                            size={14}
                            className={note.is_pinned ? 'text-[var(--color-accent)] fill-[var(--color-accent)]' : 'text-[var(--color-text-tertiary)]'}
                          />
                        </button>
                      </div>
                    </div>
                    <p className="mb-3 line-clamp-2 text-sm leading-6 text-[var(--color-text-secondary)]">{note.content?.slice(0, 200) || '暂无内容预览'}</p>
                    <div className="flex items-center gap-2 flex-wrap">
                      {note.tags?.map((tag: string) => (
                        <TagBadge key={tag} tag={tag} />
                      ))}
                      {note.category && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-border)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-text-tertiary)]">
                          <Tag size={10} />
                          {CATEGORY_LABEL_MAP[note.category] || note.category}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div ref={sentinelRef} className="h-4" />
      {loading && (
        <div className="flex justify-center py-4">
          <div className="w-5 h-5 border-2 border-[var(--color-border)] border-t-[var(--color-accent)] rounded-full animate-spin" />
        </div>
      )}

      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        title={t('note.delete')}
        message={t('note.batch.deleteConfirm', { count: selectedIds.size })}
        variant="danger"
        onConfirm={handleBatchDelete}
      />

      <CategoryModal
        open={categoryModalOpen}
        onOpenChange={(open) => {
          setCategoryModalOpen(open)
          if (!open) setCustomCategory('')
        }}
        categories={allCategories.filter((c) => c.value !== '')}
        customCategory={customCategory}
        onCustomCategoryChange={setCustomCategory}
        onSelect={handleBatchCategory}
        t={t}
      />

      <CategoryManageDialog
        open={manageOpen}
        onOpenChange={setManageOpen}
        categories={allCategories.filter((c) => c.value !== '').map((c) => ({
          category: c.value,
          count: categoryCounts[c.value] ?? 0,
        }))}
        onRefresh={() => refreshCategories(extraCategories)}
        onCreateCategory={(name) => setExtraCategories((prev) => [...prev, name])}
      />
    </div>
  )
}

function CategoryModal({
  open,
  onOpenChange,
  categories,
  customCategory,
  onCustomCategoryChange,
  onSelect,
  t,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: { label: string; value: string }[]
  customCategory: string
  onCustomCategoryChange: (v: string) => void
  onSelect: (cat: string) => void
  t: (key: string, opts?: Record<string, unknown>) => string
}) {
  return open ? (
    <>
      <div className="fixed inset-0 bg-black/45 backdrop-blur-[2px] z-50" onClick={() => onOpenChange(false)} />
      <div className="surface fixed top-1/2 left-1/2 z-50 w-[400px] max-w-[90vw] -translate-x-1/2 -translate-y-1/2 p-6 shadow-[var(--shadow-popover)]">
        <h3 className="text-base font-semibold text-[var(--color-text)] mb-4">{t('note.batch.categoryTitle')}</h3>
        <div className="flex flex-wrap gap-2 mb-4">
          {categories.map((cat) => (
            <button
              key={cat.value}
              onClick={() => onSelect(cat.value)}
              className="chip"
            >
              {cat.label}
            </button>
          ))}
        </div>
        <div className="border-t border-[var(--color-border)] pt-4">
          <p className="text-xs text-[var(--color-text-tertiary)] mb-2">{t('note.batch.categoryCustom')}</p>
          <div className="flex gap-2">
            <input
              type="text"
              value={customCategory}
              onChange={(e) => onCustomCategoryChange(e.target.value)}
              placeholder={t('note.batch.categoryCustomPlaceholder')}
              className="control-input flex-1 px-3 py-1.5"
            />
            <button
              onClick={() => { if (customCategory.trim()) onSelect(customCategory.trim()) }}
              disabled={!customCategory.trim()}
              className="primary-button min-h-8 disabled:opacity-40"
            >
              {t('common.confirm')}
            </button>
          </div>
        </div>
      </div>
    </>
  ) : null
}
