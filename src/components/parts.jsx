import {useId, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {ChevronDown, ChevronLeft, ChevronRight} from 'lucide-react';
import {formatReg} from '@/lib/store';
import {bandTone} from '@/lib/theme';
import {cn} from '@/lib/utils';

// The website's hero texture: a field of small outlined shapes that drift.
export function Glyphs({count = 40, className}) {
  return (
    <span className={cn('f-glyphs', className)} aria-hidden="true">
      {Array.from({length: count}, (_, i) => <span key={i} className={`f-glyph g${i % 4}`} style={{'--g': i}} />)}
    </span>
  );
}

// A tilted, coloured icon sticker that swings in and then floats. Position it with className.
export function Sticker({icon: Icon, bg = 'bg-purple', fg = 'text-white', rotate = 8, delay = 0.15, small, className, children}) {
  return (
    <span className={cn('f-sticker', small && 'is-sm', bg, fg, className)} style={{'--r': `${rotate}deg`, '--delay': `${delay}s`}} aria-hidden="true">
      {Icon ? <Icon /> : children}
    </span>
  );
}

// Full-width colour band that every main screen opens with. Extends under the status bar.
export function Band({tone = 'orange', className, children, glyphs = false}) {
  return (
    <div className={cn('f-band mt-[max(env(safe-area-inset-top),0.75rem)] px-4 pt-3 pb-5', bandTone[tone], className)}>
      {glyphs && <Glyphs />}
      {children}
    </div>
  );
}

export function BackButton({onClick, label = 'Back'}) {
  return (
    <button type="button" onClick={onClick} className="f-btn f-btn-secondary f-btn-sm pl-2.5">
      <ChevronLeft aria-hidden="true" />{label}
    </button>
  );
}

// Page header: a compact colour band with a back button, the title, and anything that belongs with it (plate, icon).
export function PageHeader({onBack, backLabel = 'Back', title, description, tone = 'orange', children}) {
  return (
    <Band tone={tone}>
      {onBack && <div className="flex min-h-12 items-center"><BackButton onClick={onBack} label={backLabel} /></div>}
      <h1 className={cn('f-h1 text-[1.75rem] leading-[1.1] text-balance', onBack ? 'mt-3' : 'mt-2')}>{title}</h1>
      {description && <p className="mt-2 max-w-[36ch] text-[15px] leading-snug font-semibold text-pretty">{description}</p>}
      {children}
    </Band>
  );
}

export function Section({title, action, children, className}) {
  return (
    <section className={cn('mt-7', className)} aria-label={title}>
      <div className="mb-3 flex min-h-10 items-center justify-between gap-3">
        <h2 className="f-eyebrow">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function SectionAction({icon: Icon, children, onClick}) {
  return (
    <button type="button" className="f-btn f-btn-secondary f-btn-sm" onClick={onClick}>
      <Icon aria-hidden="true" />{children}
    </button>
  );
}

export function Plate({reg, size = 'md', className}) {
  const large = size === 'lg';
  return (
    <span className={cn(
      'inline-flex items-stretch overflow-hidden border-ink bg-plate font-plate font-bold text-ink',
      large ? 'h-14 rounded-lg border-[3px] shadow-hard-4' : 'h-9 rounded-md border-[2.5px] shadow-hard-3',
      className,
    )}>
      <span className={cn('flex items-end justify-center border-r-[2.5px] border-ink bg-[#1450a3] font-sans font-bold text-white', large ? 'w-7 pb-1.5 text-[10px]' : 'w-5 pb-1 text-[8px]')} aria-hidden="true">UK</span>
      <span className={cn('flex items-center tracking-[0.08em]', large ? 'px-4 text-[28px]' : 'px-2.5 text-[17px]')}>{formatReg(reg)}</span>
    </span>
  );
}

// An icon in a bordered, coloured tile.
export function IconTile({icon: Icon, bg = 'bg-cream', fg = 'text-ink', size, className}) {
  return (
    <span className={cn('f-tile-ic', size === 'sm' && 'is-sm', size === 'lg' && 'is-lg', bg, fg, className)}>
      <Icon aria-hidden="true" />
    </span>
  );
}

export function Row({icon, iconBg, iconFg, iconSize, title, meta, trailing, onClick}) {
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp type={onClick ? 'button' : undefined} onClick={onClick} className={cn('f-row', onClick && 'f-row-btn')}>
      {icon && <IconTile icon={icon} bg={iconBg} fg={iconFg} size={iconSize} />}
      <span className="min-w-0 flex-1">
        <span className="f-row-title truncate">{title}</span>
        {meta && <span className="f-row-meta truncate">{meta}</span>}
      </span>
      {trailing}
      {onClick && <ChevronRight className="f-chev size-5 shrink-0" aria-hidden="true" />}
    </Comp>
  );
}

export function AddRow({icon: Icon, children, onClick}) {
  return (
    <button type="button" onClick={onClick} className="f-row f-row-btn">
      <span className="f-tile-ic border-dashed bg-paper"><Icon aria-hidden="true" /></span>
      <span className="f-row-title flex-1">{children}</span>
    </button>
  );
}

export function List({children, className}) {
  return <div className={cn('f-list', className)}>{children}</div>;
}

export const selectClass = 'f-input';
export const fieldClass = 'f-input';

export function Field({label, htmlFor, children}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="f-field-label">{label}</label>
      {children}
    </div>
  );
}

// A row that opens to show more. Keeps secondary detail one tap away instead of on screen.
// The summary line says what's inside, so most people never need to open it.
export function Disclosure({icon, iconBg = 'bg-cream', iconFg, title, summary, badge, defaultOpen = false, children, className}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className={cn('mt-3', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(value => !value)}
        className="f-card-sm f-press flex min-h-[60px] w-full items-center gap-3 bg-paper px-3 py-2.5 text-left"
      >
        {icon && <IconTile icon={icon} bg={iconBg} fg={iconFg} size="sm" />}
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[16px] leading-tight font-bold">{title}</span>
          {summary && <span className="mt-0.5 block truncate text-[13px] font-semibold text-ink-soft">{summary}</span>}
        </span>
        {badge}
        <ChevronDown className={cn('size-5 shrink-0 transition-transform duration-300 [transition-timing-function:var(--ease-out)]', open && 'rotate-180')} aria-hidden="true" />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={id}
            initial={{height: 0, opacity: 0}}
            animate={{height: 'auto', opacity: 1}}
            exit={{height: 0, opacity: 0}}
            transition={{duration: 0.3, ease: [0.2, 0.8, 0.2, 1]}}
            className="-mr-2 overflow-hidden pr-2"
          >
            <div className="pt-3 pb-2.5">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
