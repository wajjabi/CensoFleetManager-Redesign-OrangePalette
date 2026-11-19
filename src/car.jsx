import {useEffect, useRef, useState} from 'react';
import {Camera, Check, FileImage, FileText, FolderOpen, Plus, Trash2, Upload} from 'lucide-react';
import {Badge} from '@/components/ui/badge';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {AddRow, Field, List, PageHeader, Plate, Row, Section, SectionAction, fieldClass, selectClass} from '@/components/parts';
import {PrimaryButton} from '@/flow';
import {categories, categoryOf, documentTypes, groups, itemTitle, repeatOptions} from '@/lib/categories';
import {loadFile} from '@/lib/files';
import {addMonths, dateIn, daysUntil, displayDate, formatMoney, formatReg, relativeDays} from '@/lib/store';
import {cn} from '@/lib/utils';

const shortRepeat = months => ({1: 'monthly', 12: 'yearly'}[months] || `every ${months} months`);
export const toneFor = due => {
  const days = daysUntil(due);
  return days === null ? undefined : days < 0 ? 'urgent' : days <= 14 ? 'soon' : undefined;
};
const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');
export const activeItems = account => account.reminders.map((item, index) => ({...item, index})).filter(item => !item.done).sort(byDue);
export const monthlyTotal = items => items.filter(item => Number(item.repeat) === 1 && item.amount).reduce((sum, item) => sum + Number(item.amount), 0);

export function ItemRow({item, account, showCar, onOpen}) {
  const category = categoryOf(item.category);
  const tone = toneFor(item.due);
  const bits = [
    showCar && formatReg(account.cars[item.car]?.reg || ''),
    category.notice ? `${item.nextAction || 'Review notice'} by ${displayDate(item.due)}` : displayDate(item.due),
    formatMoney(item.amount),
    Number(item.repeat) > 0 && shortRepeat(Number(item.repeat)),
  ].filter(Boolean);
  return (
    <Row
      icon={category.icon}
      tone={tone}
      title={itemTitle(item)}
      meta={bits.join(' · ')}
      trailing={(
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className={cn('text-[13px] tabular-nums', tone === 'urgent' ? 'font-medium text-destructive' : tone === 'soon' ? 'text-amber-300' : 'text-muted-foreground')}>{relativeDays(item.due)}</span>
          {item.source?.startsWith('demo') && <Badge variant="secondary" className="text-[10px]">Sample</Badge>}
        </span>
      )}
      onClick={() => onOpen(item)}
    />
  );
}

function Stat({label, value, tone}) {
  return (
    <div className="rounded-2xl border border-border bg-card px-3.5 py-3">
      <div className={cn('text-[1.375rem] leading-tight font-semibold tabular-nums', tone === 'urgent' && 'text-destructive', tone === 'soon' && 'text-amber-300')}>{value}</div>
      <div className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{label}</div>
    </div>
  );
}

function Chips({items, onPick}) {
  if (!items.length) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {items.map(category => (
        <button
          key={category.id}
          type="button"
          onClick={() => onPick(category.id)}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[13px] text-muted-foreground transition-colors duration-200 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:outline-none"
        >
          <Plus className="size-3.5" aria-hidden="true" />{category.label}
        </button>
      ))}
    </div>
  );
}

