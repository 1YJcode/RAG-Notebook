import { Trash2, Download, FolderTree, X, Pin } from 'lucide-react'
import { useTranslation } from 'react-i18next'

interface BatchActionBarProps {
  selectedCount: number
  onDelete: () => void
  onDownload: () => void
  onCategory: () => void
  onPin: () => void
  onCancel: () => void
}

export default function BatchActionBar({
  selectedCount,
  onDelete,
  onDownload,
  onCategory,
  onPin,
  onCancel,
}: BatchActionBarProps) {
  const { t } = useTranslation()

  return (
    <div className="surface sticky top-4 z-20 mb-4 flex items-center gap-3 px-4 py-3">
      <button
        onClick={onCancel}
        className="secondary-button min-h-8 px-3 text-xs"
      >
        <X size={14} />
        {t('note.batch.cancel')}
      </button>

      <div className="flex-1 text-center">
        <span className="text-sm font-semibold text-[var(--color-accent)]">
          {t('note.batch.selected', { count: selectedCount })}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={onPin}
          className="secondary-button min-h-8 px-3 text-xs"
        >
          <Pin size={14} />
          {'置顶'}
        </button>
        <button
          onClick={onCategory}
          className="secondary-button min-h-8 px-3 text-xs"
        >
          <FolderTree size={14} />
          {t('note.category')}
        </button>
        <button
          onClick={onDownload}
          className="secondary-button min-h-8 px-3 text-xs"
        >
          <Download size={14} />
          {t('note.download')}
        </button>
        <button
          onClick={onDelete}
          className="danger-button min-h-8 px-3 text-xs"
        >
          <Trash2 size={14} />
          {t('note.delete')}
        </button>
      </div>
    </div>
  )
}
