import { FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'

interface EmptyStateProps {
  icon?: React.ReactNode
  message?: string
  action?: React.ReactNode
}

export default function EmptyState({ icon, message, action }: EmptyStateProps) {
  const { t } = useTranslation()
  return (
    <div className="surface flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-[var(--color-accent-soft)] text-[var(--color-accent)]">
        {icon || <FileText size={48} />}
      </div>
      <p className="mb-5 max-w-sm text-sm text-[var(--color-text-secondary)]">
        {message || t('note.empty')}
      </p>
      {action}
    </div>
  )
}
