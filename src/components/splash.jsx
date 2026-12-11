import {useEffect, useState} from 'react';
import {Mascot} from '@/components/brand';

// Launch splash, from the website's preloader: an orange grid draws, the mascot pops in, a counter reaches 100%,
// an orange disc fills the screen, then the splash fades to reveal the app. Runs every time the app opens
// (about 2 s). Skipped when the device asks for reduced motion.
export function Splash() {
  const [phase, setPhase] = useState(() => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'done' : 'draw'));
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (phase === 'done') return;
    const start = performance.now();
    let raf = 0;
    const tick = now => {
      const p = Math.min(1, (now - start) / 1150);
      setCount(Math.round(100 * (1 - (1 - p) ** 2)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const timers = [
      setTimeout(() => setPhase('spread'), 1250),
      setTimeout(() => setPhase('out'), 1750),
      setTimeout(() => setPhase('done'), 2000),
    ];
    return () => { cancelAnimationFrame(raf); timers.forEach(clearTimeout); };
  }, []);

  if (phase === 'done') return null;
  return (
    <div className={`f-splash ${phase === 'out' ? 'is-spread is-out' : `is-${phase}`}`} role="status" aria-live="polite">
      <div className="f-splash-stage">
        <svg viewBox="0 0 120 120" className="f-splash-grid" aria-hidden="true">
          <line x1="40" y1="4" x2="40" y2="116" pathLength={1} />
          <line x1="80" y1="4" x2="80" y2="116" pathLength={1} />
          <line x1="4" y1="40" x2="116" y2="40" pathLength={1} />
          <line x1="4" y1="80" x2="116" y2="80" pathLength={1} />
        </svg>
        <Mascot className="f-splash-mascot" face="#ef6b32" />
      </div>
      <p className="f-splash-label">Organising your car<span className="f-splash-count">{count}%</span></p>
      <span className="f-splash-spread" aria-hidden="true" />
    </div>
  );
}
