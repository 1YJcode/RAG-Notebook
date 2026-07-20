import { useEffect, useRef } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'

interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  message: string
  confirmText?: string
  cancelText?: string
  variant?: 'default' | 'danger'
  onConfirm: () => void
}

export default function ConfirmDialog({
  open,
  onOpenChange,
  title,
  message,
  confirmText = '确定',
  cancelText = '取消',
  variant = 'default',
  onConfirm,
}: ConfirmDialogProps) {
  const btnRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (open) {
      setTimeout(() => btnRef.current?.focus(), 50)
    }
  }, [open])

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/45 backdrop-blur-[2px] z-[60]" />
        <Dialog.Content className="surface fixed top-1/2 left-1/2 z-[70] w-[400px] max-w-[90vw] -translate-x-1/2 -translate-y-1/2 p-6 shadow-[var(--shadow-popover)]">
          <div className="flex items-center justify-between mb-4">
            <Dialog.Title className="text-base font-semibold text-[var(--color-text)]">
              {title}
            </Dialog.Title>
            <Dialog.Close className="icon-button h-8 w-8">
              <X size={16} />
            </Dialog.Close>
          </div>
          <p className="text-sm text-[var(--color-text-secondary)] mb-6">
            {message}
          </p>
          <div className="flex justify-end gap-3">
            <Dialog.Close className="secondary-button">
              {cancelText}
            </Dialog.Close>
            <button
              ref={btnRef}
              onClick={() => {
                onConfirm()
                onOpenChange(false)
              }}
              className={`primary-button ${
                variant === 'danger'
                  ? 'border-[var(--color-danger)] bg-[var(--color-danger)] hover:border-[var(--color-danger)] hover:bg-[var(--color-danger)]'
                  : ''
              }`}
            >
              {confirmText}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
