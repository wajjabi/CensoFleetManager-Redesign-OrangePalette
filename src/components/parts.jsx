import {ChevronLeft, ChevronRight} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Label} from '@/components/ui/label';
import {formatReg} from '@/lib/store';
import {cn} from '@/lib/utils';

export function PageHeader({onBack, backLabel = 'Back', title, description, children}) {
  return (
    <div>
      <div className="flex h-14 items-center">
        <Button type="button" variant="ghost" className="-ml-3 h-11 rounded-full px-3 text-muted-foreground hover:text-foreground" onClick={onBack}>
          <ChevronLeft className="size-5" aria-hidden="true" />{backLabel}
        </Button>
      </div>
      {children}
      <h1 className="mt-6 text-[2rem] leading-[1.12] font-semibold tracking-[-0.03em] text-balance">{title}</h1>
      {description && <p className="mt-3 text-[15px] leading-relaxed text-pretty text-muted-foreground">{description}</p>}
    </div>
  );
}

export function Section({title, action, children}) {
  return (
    <section className="mt-9" aria-label={title}>
      <div className="mb-3 flex min-h-11 items-center justify-between">
        <h2 className="text-[13px] font-medium tracking-wide text-muted-foreground uppercase">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function SectionAction({icon: Icon, children, onClick}) {
  return (
    <Button type="button" variant="ghost" size="sm" className="-mr-2 h-11 rounded-full px-3 text-[13px] text-muted-foreground hover:text-foreground" onClick={onClick}>
      <Icon className="size-4" aria-hidden="true" />{children}
    </Button>
  );
}

export function Plate({reg, className}) {
  return (
    <span className={cn('inline-flex h-8 items-stretch overflow-hidden rounded-md bg-plate font-bold text-neutral-950 ring-1 ring-black/20', className)}>
      <span className="flex w-4 items-end justify-center bg-[#1d4fa0] pb-0.5 text-[6px] text-white" aria-hidden="true">UK</span>
      <span className="flex items-center px-2.5 text-[15px] tracking-[0.1em]">{formatReg(reg)}</span>
    </span>
  );
}

export function Row({icon: Icon, title, meta, trailing, onClick, tone}) {
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3.5 px-4 py-3.5 text-left',
        onClick && 'cursor-pointer transition-colors duration-200 hover:bg-white/[0.03] focus-visible:bg-white/[0.04] focus-visible:outline-none active:bg-white/[0.05]',
      )}
    >
      <span className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary',
        tone === 'urgent' && 'bg-destructive/15 text-destructive',
        tone === 'soon' && 'bg-amber-400/15 text-amber-300',
      )}>
        <Icon className="size-[18px]" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium">{title}</span>
        {meta && <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{meta}</span>}
      </span>
      {trailing}
      {onClick && <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />}
    </Comp>
  );
}

export function AddRow({icon: Icon, children, onClick}) {
  return (
    <button type="button" onClick={onClick} className="flex w-full cursor-pointer items-center gap-3.5 px-4 py-3.5 text-left text-[15px] font-medium transition-colors duration-200 hover:bg-white/[0.03] focus-visible:bg-white/[0.04] focus-visible:outline-none">
      <span className="flex size-10 items-center justify-center rounded-full border border-dashed border-white/20"><Icon className="size-[18px]" aria-hidden="true" /></span>
      {children}
    </button>
  );
}

export function List({children}) {
  return <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">{children}</div>;
}

export const selectClass = 'h-14 w-full cursor-pointer appearance-none rounded-xl border border-input bg-card bg-[url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20width%3D%2216%22%20height%3D%2216%22%20fill%3D%22none%22%20stroke%3D%22%23a1a1aa%22%20stroke-width%3D%222%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20d%3D%22m6%209%206%206%206-6%22/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_1rem_center] bg-no-repeat px-4 pr-11 text-base outline-none transition-[box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50';
export const fieldClass = 'h-14 rounded-xl border-input bg-card px-4 text-base shadow-none md:text-base dark:bg-card';

export function Field({label, htmlFor, children}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={htmlFor} className="text-[13px] font-medium text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
