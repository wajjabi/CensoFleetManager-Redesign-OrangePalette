import {useEffect, useState} from 'react';
import {AnimatePresence, MotionConfig, motion} from 'motion/react';
import {Camera, ChevronRight, CircleCheck, House, LogOut, Plus, ScanLine} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {AddRow, List, PageHeader, Plate, Section, SectionAction} from '@/components/parts';
import {CarPage, Documents, ItemEditor, ItemRow, activeItems, blankItem, monthlyTotal, today} from '@/car';
import {StepFlow, Welcome, Wordmark, ease, nameStep, phoneInput, regInput} from '@/flow';
import {categoryOf, isNotice, itemTitle} from '@/lib/categories';
import {deleteFile, saveFile} from '@/lib/files';
import {
  addMonths, dateIn, daysUntil, formatMoney, isUkMobile, normalisePhone, normaliseReg, readStore, relativeDays,
  sampleMot, uid, writeStore,
} from '@/lib/store';
import {cn} from '@/lib/utils';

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
  const [carIndex, setCarIndex] = useState(0);
  const [docFocus, setDocFocus] = useState(null);
  const [back, setBack] = useState('dashboard');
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
  function updateAccount(changes, confirmation, destination = 'dashboard') {
    commit({...store, accounts: {...store.accounts, [store.current]: {...account, ...changes}}}, confirmation, destination);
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
    setBack(page);
    go('review');
    setNotice({car: page === 'car' ? carIndex : 0, ...item, index});
    if (image) setPhoto(URL.createObjectURL(image));
  }
  const openItem = item => openNotice(item, item.index);
  const newItem = options => openNotice(blankItem(options), undefined);
  function openCar(index) {
    setCarIndex(index);
    go('car');
  }
  function openDocs(index, focus = null) {
    setCarIndex(index);
    setDocFocus(focus);
    go('docs');
  }
  const after = () => (back === 'scan' ? 'dashboard' : back);
  function saveNotice(values) {
    const entry = {...notice, ...values, lead: notice.lead || (isNotice(values) ? '1 day before' : '14 days before')};
    delete entry.index;
    if (!categoryOf(entry.category).custom) delete entry.title;
    const reminders = notice.index === undefined ? [...account.reminders, entry]
      : account.reminders.map((item, index) => index === notice.index ? entry : item);
    updateAccount({reminders}, isNotice(entry) ? 'Notice saved. Fleet set the reminder for you.' : 'Saved. Fleet will remind you before it’s due.', after());
  }
  function complete(index) {
    const item = account.reminders[index];
    const repeat = Number(item.repeat) || 0;
    const rolled = repeat > 0 && item.due;
    const next = rolled ? {...item, lastDone: today(), due: addMonths(item.due, repeat)} : {...item, done: true, lastDone: today()};
    updateAccount(
      {reminders: account.reminders.map((entry, i) => i === index ? next : entry)},
      rolled ? `Done. Next one ${relativeDays(next.due).toLowerCase()}.` : 'Marked as handled.',
      after(),
    );
  }
  function remove(index) {
    updateAccount({reminders: account.reminders.filter((_, i) => i !== index)}, 'Deleted.', after());
  }
  async function addDocument({car, type, file}) {
    const id = uid();
    try {
      await saveFile(id, file);
    } catch {
      return false;
    }
    const doc = {id, car, type, name: file.name || type, mime: file.type, size: file.size, added: today()};
    updateAccount({documents: [...(account.documents || []), doc]}, `${type} saved.`, 'docs');
    return true;
  }
  function removeDocument(id) {
    deleteFile(id).catch(() => {});
    updateAccount({documents: (account.documents || []).filter(doc => doc.id !== id)}, 'Document deleted.', 'docs');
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
      <AppFrame page={page} back={back} go={go}>
        {page === 'dashboard' && <Dashboard account={account} go={go} openItem={openItem} openCar={openCar} logout={logout} />}
        {page === 'car' && <CarPage account={account} carIndex={carIndex} go={go} openItem={openItem} newItem={newItem} openDocs={openDocs} />}
        {page === 'docs' && <Documents key={docFocus || carIndex} account={account} carIndex={carIndex} focus={docFocus} go={go} onAdd={addDocument} onDelete={removeDocument} />}
        {page === 'scan' && <Scan go={go} openNotice={openNotice} />}
        {page === 'review' && notice && <ItemEditor key={notice.index ?? 'new'} account={account} item={notice} photo={photo} onBack={() => go(back)} onSave={saveNotice} onDone={complete} onDelete={remove} />}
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

function AppFrame({page, back, go, children}) {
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
            const current = id === 'scan' ? page === 'scan' || (page === 'review' && back === 'scan') : page !== 'scan' && !(page === 'review' && back === 'scan');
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

function Dashboard({account, go, openItem, openCar, logout}) {
  const active = activeItems(account);
  const urgent = item => { const days = daysUntil(item.due); return days !== null && days <= 14; };
  const attention = [...active.filter(item => isNotice(item)), ...active.filter(item => !isNotice(item) && urgent(item))];
  const later = active.filter(item => !isNotice(item) && !urgent(item)).slice(0, 6);
  const overdue = active.filter(item => daysUntil(item.due) < 0).length;
  const summary = attention.length
    ? `${attention.length} ${attention.length === 1 ? 'thing needs' : 'things need'} attention${overdue ? `, ${overdue} overdue` : ''}.`
    : 'You’re all clear. Nothing due in the next two weeks.';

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

      <Section title="Needs attention">
        <List>
          {attention.map(item => <ItemRow key={item.index} item={item} account={account} showCar={account.cars.length > 1} onOpen={openItem} />)}
          <AddRow icon={Camera} onClick={() => go('scan')}>Scan a ticket or notice</AddRow>
        </List>
      </Section>

      <Section title="Vehicles" action={<SectionAction icon={Plus} onClick={() => go('vehicle')}>Add</SectionAction>}>
        <div className="grid gap-2.5">
          {account.cars.map((car, index) => {
            const items = active.filter(item => item.car === index);
            const next = items.find(item => item.due);
            const late = items.filter(item => daysUntil(item.due) < 0).length;
            const monthly = monthlyTotal(items);
            const meta = [
              `${items.length} tracked`,
              late ? `${late} overdue` : next && `${itemTitle(next)} ${relativeDays(next.due).toLowerCase()}`,
              monthly && `${formatMoney(monthly)}/month`,
            ].filter(Boolean).join(' · ');
            return (
              <button
                key={car.reg}
                type="button"
                onClick={() => openCar(index)}
                className="flex w-full cursor-pointer items-center gap-3.5 rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition-colors duration-200 hover:bg-white/[0.03] focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:outline-none active:bg-white/[0.05]"
              >
                <span className="min-w-0 flex-1">
                  <Plate reg={car.reg} />
                  <span className={cn('mt-2 block truncate text-[13px]', late ? 'text-destructive' : 'text-muted-foreground')}>{meta}</span>
                </span>
                <span className="shrink-0 text-[13px] text-muted-foreground">Open</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </Section>

      {later.length > 0 && (
        <Section title="Coming up">
          <List>
            {later.map(item => <ItemRow key={item.index} item={item} account={account} showCar onOpen={openItem} />)}
          </List>
        </Section>
      )}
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
