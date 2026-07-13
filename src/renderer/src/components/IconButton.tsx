import type { ButtonHTMLAttributes, ReactNode } from 'react'

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  children: ReactNode
  active?: boolean
  variant?: 'plain' | 'danger'
}

export function IconButton({
  label,
  children,
  active = false,
  variant = 'plain',
  className = '',
  ...props
}: IconButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      className={`icon-button ${variant === 'danger' ? 'icon-button--danger' : ''} ${active ? 'is-active' : ''} ${className}`}
      aria-label={label}
      title={label}
      aria-pressed={active || undefined}
      {...props}
    >
      {children}
    </button>
  )
}