export function CarPage({account, carIndex, go, openItem, newItem, openDocs}) {
  const car = account.cars[carIndex];
  const items = activeItems(account).filter(item => item.car === carIndex);
  const done = account.reminders.map((item, index) => ({...item, index}))
    .filter(item => item.car === carIndex && item.done).slice(-5).reverse();
  const docs = (account.documents || []).filter(doc => doc.car === carIndex);
  const overdue = items.filter(item => daysUntil(item.due) < 0).length;
  const soon = items.filter(item => { const days = daysUntil(item.due); return days !== null && days >= 0 && days <= 30; }).length;
  const monthly = monthlyTotal(items);
  const tracked = new Set(items.map(item => item.category));

  if (!car) return null;
  return (
    <>
      <PageHeader onBack={() => go('dashboard')} backLabel="Home" title="Everything for this car">
        <Plate reg={car.reg} className="mt-4 h-11 [&>span:last-child]:px-3.5 [&>span:last-child]:text-[22px]" />
      </PageHeader>

      <div className="mt-6 grid grid-cols-3 gap-2.5">
        <Stat label="Overdue" value={overdue} tone={overdue ? 'urgent' : undefined} />
        <Stat label="Due in 30 days" value={soon} tone={soon ? 'soon' : undefined} />
        <Stat label="Monthly payments" value={formatMoney(monthly) || '£0'} />
      </div>

      {groups.filter(group => group.id !== 'other' || items.some(item => categoryOf(item.category).group === 'other')).map(group => {
        const groupItems = items.filter(item => categoryOf(item.category).group === group.id);
        const missing = categories.filter(category => category.group === group.id && !category.custom && !tracked.has(category.id)
          && (group.id !== 'fines' || !category.notice));
        return (
          <Section key={group.id} title={group.label} action={<SectionAction icon={Plus} onClick={() => newItem({car: carIndex, group: group.id})}>Add</SectionAction>}>
            {(groupItems.length > 0 || group.id === 'fines') && (
              <List>
                {groupItems.map(item => <ItemRow key={item.index} item={item} account={account} onOpen={openItem} />)}
                {group.id === 'fines' && <AddRow icon={Camera} onClick={() => go('scan')}>Scan a ticket or notice</AddRow>}
              </List>
            )}
            {!groupItems.length && group.id !== 'fines' && <p className="text-[15px] text-muted-foreground">Nothing tracked yet.</p>}
            <Chips items={missing} onPick={category => newItem({car: carIndex, category})} />
          </Section>
        );
      })}

      <Section title="Something else?">
        <List>
          <AddRow icon={Plus} onClick={() => newItem({car: carIndex, category: 'Other'})}>Add your own reminder</AddRow>
        </List>
      </Section>

      <Section title="Documents" action={docs.length > 0 && <SectionAction icon={FolderOpen} onClick={() => openDocs(carIndex)}>View all</SectionAction>}>
        <List>
          {docs.slice(-3).reverse().map(doc => (
            <Row key={doc.id} icon={doc.mime?.startsWith('image/') ? FileImage : FileText} title={doc.type} meta={`${doc.name} · ${displayDate(doc.added)}`} onClick={() => openDocs(carIndex, doc.id)} />
          ))}
          <AddRow icon={Upload} onClick={() => openDocs(carIndex)}>{docs.length ? 'Add a document' : 'Store V5C, insurance, MOT and more'}</AddRow>
        </List>
      </Section>

      {done.length > 0 && (
        <Section title="Recently completed">
          <List>
            {done.map(item => (
              <Row key={item.index} icon={Check} title={itemTitle(item)} meta={`Done ${displayDate(item.lastDone || item.due)}`} onClick={() => openItem(item)} />
            ))}
          </List>
        </Section>
      )}
    </>
  );
}

const dateLabel = category => category.notice ? 'Deadline on the notice'
  : category.group === 'payments' ? 'Next payment date'
    : category.group === 'legal' ? 'Expiry or renewal date' : 'Next due date';
const detailLabel = category => category.notice ? 'Notice reference (optional)'
  : category.id === 'Parking permit' ? 'Permit number or zone (optional)'
    : category.group === 'payments' ? 'Provider or agreement number (optional)' : 'Notes (optional)';

