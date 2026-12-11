import type { ReactNode } from 'react'

type Props = { title: string; aside?: string; children: ReactNode }

export const Panel = ({ title, aside, children }: Props) => (
  <section className="rounded-md border border-line bg-surface">
    <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {aside && <span className="text-sm text-ink-2">{aside}</span>}
    </div>
    <div className="p-4">{children}</div>
  </section>
)
