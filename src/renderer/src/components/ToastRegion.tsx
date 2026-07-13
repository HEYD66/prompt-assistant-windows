import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react'
import { IconButton } from './IconButton'

export interface ToastItem {
  id: number
  type: 'success' | 'error' | 'info'
  message: string
}

interface ToastRegionProps {
  toasts: ToastItem[]
  onDismiss: (id: number) => void
}

export function ToastRegion({ toasts, onDismiss }: ToastRegionProps): React.JSX.Element {
  return (
    <div className="toast-region" role="region" aria-label="通知" aria-live="polite">
      {toasts.map((toast) => {
        const Icon = toast.type === 'success' ? CheckCircle2 : toast.type === 'error' ? CircleAlert : Info
        return (
          <div className={`toast toast--${toast.type}`} key={toast.id}>
            <Icon size={17} aria-hidden="true" />
            <span>{toast.message}</span>
            <IconButton label="关闭通知" className="toast__close" onClick={() => onDismiss(toast.id)}>
              <X size={15} />
            </IconButton>
          </div>
        )
      })}
    </div>
  )
}

