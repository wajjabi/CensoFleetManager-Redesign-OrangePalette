import {useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {ArrowRight, ChevronLeft, CircleAlert} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {TextureButton} from '@/components/ui/texture-button';
import {TextGenerateEffect} from '@/components/ui/text-generate-effect';
import {cn} from '@/lib/utils';

export const ease = [0.22, 1, 0.36, 1];

export const nameStep = {
  key: 'name',
  question: 'What should we call you?',
  hint: 'Your full name, as it appears on your licence.',
  validate: value => value.trim().length >= 2 ? '' : 'Enter your name.',
  input: {type: 'text', autoComplete: 'name', autoCapitalize: 'words', placeholder: 'Full name', maxLength: 80, spellCheck: false},
};
export const phoneInput = {type: 'tel', inputMode: 'tel', autoComplete: 'tel', placeholder: '07700 900123', maxLength: 20};
export const regInput = {type: 'text', autoComplete: 'off', autoCapitalize: 'characters', autoCorrect: 'off', spellCheck: false, placeholder: 'AB12 CDE', maxLength: 10};

export function Wordmark({className}) {
  return <span className={cn('text-[13px] font-semibold tracking-[0.28em] text-foreground/90', className)}>FLEET</span>;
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

// One question per screen. Steps: {key, question, hint, validate(value) => error string, input, plate?}
export function StepFlow({steps, onComplete, onExit, finishLabel = 'Continue', footnote}) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [values, setValues] = useState(() => Object.fromEntries(steps.map(step => [step.key, ''])));
  const [error, setError] = useState('');
  const step = steps[index];
  const last = index === steps.length - 1;
  const multi = steps.length > 1;

  function submit(event) {
    event.preventDefault();
    const problem = step.validate(values[step.key]);
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    if (last) {
      onComplete(values);
      return;
    }
    setDirection(1);
    setIndex(index + 1);
  }

  function back() {
    setError('');
    if (index === 0) {
      onExit?.();
      return;
    }
    setDirection(-1);
    setIndex(index - 1);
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
    'aria-describedby': error ? `${step.key}-error` : `${step.key}-hint`,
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
            <p id={`${step.key}-hint`} className="mt-3 text-[15px] leading-relaxed text-pretty text-muted-foreground">{step.hint}</p>

            <div className="mt-9">
              {step.plate ? <PlateField {...field} error={error} /> : (
                <Input
                  {...field}
                  aria-invalid={Boolean(error)}
                  className="h-14 rounded-xl border-input bg-card px-4 text-lg shadow-none placeholder:text-muted-foreground/60 md:text-lg dark:bg-card"
                />
              )}
              <FieldError id={`${step.key}-error`} error={error} />
            </div>
          </motion.div>
        </AnimatePresence>

        <div className="mt-auto pt-8">
          <PrimaryButton type="submit">
            <span className="font-semibold">{last ? finishLabel : 'Continue'}</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </PrimaryButton>
          {footnote && <p className="mt-4 text-center text-xs text-muted-foreground">{footnote}</p>}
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
        <p className="mt-4 max-w-[30ch] text-[15px] leading-relaxed text-pretty text-muted-foreground">
          MOT, parking tickets and fines in one place, with a text before anything is due.
        </p>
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
