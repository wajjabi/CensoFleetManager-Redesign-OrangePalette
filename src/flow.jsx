import {useEffect, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {ArrowRight, ChevronLeft, CircleAlert, LoaderCircle} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {TextureButton} from '@/components/ui/texture-button';
import {TextGenerateEffect} from '@/components/ui/text-generate-effect';
import {cn} from '@/lib/utils';

export const ease = [0.22, 1, 0.36, 1];

export const nameStep = {
  key: 'name',
  question: 'What should we call you?',
  validate: value => value.trim().length >= 2 ? '' : 'Enter your name.',
  input: {type: 'text', autoComplete: 'name', autoCapitalize: 'words', placeholder: 'Full name', maxLength: 80, spellCheck: false},
};
export const phoneInput = {type: 'tel', inputMode: 'tel', autoComplete: 'tel', placeholder: '07700 900123', maxLength: 20};
export const regInput = {type: 'text', autoComplete: 'off', autoCapitalize: 'characters', autoCorrect: 'off', spellCheck: false, placeholder: 'AB12 CDE', maxLength: 10};

export function Wordmark({className}) {
  return <span className={cn('text-[13px] font-semibold tracking-[0.2em] whitespace-nowrap text-foreground/90', className)}>CENSO FLEET MANAGEMENT</span>;
}

export function PlateField({error, className, ...props}) {
  return (
    <div className={cn(
      'flex h-16 overflow-hidden rounded-xl bg-plate ring-1 ring-black/20 transition-shadow focus-within:ring-[3px] focus-within:ring-ring/70',
      error && 'ring-2 ring-destructive',
      className,
    )}>
      <span className="flex w-11 shrink-0 flex-col items-center justify-end bg-[#1d4fa0] pb-2 text-[11px] font-bold tracking-wide text-white" aria-hidden="true">UK</span>
      <input
        {...props}
        aria-invalid={Boolean(error)}
        className="w-full min-w-0 bg-transparent px-3 text-center text-[1.75rem] font-bold tracking-[0.14em] text-neutral-950 uppercase outline-none placeholder:text-neutral-950/30"
      />
    </div>
  );
}

export function PrimaryButton({children, className, ...props}) {
  return (
    <TextureButton size="lg" className={cn('h-14 cursor-pointer rounded-[13px] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/70 disabled:cursor-default disabled:opacity-60', className)} {...props}>
      {children}
    </TextureButton>
  );
}

export function FieldError({id, error}) {
  return (
    <p id={id} role="alert" className={cn('mt-3 flex min-h-5 items-center gap-1.5 text-sm text-destructive', !error && 'invisible')}>
      {error && <><CircleAlert className="size-4 shrink-0" aria-hidden="true" />{error}</>}
    </p>
  );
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
          className={cn(
            'h-16 w-full min-w-0 rounded-xl border border-input bg-card text-center text-[1.75rem] font-semibold tabular-nums outline-none transition-shadow focus:ring-[3px] focus:ring-ring/70 disabled:opacity-60',
            error && 'border-destructive ring-1 ring-destructive',
          )}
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
    <p className="text-sm tabular-nums text-muted-foreground">Resend code in 0:{String(seconds).padStart(2, '0')}</p>
  ) : (
    <button type="button" onClick={resend} disabled={sending} className="cursor-pointer text-sm font-medium text-foreground underline-offset-4 hover:underline disabled:opacity-60">
      Resend code
    </button>
  );
}

