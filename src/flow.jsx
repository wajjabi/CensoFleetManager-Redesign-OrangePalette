import {useEffect, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {ArrowRight, ChevronLeft, CircleAlert, LoaderCircle} from 'lucide-react';
import {Brand, Mascot} from '@/components/brand';
import {cn} from '@/lib/utils';

// Website easing: ease-out for entrances, ease-back for pops.
export const ease = [0.2, 0.8, 0.2, 1];
export const easeBack = [0.34, 1.56, 0.64, 1];

export const nameStep = {
  key: 'name',
  question: 'What should we call you?',
  validate: value => value.trim().length >= 2 ? '' : 'Enter your name.',
  input: {type: 'text', autoComplete: 'name', autoCapitalize: 'words', placeholder: 'Full name', maxLength: 80, spellCheck: false},
};
export const emailInput = {type: 'email', inputMode: 'email', autoComplete: 'email', placeholder: 'you@example.com', maxLength: 254, autoCapitalize: 'none', spellCheck: false};
export const phoneInput = {type: 'tel', inputMode: 'tel', autoComplete: 'tel', placeholder: '07700 900123', maxLength: 20};
export const regInput = {type: 'text', autoComplete: 'off', autoCapitalize: 'characters', autoCorrect: 'off', spellCheck: false, placeholder: 'AB12 CDE', maxLength: 10};

export function Wordmark({className}) {
  return <Brand size={30} className={className} />;
}

export function PlateField({error, className, ...props}) {
  return (
    <div className={cn(
      'flex h-[72px] overflow-hidden rounded-lg border-[3px] border-ink bg-plate shadow-hard-6 transition-transform duration-150 focus-within:-translate-x-0.5 focus-within:-translate-y-0.5',
      error && 'bg-[#ffd9cf]',
      className,
    )}>
      <span className="flex w-12 shrink-0 flex-col items-center justify-end border-r-[3px] border-ink bg-[#1450a3] pb-2 text-[12px] font-bold tracking-wide text-white" aria-hidden="true">UK</span>
      <input
        {...props}
        aria-invalid={Boolean(error)}
        className="w-full min-w-0 bg-transparent px-3 text-center font-plate text-[2rem] font-bold tracking-[0.12em] text-ink uppercase outline-none placeholder:text-ink/35"
      />
    </div>
  );
}

export function PrimaryButton({children, className, variant = 'primary', ...props}) {
  return (
    <button className={cn('f-btn f-btn-block', `f-btn-${variant}`, className)} {...props}>
      {children}
    </button>
  );
}

export function FieldError({id, error}) {
  return (
    <p id={id} role="alert" className={cn('f-error mt-3 min-h-6', !error && 'invisible')}>
      {error && <><CircleAlert className="size-[18px] shrink-0" aria-hidden="true" />{error}</>}
    </p>
  );
}

// Restarts the shake animation on an element each time `trigger` changes to a truthy value.
function useShake(trigger) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    if (!trigger || !node) return;
    node.classList.remove('f-shake');
    void node.offsetWidth;
    node.classList.add('f-shake');
  }, [trigger]);
  return ref;
}

const CODE_LENGTH = 6;

// Six single-digit boxes. Auto-advances, backspace steps back, a pasted code fills every box.
export function CodeField({id, value, onChange, error, disabled, ...props}) {
  const refs = useRef([]);
  const digits = Array.from({length: CODE_LENGTH}, (_, i) => value[i] || '');

  useEffect(() => {
    if (!value) refs.current[0]?.focus();
  }, [value]);

  function fill(start, text) {
    const incoming = text.replace(/\D/g, '');
    if (!incoming) return;
    const next = (value.slice(0, start) + incoming).slice(0, CODE_LENGTH);
    onChange(next);
    refs.current[Math.min(next.length, CODE_LENGTH - 1)]?.focus();
  }

  return (
    <div className="grid grid-cols-6 gap-2" role="group" {...props}>
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={node => { refs.current[i] = node; }}
          id={i === 0 ? id : undefined}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          autoFocus={i === 0}
          maxLength={i === 0 ? CODE_LENGTH : 1}
          value={digit}
          disabled={disabled}
          aria-label={`Digit ${i + 1}`}
          aria-invalid={Boolean(error)}
          onFocus={event => event.target.select()}
          onChange={event => {
            const text = event.target.value;
            if (!text) {
              onChange(value.slice(0, i));
              return;
            }
            fill(Math.min(i, value.length), text.length === 2 && digit ? text.replace(digit, '') || digit : text);
          }}
          onPaste={event => {
            event.preventDefault();
            fill(0, event.clipboardData.getData('text'));
          }}
          onKeyDown={event => {
            if (event.key === 'Backspace' && !digit && i > 0) {
              event.preventDefault();
              onChange(value.slice(0, i - 1));
              refs.current[i - 1]?.focus();
            } else if (event.key === 'ArrowLeft' && i > 0) {
              refs.current[i - 1]?.focus();
            } else if (event.key === 'ArrowRight' && i < value.length && i < CODE_LENGTH - 1) {
              refs.current[i + 1]?.focus();
            }
          }}
          className={cn('f-code disabled:opacity-60', digit && 'is-filled')}
        />
      ))}
    </div>
  );
}

