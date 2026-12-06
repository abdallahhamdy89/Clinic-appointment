import clsx from 'clsx'
import type { HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from 'react'

/** Responsive table: on narrow screens rows stack and each cell shows its data-label */
export function Table({ className, children, ...rest }: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto">
      <table {...rest} className={clsx('w-full border-collapse text-[15px]', className)}>{children}</table>
    </div>
  )
}
export function Th({ className, children, numeric, ...rest }: ThHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean }) {
  return <th {...rest} className={clsx('text-[13px] text-mut font-semibold text-start px-2 py-2 border-b-2 border-line whitespace-nowrap', numeric && 'text-end', className)}>{children}</th>
}
export function Td({ className, children, numeric, ...rest }: TdHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean }) {
  return <td {...rest} className={clsx('px-2 py-2.5 border-b border-line align-middle', numeric && 'text-end tabular', className)}>{children}</td>
}