// One question per screen. Steps: {key, question, hint, validate(value, values) => error string (or a promise of one), input, plate?}
// Code steps: {kind: 'code', resend(values), footnote} — submit automatically once all six digits are in.
export function StepFlow({steps, onComplete, onExit, finishLabel = 'Continue', footnote}) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [values, setValues] = useState(() => Object.fromEntries(steps.map(step => [step.key, ''])));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const step = steps[index];
  const last = index === steps.length - 1;
  const multi = steps.length > 1;
  const code = step.kind === 'code';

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
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pt-[max(env(safe-area-inset-top),0.75rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      <header className="grid h-14 grid-cols-[44px_1fr_44px] items-center">
        {index > 0 || onExit ? (
          <Button type="button" variant="ghost" size="icon-lg" className="-ml-2.5 size-11 rounded-full text-muted-foreground hover:text-foreground" onClick={back} aria-label="Back">
            <ChevronLeft className="size-5" aria-hidden="true" />
          </Button>
        ) : <span />}
        <Wordmark className="text-center" />
        <span className="text-right text-[13px] tabular-nums text-muted-foreground">{multi && `${index + 1}/${steps.length}`}</span>
      </header>

      {multi && (
        <div className="mt-2 grid gap-1.5" style={{gridTemplateColumns: `repeat(${steps.length}, 1fr)`}} role="progressbar" aria-label="Progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={index + 1} aria-valuetext={`Step ${index + 1} of ${steps.length}`}>
          {steps.map((item, i) => (
            <span key={item.key} className="h-[3px] overflow-hidden rounded-full bg-secondary">
              <motion.span className="block h-full origin-left rounded-full bg-foreground" initial={false} animate={{scaleX: i <= index ? 1 : 0}} transition={{duration: 0.5, ease}} />
            </span>
          ))}
        </div>
      )}

      <form className="flex flex-1 flex-col" onSubmit={submit} noValidate>
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.div
            key={step.key}
            custom={direction}
            variants={{enter: d => ({opacity: 0, x: d * 28}), center: {opacity: 1, x: 0}, exit: d => ({opacity: 0, x: d * -28})}}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{duration: 0.32, ease}}
            className="pt-[min(14vh,7rem)]"
          >
            {multi && <p className="text-[13px] font-medium text-muted-foreground">Step {index + 1} of {steps.length}</p>}
            <TextGenerateEffect
              as="h1"
              id={`${step.key}-question`}
              words={step.question}
              duration={0.45}
              className={cn('text-[2rem] leading-[1.12] font-semibold tracking-[-0.03em] text-balance', multi && 'mt-3')}
            />
            {step.hint && <p id={`${step.key}-hint`} className="mt-3 text-[15px] leading-relaxed text-pretty text-muted-foreground">{step.hint}</p>}

            <div className="mt-9">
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
                <Input
                  {...field}
                  aria-invalid={Boolean(error)}
                  className="h-14 rounded-xl border-input bg-card px-4 text-lg shadow-none placeholder:text-muted-foreground/60 md:text-lg dark:bg-card"
                />
              )}
              <FieldError id={`${step.key}-error`} error={error} />
              {code && step.resend && <ResendCode onResend={() => step.resend(values)} onError={setError} />}
            </div>
          </motion.div>
        </AnimatePresence>

        <div className="mt-auto pt-8">
          <PrimaryButton type="submit" disabled={busy} aria-busy={busy}>
            <span className="font-semibold">{last ? finishLabel : 'Continue'}</span>
            {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <ArrowRight className="size-4" aria-hidden="true" />}
          </PrimaryButton>
          {(step.footnote ?? footnote) && <p className="mt-4 text-center text-xs text-muted-foreground">{step.footnote ?? footnote}</p>}
        </div>
      </form>
    </div>
  );
}

export function Welcome({onSignup, onLogin}) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pt-[max(env(safe-area-inset-top),0.75rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      <header className="flex h-14 items-center justify-center"><Wordmark /></header>
      <motion.div
        className="flex flex-1 flex-col justify-center"
        initial={{opacity: 0, y: 12}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.6, ease}}
      >
        <TextGenerateEffect
          as="h1"
          words="Every deadline for your car, handled."
          duration={0.5}
          className="text-[2.5rem] leading-[1.05] font-semibold tracking-[-0.035em] text-balance"
        />
      </motion.div>
      <div className="grid gap-3">
        <PrimaryButton type="button" onClick={onSignup}>
          <span className="font-semibold">Create account</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </PrimaryButton>
        <Button type="button" variant="ghost" className="h-12 rounded-xl text-[15px] font-medium text-muted-foreground hover:text-foreground" onClick={onLogin}>
          I already have an account
        </Button>
      </div>
    </div>
  );
}