export function ItemEditor({account, item, photo, onBack, onSave, onDone, onDelete}) {
  const existing = item.index !== undefined;
  const [categoryId, setCategoryId] = useState(item.category);
  const [repeat, setRepeat] = useState(Number(item.repeat ?? categoryOf(item.category).repeat ?? 0));
  const [dueError, setDueError] = useState('');
  const category = categoryOf(categoryId);

  function changeCategory(id) {
    setCategoryId(id);
    if (!existing) setRepeat(categoryOf(id).repeat ?? 0);
  }
  function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (!values.due) {
      setDueError(category.notice ? 'Enter the deadline shown on the notice.' : 'Enter a date so Fleet can remind you.');
      event.currentTarget.elements.due.focus();
      return;
    }
    onSave({...values, car: Number(values.car), repeat: category.notice ? 0 : repeat, amount: values.amount ?? ''});
  }

  const nextDue = repeat > 0 && item.due ? addMonths(item.due, repeat) : '';
  return (
    <>
      <PageHeader
        onBack={onBack}
        title={existing ? itemTitle(item) : category.notice ? 'Review notice' : 'Add a reminder'}
        description={item.done ? `Completed ${displayDate(item.lastDone || item.due)}.`
          : item.source === 'demo-notice' ? 'Check the sample details before saving.'
            : category.notice ? 'Copy the deadline from the notice. Fleet will set up the reminder.'
              : 'Fleet reminds you before it’s due. Repeating items roll forward when you mark them done.'}
      />
      {photo && <img className="mt-6 max-h-64 w-full rounded-2xl border border-border bg-card object-contain" src={photo} alt="Photo of the notice" />}
      <form className="mt-8 grid gap-5" onSubmit={submit} noValidate>
        <Field label="What is it?" htmlFor="category">
          <select id="category" name="category" value={categoryId} onChange={event => changeCategory(event.target.value)} className={selectClass}>
            {groups.map(group => (
              <optgroup key={group.id} label={group.label}>
                {categories.filter(option => option.group === group.id).map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
              </optgroup>
            ))}
          </select>
        </Field>
        {category.custom && (
          <Field label="Name" htmlFor="title">
            <Input id="title" name="title" defaultValue={item.title} maxLength={60} placeholder="For example, dashcam subscription" className={fieldClass} />
          </Field>
        )}
        <Field label="Vehicle" htmlFor="car">
          <select id="car" name="car" defaultValue={item.car} className={selectClass}>
            {account.cars.map((car, i) => <option key={car.reg} value={i}>{formatReg(car.reg)}</option>)}
          </select>
        </Field>
        <Field label={dateLabel(category)} htmlFor="due">
          <Input
            id="due"
            type="date"
            name="due"
            defaultValue={item.due}
            onChange={() => setDueError('')}
            aria-invalid={Boolean(dueError)}
            aria-describedby={dueError ? 'due-error' : undefined}
            className={cn(fieldClass, '[color-scheme:dark]')}
          />
          {dueError && <p id="due-error" role="alert" className="text-sm text-destructive">{dueError}</p>}
        </Field>
        {!category.notice && (
          <Field label="Repeats" htmlFor="repeat">
            <select id="repeat" value={repeat} onChange={event => setRepeat(Number(event.target.value))} className={selectClass}>
              {repeatOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </Field>
        )}
        {(category.amount || category.notice) && (
          <Field label={category.group === 'payments' ? 'Amount each time (£)' : 'Amount (£, optional)'} htmlFor="amount">
            <Input id="amount" name="amount" type="number" inputMode="decimal" min="0" step="0.01" defaultValue={item.amount} placeholder="0.00" className={fieldClass} />
          </Field>
        )}
        <Field label={detailLabel(category)} htmlFor="detail">
          <Input id="detail" name="detail" defaultValue={item.detail} maxLength={120} autoComplete="off" spellCheck={false} className={fieldClass} />
        </Field>
        {category.notice && (
          <Field label="Next action" htmlFor="nextAction">
            <select id="nextAction" name="nextAction" defaultValue={item.nextAction ?? ''} className={selectClass}>
              <option value="">Review notice</option><option>Pay</option><option>Challenge</option>
              <option>Respond to notice</option><option>Pay fixed penalty</option><option>Other</option>
            </select>
          </Field>
        )}
        <div className="mt-3 grid gap-3">
          <PrimaryButton type="submit"><span className="font-semibold">{existing ? 'Save changes' : category.notice ? 'Confirm notice' : 'Save reminder'}</span></PrimaryButton>
          {existing && !item.done && (
            <Button type="button" variant="outline" className="h-14 rounded-[13px] text-[15px] font-medium" onClick={() => onDone(item.index)}>
              <Check className="size-4" aria-hidden="true" />
              {categoryOf(item.category).action || 'Mark done'}{nextDue ? ` · next ${displayDate(nextDue)}` : ''}
            </Button>
          )}
          {existing && (
            <Button
              type="button"
              variant="ghost"
              className="h-12 rounded-[13px] text-[15px] text-destructive hover:text-destructive"
              onClick={() => { if (window.confirm('Delete this reminder?')) onDelete(item.index); }}
            >
              <Trash2 className="size-4" aria-hidden="true" />Delete
            </Button>
          )}
        </div>
      </form>
    </>
  );
}

export function Documents({account, carIndex, focus, go, onAdd, onDelete}) {
  const car = account.cars[carIndex];
  const docs = (account.documents || []).filter(doc => doc.car === carIndex).slice().reverse();
  const [type, setType] = useState(documentTypes[0]);
  const [viewing, setViewing] = useState(null);
  const [error, setError] = useState('');
  const viewerRef = useRef(null);

  useEffect(() => {
    if (focus) view(docs.find(doc => doc.id === focus));
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (viewing?.url) URL.revokeObjectURL(viewing.url); }, [viewing]);

  async function view(doc) {
    if (!doc) return;
    try {
      const blob = await loadFile(doc.id);
      if (!blob) { setError('This file isn’t on this device any more.'); return; }
      setError('');
      setViewing({doc, url: URL.createObjectURL(blob)});
      requestAnimationFrame(() => viewerRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'}));
    } catch {
      setError('Couldn’t open the file. Storage may be unavailable.');
    }
  }

  return (
    <>
      <PageHeader onBack={() => go('car')} backLabel={formatReg(car?.reg || '')} title="Documents" description="Keep your V5C, insurance, MOT certificates, permits and receipts with the car. Files stay on this device." />

      <div className="mt-8 grid gap-3">
        <Field label="Document type" htmlFor="docType">
          <select id="docType" value={type} onChange={event => setType(event.target.value)} className={selectClass}>
            {documentTypes.map(option => <option key={option}>{option}</option>)}
          </select>
        </Field>
        <label className="flex h-14 cursor-pointer items-center justify-center gap-2 rounded-[13px] border border-dashed border-white/20 bg-card text-[15px] font-medium transition-colors duration-200 hover:border-white/35 focus-within:ring-[3px] focus-within:ring-ring/60">
          <Upload className="size-4" aria-hidden="true" />Take a photo or choose a file
          <input
            type="file"
            accept="image/*,application/pdf"
            className="sr-only"
            onChange={async event => {
              const file = event.target.files[0];
              event.target.value = '';
              if (!file) return;
              setError(await onAdd({car: carIndex, type, file}) ? '' : 'Couldn’t save the file. Storage may be full or unavailable.');
            }}
          />
        </label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>

      {viewing && (
        <div ref={viewerRef} className="mt-8 scroll-mt-4 overflow-hidden rounded-2xl border border-border bg-card">
          {viewing.doc.mime?.startsWith('image/')
            ? <img src={viewing.url} alt={viewing.doc.type} className="max-h-[60vh] w-full object-contain" />
            : <div className="flex flex-col items-center gap-2 px-4 py-8 text-center"><FileText className="size-8 text-muted-foreground" aria-hidden="true" /><span className="text-[15px] font-medium">{viewing.doc.name}</span></div>}
          <div className="flex gap-2 border-t border-border p-2">
            <Button asChild variant="ghost" className="h-11 flex-1 rounded-xl"><a href={viewing.url} download={viewing.doc.name}>Download</a></Button>
            <Button
              type="button"
              variant="ghost"
              className="h-11 flex-1 rounded-xl text-destructive hover:text-destructive"
              onClick={() => { if (window.confirm('Delete this document?')) { onDelete(viewing.doc.id); setViewing(null); } }}
            >
              <Trash2 className="size-4" aria-hidden="true" />Delete
            </Button>
            <Button type="button" variant="ghost" className="h-11 flex-1 rounded-xl" onClick={() => setViewing(null)}>Close</Button>
          </div>
        </div>
      )}

      <Section title={docs.length ? `${docs.length} ${docs.length === 1 ? 'document' : 'documents'}` : 'No documents yet'}>
        {docs.length > 0 && (
          <List>
            {docs.map(doc => (
              <Row
                key={doc.id}
                icon={doc.mime?.startsWith('image/') ? FileImage : FileText}
                title={doc.type}
                meta={`${doc.name} · ${displayDate(doc.added)}`}
                onClick={() => view(doc)}
              />
            ))}
          </List>
        )}
      </Section>
    </>
  );
}

export const blankItem = ({car = 0, category, group}) => {
  const id = category || categories.find(option => option.group === group && !option.notice)?.id || 'Other';
  return {category: id, car, due: '', repeat: categoryOf(id).repeat ?? 0, amount: '', detail: '', nextAction: ''};
};
export const today = () => dateIn(0);
