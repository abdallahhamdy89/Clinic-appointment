import clsx from 'clsx'
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'

export function Field({ label, hint, error, children, className, span }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; className?: string; span?: boolean }) {
  return (
    <label className={clsx('block text-sm text-mut font-medium', span && 'col-span-full', className)}>
      <span className="block mb-1">{label}</span>
      {children}
      {hint && !error && <span className="block mt-1 text-xs font-normal">{hint}</span>}
      {error && <span className="block mt-1 text-xs font-normal text-acc">{error}</span>}
    </label>
  )
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} className={clsx('ctl text-ink', className)} />
}
export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...rest} className={clsx('ctl text-ink', className)}>{children}</select>
}
export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={clsx('ctl text-ink min-h-[90px]', className)} />
}
export function Checkbox({ label, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return (
    <label className={clsx('inline-flex items-center gap-2 text-sm text-ink cursor-pointer', className)}>
      <input type="checkbox" {...rest} className="size-4.5 accent-[var(--pri)]" />
      {label}
    </label>
  )
}
