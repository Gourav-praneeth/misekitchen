import { useLayoutEffect, useRef, type ReactNode } from 'react'

type ModalProps = {
  label: string
  children: ReactNode
  onDismiss?: () => void
  className?: string
}

// The browser manages inert siblings, focus containment and stacked dialogs.
export default function Modal({ label, children, onDismiss, className = '' }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true })
    return () => dialog.close()
  }, [])

  return <dialog
    ref={ref}
    className={`modal-backdrop ${className}`}
    aria-label={label}
    onCancel={event => {
      // Let the caller decide whether to close (e.g. unsaved edits).
      event.preventDefault()
      event.stopPropagation()
      onDismiss?.()
    }}
    onMouseDown={event => {
      if (event.target === event.currentTarget) onDismiss?.()
    }}
  >{children}</dialog>
}
