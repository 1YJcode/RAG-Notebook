import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  Brain,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  GraduationCap,
  RefreshCw,
  RotateCcw,
  XCircle,
} from 'lucide-react'
import { reviewApi } from '../api/review'
import type { ReviewItem, ReviewQuality, ReviewQuestion } from '../types/api'
import EmptyState from '../components/common/EmptyState'

const qualityOptions: Array<{
  value: ReviewQuality
  label: string
  hint: string
  className: string
}> = [
  {
    value: 'again',
    label: '再来一次',
    hint: '6小时后',
    className: 'border-[var(--color-danger)] text-[var(--color-danger)] hover:bg-[var(--color-danger-bg)]',
  },
  {
    value: 'hard',
    label: '有点难',
    hint: '短间隔',
    className: 'border-[var(--color-warning)] text-[var(--color-warning)] hover:bg-[var(--color-warning-bg)]',
  },
  {
    value: 'good',
    label: '记住了',
    hint: '标准间隔',
    className: 'border-[var(--color-accent)] text-[var(--color-accent)] hover:bg-[var(--color-accent-bg)]',
  },
  {
    value: 'easy',
    label: '很熟',
    hint: '拉长间隔',
    className: 'border-[var(--color-success)] text-[var(--color-success)] hover:bg-[var(--color-success-bg)]',
  },
]

function compactDate(value?: string | null) {
  if (!value) return '首次回顾'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '首次回顾'
  return date.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
}

