// Fleet brand pieces, ported from the website (fleet-site-v2 src/components/illustrations/Mascot.tsx).

/** The Fleet mascot: a friendly front-on car. `face` sets the windscreen colour. */
export function Mascot({face = '#ffffff', lights = '#ffc700', eye = {x: 0, y: 0}, className, style, title}) {
  return (
    <svg viewBox="0 0 120 112" className={className} style={style} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <path d="M26 52 37 20a8 8 0 0 1 7.6-5.5h30.8A8 8 0 0 1 83 20l11 32Z" fill="#020202" stroke="#020202" strokeWidth="4" strokeLinejoin="round" />
      <path d="M35 48 43.4 25.5a4 4 0 0 1 3.8-2.6h25.6a4 4 0 0 1 3.8 2.6L85 48Z" fill={face} stroke="#020202" strokeWidth="3" strokeLinejoin="round" />
      <g fill="#020202">
        <circle cx={51 + eye.x} cy={37 + eye.y} r="5.2" />
        <circle cx={69 + eye.x} cy={37 + eye.y} r="5.2" />
      </g>
      <g fill="#ffffff">
        <circle cx={52.6 + eye.x} cy={35.4 + eye.y} r="1.6" />
        <circle cx={70.6 + eye.x} cy={35.4 + eye.y} r="1.6" />
      </g>
      <rect x="17" y="40" width="12" height="8" rx="3" fill="#020202" />
      <rect x="91" y="40" width="12" height="8" rx="3" fill="#020202" />
      <rect x="8" y="48" width="104" height="44" rx="16" fill="#020202" />
      <circle cx="29" cy="68" r="9.5" fill={lights} stroke="#ffffff" strokeWidth="3" />
      <circle cx="91" cy="68" r="9.5" fill={lights} stroke="#ffffff" strokeWidth="3" />
      <path d="M47 73q13 8 26 0" fill="none" stroke={face} strokeWidth="4" strokeLinecap="round" />
      <rect x="44" y="58" width="32" height="6" rx="3" fill="#ffffff" opacity=".9" />
      <rect x="17" y="88" width="20" height="18" rx="6" fill="#020202" />
      <rect x="83" y="88" width="20" height="18" rx="6" fill="#020202" />
    </svg>
  );
}

/** The Fleet logo mark: three slanted road bars. */
export function FleetMark({className, color = 'currentColor'}) {
  return (
    <svg viewBox="0 0 44 32" className={className} aria-hidden="true">
      <g fill={color}>
        <path d="M9.6 0H40a4 4 0 0 1 3.7 5.5l-.4 1A6 6 0 0 1 37.8 10H7.4A3.2 3.2 0 0 1 4.4 5.6l.6-1.5A6 6 0 0 1 9.6 0Z" />
        <path d="M7 11h22.4a3.6 3.6 0 0 1 3.3 5l-.3.7a6 6 0 0 1-5.5 3.6H4.6a3.2 3.2 0 0 1-3-4.4l.4-1.1A6 6 0 0 1 7 11Z" />
        <path d="M4.4 21.6H15a3.4 3.4 0 0 1 3.1 4.8l-.4.8A8 8 0 0 1 10.4 32H3.2a3.2 3.2 0 0 1-3-4.4l.9-2A6 6 0 0 1 4.4 21.6Z" />
      </g>
    </svg>
  );
}

/** Logo lockup: black badge with the yellow mark, then the wordmark. `size` is the badge diameter in px. */
export function Brand({inverted = false, size = 32, className}) {
  return (
    <span className={className} style={{display: 'inline-flex', alignItems: 'center', gap: size * 0.3, fontFamily: 'var(--font-display)', fontSize: size * 0.68, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1}}>
      <span style={{width: size, height: size, borderRadius: '50%', background: inverted ? '#fff' : '#020202', display: 'grid', placeItems: 'center'}}>
        <FleetMark color={inverted ? '#020202' : '#ffc700'} className="w-[62%]" />
      </span>
      Fleet
    </span>
  );
}