function ResendCode({onResend, onError}) {
  const [seconds, setSeconds] = useState(30);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  async function resend() {
    setSending(true);
    try {
      await onResend();
      setSeconds(30);
    } catch (problem) {
      onError(problem?.message || 'We couldn’t send a code. Try again.');
    } finally {
      setSending(false);
    }
  }

  return seconds > 0 ? (
    <p className="text-[15px] font-semibold tabular-nums text-ink-soft">Resend code in 0:{String(seconds).padStart(2, '0')}</p>
  ) : (
    <button type="button" onClick={resend} disabled={sending} className="f-link disabled:opacity-60">
      Resend code
    </button>
  );
}

const discColours = ['bg-yellow', 'bg-blue', 'bg-green', 'bg-paper'];

// One question per screen. Steps: {key, question, hint, validate(value, values) => error string (or a promise of one), input, plate?}
// Code steps: {kind: 'code', resend(values), footnote} — submit automatically once all six digits are in.
export function StepFlow({steps, onComplete, onExit, finishLabel = 'Continue', footnote}) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [values, setValues] = useState(() => Object.fromEntries(steps.map(step => [step.key, ''])));
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const step = steps[index];
  const last = index === steps.length - 1;
  const multi = steps.length > 1;
  const code = step.kind === 'code';
  const shakeRef = useShake(error ? attempt : 0);

  async function advance(current) {
    if (busy) return;
    let problem = step.validate(current[step.key], current);
    if (problem && typeof problem.then === 'function') {
      setBusy(true);
      try {
        problem = await problem;
      } catch (failure) {
        problem = failure?.message || 'Something went wrong. Try again.';
      } finally {
        setBusy(false);
      }
    }
    if (problem) {
      setError(problem);
      setAttempt(count => count + 1);
      if (code) setValues({...current, [step.key]: ''});
      return;
    }
    setError('');
    if (last) {
      onComplete(current);
      return;
    }
    setDirection(1);
    setIndex(index + 1);
  }

  function submit(event) {
    event.preventDefault();
    advance(values);
  }

  function back() {
    setError('');
    if (index === 0) {
      onExit?.();
      return;
    }
    // Step back past a code screen to the field it verified; a fresh code is sent from there.
    const target = steps[index - 1].kind === 'code' && index > 1 ? index - 2 : index - 1;
    setValues(current => Object.fromEntries(Object.entries(current).map(([key, value]) => [key, steps.find(item => item.key === key)?.kind === 'code' ? '' : value])));
    setDirection(-1);
    setIndex(target);
  }

  const field = {
    ...step.input,
    id: step.key,
    name: step.key,
    autoFocus: true,
    value: values[step.key],
    onChange: event => {
      setError('');
      setValues({...values, [step.key]: step.plate ? event.target.value.toUpperCase() : event.target.value});
    },
    'aria-labelledby': `${step.key}-question`,
    'aria-describedby': error ? `${step.key}-error` : step.hint ? `${step.key}-hint` : undefined,
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-paper px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      <div className="f-band mt-[max(env(safe-area-inset-top),0.75rem)] bg-orange px-4 pt-3 pb-6">
        <header className="grid h-14 grid-cols-[46px_1fr_46px] items-center">
          {index > 0 || onExit ? (
            <button type="button" className="f-btn f-btn-secondary f-btn-icon" onClick={back} aria-label="Back">
              <ChevronLeft aria-hidden="true" />
            </button>
          ) : <span />}
          <Wordmark className="justify-self-center" />
          <span />
        </header>

        {multi && (
          <div className="mt-5 f-dots" role="progressbar" aria-label="Progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={index + 1} aria-valuetext={`Step ${index + 1} of ${steps.length}`}>
            {steps.map((item, i) => <span key={item.key} className={cn('f-dot', i < index && 'is-done', i === index && 'is-on')} />)}
          </div>
        )}

        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.div
            key={step.key}
            custom={direction}
            variants={{enter: d => ({opacity: 0, y: 12 * d}), center: {opacity: 1, y: 0}, exit: {opacity: 0, y: -12}}}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{duration: 0.45, ease: easeBack}}
            className="relative mt-6"
          >
            {multi && (
              <p className="flex items-center gap-2.5 f-label">
                <span className={cn('grid size-9 place-items-center rounded-full border-[3px] border-ink text-[17px] tracking-normal shadow-hard-3', discColours[index % discColours.length])}>{index + 1}</span>
                Step {index + 1} of {steps.length}
              </p>
            )}
            <h1 id={`${step.key}-question`} className={cn('f-h1 text-balance', multi && 'mt-4')}>{step.question}</h1>
            {step.hint && <p id={`${step.key}-hint`} className="mt-3 text-[16px] leading-relaxed font-medium text-pretty">{step.hint}</p>}
          </motion.div>
        </AnimatePresence>
      </div>

      <form className="flex flex-1 flex-col" onSubmit={submit} noValidate>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step.key}
            initial={{opacity: 0, y: 16}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: -8, transition: {duration: 0.15}}}
            transition={{duration: 0.45, ease: easeBack, delay: 0.05}}
            className="pt-8"
          >
            <div ref={shakeRef}>
              {code ? (
                <CodeField
                  id={step.key}
                  value={values[step.key]}
                  error={error}
                  disabled={busy}
                  aria-labelledby={`${step.key}-question`}
                  aria-describedby={error ? `${step.key}-error` : undefined}
                  onChange={value => {
                    setError('');
                    const next = {...values, [step.key]: value};
                    setValues(next);
                    if (value.length === CODE_LENGTH) advance(next);
                  }}
                />
              ) : step.plate ? <PlateField {...field} error={error} /> : (
                <input {...field} aria-invalid={Boolean(error)} className="f-input" />
              )}
            </div>
            <FieldError id={`${step.key}-error`} error={error} />
            {code && step.resend && <ResendCode onResend={() => step.resend(values)} onError={setError} />}
          </motion.div>
        </AnimatePresence>

        <div className="mt-auto pt-8">
          <PrimaryButton type="submit" disabled={busy} aria-busy={busy}>
            {last ? finishLabel : 'Continue'}
            {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
          </PrimaryButton>
          {(step.footnote ?? footnote) && <p className="mt-5 text-center text-[14px] font-semibold text-ink-soft">{step.footnote ?? footnote}</p>}
        </div>
      </form>
    </div>
  );
}