function cleanPreview(value: string) {
  return value
    .replace(/[#>*`_\-[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export default function DailyReview() {
  const { t } = useTranslation()
  const [items, setItems] = useState<ReviewItem[]>([])
  const [loading, setLoading] = useState(true)
  const [currentIndex, setCurrentIndex] = useState(0)
  const [quizNotes, setQuizNotes] = useState<Record<string, ReviewQuestion>>({})
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null)
  const [showResult, setShowResult] = useState(false)
  const [doneCount, setDoneCount] = useState(0)
  const [completed, setCompleted] = useState(false)
  const [questionLoading, setQuestionLoading] = useState(false)
  const [savingQuality, setSavingQuality] = useState<ReviewQuality | null>(null)

  useEffect(() => {
    reviewApi.today().then((data) => {
      setItems(data.reviews || [])
    }).catch(() => {
      toast.error('加载复习内容失败')
    }).finally(() => setLoading(false))
  }, [])

  const current = items[currentIndex]
  const currentQuestion = current ? quizNotes[current.note_id] : null
  const showQuiz = currentQuestion != null || questionLoading
  const progress = useMemo(() => {
    if (items.length === 0) return 0
    return Math.round((doneCount / items.length) * 100)
  }, [doneCount, items.length])

  const goNext = () => {
    if (currentIndex >= items.length - 1) {
      setCompleted(true)
      return
    }
    setSelectedAnswer(null)
    setShowResult(false)
    setCurrentIndex((i) => i + 1)
  }

  const markWithQuality = async (quality: ReviewQuality) => {
    if (!current || savingQuality) return
    setSavingQuality(quality)
    try {
      const result = await reviewApi.markDone(current.note_id, quality)
      setDoneCount((c) => c + 1)
      toast.success(`下次复习：${result.interval_days} 天后`)
      goNext()
    } catch {
      toast.error('更新复习计划失败')
    } finally {
      setSavingQuality(null)
    }
  }

  const handleStartQuiz = async (noteId: string) => {
    if (quizNotes[noteId]) {
      setSelectedAnswer(null)
      setShowResult(false)
      return
    }
    setQuestionLoading(true)
    try {
      const q = await reviewApi.getQuestion(noteId)
      if (q) {
        setQuizNotes((prev) => ({ ...prev, [noteId]: q }))
      }
    } catch {
      toast.error('获取题目失败')
    } finally {
      setQuestionLoading(false)
    }
  }

  const handleAnswer = (answer: string) => {
    setSelectedAnswer(answer)
    setShowResult(true)
  }

  const handleRegenerate = async () => {
    if (!current) return
    setQuizNotes((prev) => {
      const next = { ...prev }
      delete next[current.note_id]
      return next
    })
    setSelectedAnswer(null)
    setShowResult(false)
    setQuestionLoading(true)
    try {
      const q = await reviewApi.getQuestion(current.note_id)
      if (q) {
        setQuizNotes((prev) => ({ ...prev, [current.note_id]: q }))
      }
    } catch {
      toast.error('重新生成题目失败')
    } finally {
      setQuestionLoading(false)
    }
  }

  const answerQuality: ReviewQuality = selectedAnswer === currentQuestion?.answer ? 'good' : 'again'

  return (
    <div className="page-shell-narrow">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('review.title')}</h1>
          <p className="page-subtitle">
            {items.length > 0 ? `今天有 ${items.length} 条知识需要回炉一下` : '按间隔重复帮你把笔记变成长期记忆'}
          </p>
        </div>
        {!loading && items.length > 0 && (
          <div className="metric-card min-w-[132px] text-right">
            <div className="text-xs text-[var(--color-text-tertiary)]">{t('review.progress')}</div>
            <div className="text-sm font-medium text-[var(--color-text)]">{doneCount}/{items.length} · {progress}%</div>
          </div>
        )}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 bg-[var(--color-bg-tertiary)] rounded-lg animate-pulse" />
          ))}
        </div>
      ) : completed ? (
        <div className="surface p-8 text-center">
          <GraduationCap size={48} className="mx-auto mb-4 text-[var(--color-success)]" />
          <p className="text-base font-medium text-[var(--color-text)] mb-2">{t('review.allDone')}</p>
          <p className="text-sm text-[var(--color-text-tertiary)]">{doneCount}/{items.length} 条已安排下次复习</p>
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={<GraduationCap size={48} />} message={t('review.empty')} />
      ) : (
        <div className="space-y-4">
          <div className="surface p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-[var(--color-text-tertiary)] mb-2">
                  <CalendarClock size={14} />
                  <span>{t('review.today')}</span>
                  <span>第 {(current?.review_count || 0) + 1} 次</span>
                  <span>上次：{compactDate(current?.last_reviewed_at)}</span>
                </div>
                <h2 className="text-lg font-semibold text-[var(--color-text)] break-words">{current?.title}</h2>
              </div>
              <div className="rounded-md border border-[var(--color-border)] px-2.5 py-1 text-xs text-[var(--color-text-secondary)]">
                当前间隔 {current?.interval_days || 1} 天
              </div>
            </div>

            <p className="mb-4 rounded-md bg-[var(--color-bg-secondary)] p-4 text-sm leading-6 text-[var(--color-text-secondary)]">
              {cleanPreview(current?.content_preview || '') || '这条笔记没有可预览内容。'}
            </p>

            <div className="flex flex-wrap gap-2 mb-5">
              {current?.category && (
                <span className="px-2 py-1 text-xs rounded border border-[var(--color-border)] text-[var(--color-text-secondary)]">
                  {current.category}
                </span>
              )}
              {(current?.tags || []).slice(0, 5).map((tag) => (
                <span key={tag} className="px-2 py-1 text-xs rounded bg-[var(--color-bg-tertiary)] text-[var(--color-text-secondary)]">
                  #{tag}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {qualityOptions.map((option) => (
                <button
                  key={option.value}
                  onClick={() => markWithQuality(option.value)}
                  disabled={savingQuality != null}
                  className={`rounded-md border bg-[var(--color-card)] px-3 py-2 text-left text-sm transition-colors disabled:opacity-50 ${option.className}`}
                >
                  <span className="block font-medium">{savingQuality === option.value ? '保存中...' : option.label}</span>
                  <span className="block text-xs opacity-75 mt-0.5">{option.hint}</span>
                </button>
              ))}
            </div>
          </div>

          {!showQuiz ? (
            <button
              onClick={() => current && handleStartQuiz(current.note_id)}
              className="primary-button w-full py-2.5"
            >
              <Brain size={16} />
              生成一道回顾题
              <ChevronRight size={14} />
            </button>
          ) : questionLoading ? (
            <div className="surface p-6 space-y-4">
              <div className="h-4 w-3/4 bg-[var(--color-bg-tertiary)] rounded animate-pulse" />
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-10 bg-[var(--color-bg-tertiary)] rounded animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="surface p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-sm font-medium text-[var(--color-text)]">{currentQuestion?.question}</h3>
                <button
                  onClick={handleRegenerate}
                  disabled={questionLoading}
                    className="icon-button disabled:opacity-50"
                  title={t('review.regenerate')}
                >
                  <RefreshCw size={15} className={questionLoading ? 'animate-spin' : ''} />
                </button>
              </div>

              <div className="space-y-2">
                {(currentQuestion?.choices ?? []).map((opt, i) => {
                  const isSelected = selectedAnswer === opt
                  const isCorrectAnswer = opt === currentQuestion?.answer
                  let className = 'w-full text-left px-4 py-3 rounded-md border text-sm transition-colors '
                  if (!showResult) {
                    className += 'border-[var(--color-border)] hover:border-[var(--color-accent)] cursor-pointer'
                  } else if (isCorrectAnswer) {
                    className += 'border-[var(--color-success)] bg-[var(--color-success-bg)] text-[var(--color-success)]'
                  } else if (isSelected && !isCorrectAnswer) {
                    className += 'border-[var(--color-danger)] bg-[var(--color-danger-bg)] text-[var(--color-danger)]'
                  } else {
                    className += 'border-[var(--color-border)] opacity-55'
                  }
                  return (
                    <button key={opt} className={className} onClick={() => !showResult && handleAnswer(opt)} disabled={showResult}>
                      <span className="text-xs text-[var(--color-text-tertiary)] mr-2">{String.fromCharCode(65 + i)}.</span>
                      {opt}
                      {showResult && isCorrectAnswer && <CheckCircle2 size={14} className="inline ml-2" />}
                      {showResult && isSelected && !isCorrectAnswer && <XCircle size={14} className="inline ml-2" />}
                    </button>
                  )
                })}
              </div>

              {showResult && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className={`px-4 py-2 rounded-md text-sm ${answerQuality === 'good' ? 'bg-[var(--color-success-bg)] text-[var(--color-success)]' : 'bg-[var(--color-danger-bg)] text-[var(--color-danger)]'}`}>
                    {answerQuality === 'good' ? t('review.correct') : t('review.wrong')}
                  </div>
                  <button
                    onClick={() => markWithQuality(answerQuality)}
                    disabled={savingQuality != null}
                    className="primary-button disabled:opacity-50"
                  >
                    {answerQuality === 'good' ? <CheckCircle2 size={15} /> : <RotateCcw size={15} />}
                    {answerQuality === 'good' ? '按记住了安排' : '按再来一次安排'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
