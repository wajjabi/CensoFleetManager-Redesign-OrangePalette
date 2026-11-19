import {useEffect, useState} from 'react';
import {AnimatePresence, MotionConfig, motion} from 'motion/react';
import {
  CalendarClock, Camera, Check, ChevronLeft, ChevronRight, CircleCheck, Gauge, House, LogOut, Plus, ScanLine, Ticket,
} from 'lucide-react';
import {Badge} from '@/components/ui/badge';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {PrimaryButton, StepFlow, Welcome, Wordmark, ease, nameStep, phoneInput, regInput} from '@/flow';
import {
  dateIn, daysUntil, displayDate, formatPhone, formatReg, isUkMobile, normalisePhone, normaliseReg, readStore, relativeDays,
  sampleMot, writeStore,
} from '@/lib/store';
import {cn} from '@/lib/utils';

const isNotice = item => ['Parking notice', 'Speeding notice'].includes(item.category);
const newNotice = {category: 'Parking notice', car: 0, detail: '', due: '', nextAction: 'Pay'};
const validReg = value => /^[A-Z0-9]{2,8}$/.test(normaliseReg(value));
const greeting = () => {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
};

export function App() {
  const [store, setStore] = useState(readStore);
  const account = store.current ? store.accounts[store.current] : null;
  const [page, setPage] = useState(account ? 'dashboard' : 'welcome');
  const [notice, setNotice] = useState(null);
  const [photo, setPhoto] = useState('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (photo) return () => URL.revokeObjectURL(photo);
  }, [photo]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  function go(next) {
    setPhoto('');
    setPage(next);
    window.scrollTo(0, 0);
  }
  function commit(next, confirmation, destination = 'dashboard') {
    setStore(next);
    go(destination);
    const saved = writeStore(next);
    if (confirmation) setToast(saved ? confirmation : `${confirmation} Storage is unavailable, so this clears on reload.`);
  }
  function updateAccount(changes, confirmation) {
    commit({...store, accounts: {...store.accounts, [store.current]: {...account, ...changes}}}, confirmation);
  }

  // Accounts
  const accountExists = phone => Boolean(store.accounts[normalisePhone(phone)]);
  const signupSteps = [
    nameStep,
    {
      key: 'phone',
      question: 'What’s your mobile number?',
      hint: 'You’ll use it to log in. We’ll text you before a deadline.',
      validate: value => !isUkMobile(value) ? 'Enter a UK mobile number, like 07700 900123.'
        : accountExists(value) ? 'There’s already an account with this number. Go back and log in.' : '',
      input: phoneInput,
    },
    {
      key: 'reg',
      plate: true,
      question: 'And your vehicle registration?',
      hint: 'It’s on your number plate and V5C logbook.',
      validate: value => validReg(value) ? '' : 'Enter a registration, like AB12 CDE.',
      input: regInput,
    },
  ];
  const loginSteps = [{
    key: 'phone',
    question: 'Welcome back. What’s your mobile number?',
    hint: 'Use the number you signed up with.',
    validate: value => !isUkMobile(value) ? 'Enter a UK mobile number, like 07700 900123.'
      : accountExists(value) ? '' : 'No account uses this number. Check it, or create an account.',
    input: phoneInput,
  }];
  const vehicleSteps = [{
    key: 'reg',
    plate: true,
    question: 'Add a vehicle',
    hint: 'Enter the registration. Fleet will add a sample MOT reminder.',
    validate: value => !validReg(value) ? 'Enter a registration, like AB12 CDE.'
      : account?.cars.some(car => car.reg === normaliseReg(value)) ? 'This vehicle is already on your account.' : '',
    input: regInput,
  }];

  function signup({name, phone, reg}) {
    const id = normalisePhone(phone);
    const created = {name: name.trim().split(/\s+/)[0], phone: id, cars: [{reg: normaliseReg(reg)}], reminders: [sampleMot(0)]};
    commit({accounts: {...store.accounts, [id]: created}, current: id}, 'Welcome to Fleet. We added a sample MOT reminder.');
  }
  function login({phone}) {
    const id = normalisePhone(phone);
    commit({...store, current: id}, `Welcome back, ${store.accounts[id].name}.`);
  }
  function logout() {
    commit({...store, current: null}, '', 'welcome');
  }

  // Vehicles and notices
  function addVehicle({reg}) {
    updateAccount({
      cars: [...account.cars, {reg: normaliseReg(reg)}],
      reminders: [...account.reminders, sampleMot(account.cars.length)],
    }, 'Vehicle added with a sample MOT reminder.');
  }
  function openNotice(item, index, image) {
    go('review');
    setNotice({...item, index});
    if (image) setPhoto(URL.createObjectURL(image));
  }
  function saveNotice(values) {
    const entry = {...notice, ...values, car: Number(values.car), lead: '1 day before'};
    delete entry.index;
    const reminders = notice.index === undefined ? [...account.reminders, entry]
      : account.reminders.map((item, index) => index === notice.index ? entry : item);
    updateAccount({reminders}, 'Notice saved. Fleet set the reminder for you.');
  }
  function complete(index) {
    updateAccount({reminders: account.reminders.map((item, i) => i === index ? {...item, done: true} : item)}, 'Marked as handled.');
  }

  let screen;
  if (!account || page === 'welcome') {
    screen = page === 'signup' ? <StepFlow key="signup" steps={signupSteps} onComplete={signup} onExit={() => go('welcome')} finishLabel="Create account" footnote="Prototype · Your details stay on this device." />
      : page === 'login' ? <StepFlow key="login" steps={loginSteps} onComplete={login} onExit={() => go('welcome')} finishLabel="Log in" footnote="Prototype · No code is sent. Accounts live on this device." />
        : <Welcome key="welcome" onSignup={() => go('signup')} onLogin={() => go('login')} />;
  } else if (page === 'vehicle') {
    screen = <StepFlow key="vehicle" steps={vehicleSteps} onComplete={addVehicle} onExit={() => go('dashboard')} finishLabel="Add vehicle" />;
  } else {
    screen = (
      <AppFrame page={page} go={go}>
        {page === 'dashboard' && <Dashboard account={account} go={go} openNotice={openNotice} logout={logout} />}
        {page === 'scan' && <Scan go={go} openNotice={openNotice} />}
        {page === 'review' && notice && <Review account={account} notice={notice} photo={photo} go={go} onSave={saveNotice} onComplete={complete} />}
      </AppFrame>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      {screen}
      <Toast message={toast} onDismiss={() => setToast('')} />
    </MotionConfig>
  );
}

function Toast({message, onDismiss}) {
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-0 z-50 mx-auto flex max-w-md justify-center px-4 pt-[max(env(safe-area-inset-top),0.75rem)]">
      <AnimatePresence>
        {message && (
          <motion.button
            type="button"
            onClick={onDismiss}
            initial={{opacity: 0, y: -16, scale: 0.98}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={{opacity: 0, y: -12, transition: {duration: 0.18}}}
            transition={{duration: 0.35, ease}}
            className="pointer-events-auto flex min-h-11 items-center gap-2.5 rounded-full border border-white/10 bg-popover/90 py-2.5 pr-4 pl-3 text-left text-sm font-medium shadow-2xl shadow-black/50 backdrop-blur-xl"
          >
            <CircleCheck className="size-4 shrink-0 text-emerald-400" aria-hidden="true" />
            {message}
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

function AppFrame({page, go, children}) {
  const tabs = [
    {id: 'dashboard', label: 'Home', icon: House},
    {id: 'scan', label: 'Scan notice', icon: ScanLine},
  ];
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
      <main className="flex-1 px-5 pt-[max(env(safe-area-inset-top),0.75rem)] pb-8">
        <motion.div key={page} initial={{opacity: 0, y: 8}} animate={{opacity: 1, y: 0}} transition={{duration: 0.35, ease}}>
          {children}
        </motion.div>
      </main>
      <nav aria-label="Main" className="sticky bottom-0 z-40 border-t border-border bg-background/80 px-5 pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)] backdrop-blur-xl">
        <div className="grid grid-cols-2 gap-2">
          {tabs.map(({id, label, icon: Icon}) => {
            const current = page === id || (id === 'scan' && page === 'review');
            return (
              <button
                key={id}
                type="button"
                onClick={() => go(id)}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex h-14 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60',
                  current ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="size-[22px]" strokeWidth={current ? 2.2 : 1.8} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function PageHeader({onBack, backLabel = 'Back', title, description}) {
  return (
    <div>
      <div className="flex h-14 items-center">
        <Button type="button" variant="ghost" className="-ml-3 h-11 rounded-full px-3 text-muted-foreground hover:text-foreground" onClick={onBack}>
          <ChevronLeft className="size-5" aria-hidden="true" />{backLabel}
        </Button>
      </div>
      <h1 className="mt-6 text-[2rem] leading-[1.12] font-semibold tracking-[-0.03em] text-balance">{title}</h1>
      {description && <p className="mt-3 text-[15px] leading-relaxed text-pretty text-muted-foreground">{description}</p>}
    </div>
  );
}

function Section({title, action, children}) {
  return (
    <section className="mt-9" aria-label={title}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[13px] font-medium tracking-wide text-muted-foreground uppercase">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Plate({reg, className}) {
  return (
    <span className={cn('inline-flex h-8 items-stretch overflow-hidden rounded-md bg-plate font-bold text-neutral-950 ring-1 ring-black/20', className)}>
      <span className="flex w-4 items-end justify-center bg-[#1d4fa0] pb-0.5 text-[6px] text-white" aria-hidden="true">UK</span>
      <span className="flex items-center px-2.5 text-[15px] tracking-[0.1em]">{formatReg(reg)}</span>
    </span>
  );
}

function Row({icon: Icon, title, meta, trailing, onClick, tone}) {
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
      <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary', tone === 'urgent' && 'bg-destructive/15 text-destructive')}>
        <Icon className="size-[18px]" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium">{title}</span>
        <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{meta}</span>
      </span>
      {trailing}
      {onClick && <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />}
    </Comp>
  );
}

function List({children}) {
  return <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">{children}</div>;
}

function Dashboard({account, go, openNotice, logout}) {
  const active = account.reminders.map((item, index) => ({...item, index})).filter(item => !item.done)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const tickets = active.filter(isNotice);
  const deadlines = active.filter(item => !isNotice(item));
  const overdue = tickets.filter(item => daysUntil(item.due) < 0).length;
  const summary = tickets.length
    ? `${tickets.length} ${tickets.length === 1 ? 'notice needs' : 'notices need'} attention${overdue ? `, ${overdue} overdue` : ''}.`
    : 'You’re all clear. No open notices.';

  return (
    <>
      <div className="flex h-14 items-center justify-between">
        <Wordmark />
        <Button type="button" variant="ghost" className="-mr-3 h-11 rounded-full px-3 text-[13px] text-muted-foreground hover:text-foreground" onClick={logout}>
          <LogOut className="size-4" aria-hidden="true" />Log out
        </Button>
      </div>

      <h1 className="mt-6 text-[2rem] leading-[1.12] font-semibold tracking-[-0.03em] text-balance">
        {greeting()}{account.name ? `, ${account.name}` : ''}.
      </h1>
      <p className="mt-2 text-[15px] text-muted-foreground">{summary}</p>
      {account.phone && <p className="mt-1 text-[13px] text-muted-foreground/70 tabular-nums">{formatPhone(account.phone)}</p>}

      <Section title="Tickets & fines">
        <List>
          {tickets.map(item => {
            const late = daysUntil(item.due) < 0;
            return (
              <Row
                key={item.index}
                icon={item.category === 'Speeding notice' ? Gauge : Ticket}
                tone={late ? 'urgent' : undefined}
                title={item.category}
                meta={`${item.nextAction || 'Review notice'} by ${displayDate(item.due)}`}
                trailing={<span className={cn('shrink-0 text-[13px] tabular-nums', late ? 'font-medium text-destructive' : 'text-muted-foreground')}>{relativeDays(item.due)}</span>}
                onClick={() => openNotice(item, item.index)}
              />
            );
          })}
          <button type="button" onClick={() => go('scan')} className="flex w-full cursor-pointer items-center gap-3.5 px-4 py-3.5 text-left text-[15px] font-medium transition-colors duration-200 hover:bg-white/[0.03] focus-visible:bg-white/[0.04] focus-visible:outline-none">
            <span className="flex size-10 items-center justify-center rounded-full border border-dashed border-white/20"><Camera className="size-[18px]" aria-hidden="true" /></span>
            Scan a notice
          </button>
        </List>
      </Section>

      <Section
        title="Vehicles"
        action={(
          <Button type="button" variant="ghost" size="sm" className="-mr-2 h-11 rounded-full px-3 text-[13px] text-muted-foreground hover:text-foreground" onClick={() => go('vehicle')}>
            <Plus className="size-4" aria-hidden="true" />Add
          </Button>
        )}
      >
        <div className="flex flex-wrap gap-2.5">
          {account.cars.map(car => <Plate key={car.reg} reg={car.reg} />)}
        </div>
      </Section>

      <Section title="Upcoming">
        {deadlines.length ? (
          <List>
            {deadlines.map(item => (
              <Row
                key={item.index}
                icon={CalendarClock}
                title={item.title || item.category}
                meta={`${formatReg(account.cars[item.car]?.reg || '')} · ${displayDate(item.due)}`}
                trailing={(
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[13px] text-muted-foreground tabular-nums">{relativeDays(item.due)}</span>
                    {item.source === 'demo-mot' && <Badge variant="secondary" className="text-[10px]">Sample</Badge>}
                  </span>
                )}
              />
            ))}
          </List>
        ) : <p className="text-[15px] text-muted-foreground">No upcoming deadlines.</p>}
      </Section>
    </>
  );
}

function Scan({go, openNotice}) {
  return (
    <>
      <PageHeader onBack={() => go('dashboard')} title="Scan a notice" description="Take a photo of a parking or speeding notice. You’ll check the details before saving." />
      <label className="mt-8 flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/20 bg-card text-center transition-colors duration-200 hover:border-white/35 focus-within:ring-[3px] focus-within:ring-ring/60">
        <span className="flex size-14 items-center justify-center rounded-full bg-secondary"><Camera className="size-6" aria-hidden="true" /></span>
        <span className="text-[15px] font-medium">Take or choose a photo</span>
        <span className="text-[13px] text-muted-foreground">JPG, PNG or HEIC</span>
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={event => {
            const image = event.target.files[0];
            if (image) openNotice(newNotice, undefined, image);
          }}
        />
      </label>
      <div className="my-6 flex items-center gap-3 text-[13px] text-muted-foreground" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" />
      </div>
      <Button
        type="button"
        variant="outline"
        className="h-14 w-full rounded-[13px] text-[15px] font-medium"
        onClick={() => openNotice({...newNotice, detail: 'DEMO1234', due: dateIn(14), source: 'demo-notice'})}
      >
        Try a sample parking ticket
      </Button>
    </>
  );
}

const selectClass = 'h-14 w-full cursor-pointer appearance-none rounded-xl border border-input bg-card bg-[url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20width%3D%2216%22%20height%3D%2216%22%20fill%3D%22none%22%20stroke%3D%22%23a1a1aa%22%20stroke-width%3D%222%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20d%3D%22m6%209%206%206%206-6%22/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_1rem_center] bg-no-repeat px-4 pr-11 text-base outline-none transition-[box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50';
const fieldClass = 'h-14 rounded-xl border-input bg-card px-4 text-base shadow-none md:text-base dark:bg-card';

function Field({label, htmlFor, children}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={htmlFor} className="text-[13px] font-medium text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

function Review({account, notice, photo, go, onSave, onComplete}) {
  const existing = notice.index !== undefined;
  const [dueError, setDueError] = useState('');

  function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (!values.due) {
      setDueError('Enter the deadline shown on the notice.');
      event.currentTarget.elements.due.focus();
      return;
    }
    onSave(values);
  }

  return (
    <>
      <PageHeader
        onBack={() => go(existing ? 'dashboard' : 'scan')}
        title={existing ? notice.category : 'Review notice'}
        description={notice.source === 'demo-notice' ? 'Check the sample details before saving.' : 'Copy the deadline from the notice. Fleet will set up the reminder.'}
      />
      {photo && <img className="mt-6 max-h-64 w-full rounded-2xl border border-border bg-card object-contain" src={photo} alt="Photo of the notice" />}
      <form className="mt-8 grid gap-5" onSubmit={submit} noValidate>
        <Field label="Notice type" htmlFor="category">
          <select id="category" name="category" defaultValue={notice.category} className={selectClass}>
            <option>Parking notice</option><option>Speeding notice</option>
          </select>
        </Field>
        <Field label="Vehicle" htmlFor="car">
          <select id="car" name="car" defaultValue={notice.car} className={selectClass}>
            {account.cars.map((car, i) => <option key={car.reg} value={i}>{formatReg(car.reg)}</option>)}
          </select>
        </Field>
        <Field label="Notice reference (optional)" htmlFor="detail">
          <Input id="detail" name="detail" defaultValue={notice.detail} maxLength={80} autoComplete="off" spellCheck={false} className={fieldClass} />
        </Field>
        <Field label="Deadline on the notice" htmlFor="due">
          <Input
            id="due"
            type="date"
            name="due"
            defaultValue={notice.due}
            onChange={() => setDueError('')}
            aria-invalid={Boolean(dueError)}
            aria-describedby={dueError ? 'due-error' : undefined}
            className={cn(fieldClass, '[color-scheme:dark]')}
          />
          {dueError && <p id="due-error" role="alert" className="text-sm text-destructive">{dueError}</p>}
        </Field>
        <Field label="Next action" htmlFor="nextAction">
          <select id="nextAction" name="nextAction" defaultValue={notice.nextAction ?? ''} className={selectClass}>
            <option value="">Review notice</option><option>Pay</option><option>Challenge</option>
            <option>Respond to notice</option><option>Pay fixed penalty</option><option>Other</option>
          </select>
        </Field>
        <div className="mt-3 grid gap-3">
          <PrimaryButton type="submit"><span className="font-semibold">{existing ? 'Save changes' : 'Confirm notice'}</span></PrimaryButton>
          {existing && (
            <Button type="button" variant="outline" className="h-14 rounded-[13px] text-[15px] font-medium" onClick={() => onComplete(notice.index)}>
              <Check className="size-4" aria-hidden="true" />Mark handled
            </Button>
          )}
        </div>
      </form>
    </>
  );
}