export function Welcome({onSignup, onLogin}) {
  return (
    <div className="f-band relative mx-auto flex min-h-dvh rounded-none border-0 shadow-none w-full max-w-md flex-col overflow-hidden border-b-0 bg-orange px-6 pt-[max(env(safe-area-inset-top),0.75rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      <header className="flex h-14 items-center"><Wordmark /></header>

      <div className="relative mt-6 flex flex-1 flex-col justify-center">
        <motion.p
          className="f-label text-[13px]"
          initial={{opacity: 0, y: 12}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.45, ease: easeBack, delay: 0.1}}
        >
          Your personal car concierge
        </motion.p>
        <motion.h1
          className="f-display mt-4 text-[2.75rem]"
          initial={{opacity: 0, y: 24}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.6, ease, delay: 0.15}}
        >
          Every deadline for your car,{' '}
          <motion.span
            className="f-hl"
            initial={{opacity: 0, scale: 0.6, rotate: 0}}
            animate={{opacity: 1, scale: 1, rotate: -2}}
            transition={{duration: 0.5, ease: easeBack, delay: 0.5}}
          >
            handled.
          </motion.span>
        </motion.h1>
        <motion.p
          className="mt-6 max-w-[30ch] text-[17px] leading-snug font-semibold"
          initial={{opacity: 0, y: 12}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.6, ease, delay: 0.3}}
        >
          Parking tickets, MOT, tax, insurance and servicing. All in one place, with reminders before anything is due.
        </motion.p>

        <div className="relative mt-8 flex h-36 justify-center">
          <motion.div
            className="absolute bottom-0 left-1/2 w-32 -translate-x-1/2"
            initial={{opacity: 0, scale: 0.6}}
            animate={{opacity: 1, scale: 1}}
            transition={{duration: 0.5, ease: easeBack, delay: 0.45}}
          >
            <Mascot className="f-float w-full [filter:drop-shadow(6px_6px_0_rgba(2,2,2,.22))]" />
          </motion.div>
        </div>
      </div>

      <div className="relative mt-8 grid gap-4">
        <PrimaryButton type="button" variant="accent" onClick={onSignup}>
          Create account
          <ArrowRight aria-hidden="true" />
        </PrimaryButton>
        <PrimaryButton type="button" variant="secondary" onClick={onLogin}>
          I already have an account
        </PrimaryButton>
      </div>
    </div>
  );
}
