// The Drush Hour blocks logo, drawn in white for the dark Admin menu (canvas Admin boards, 4 Dec 2026:
// "make the logo white instead of having this white background"). The letter cut-outs take the menu colour.
export function AdminLogo({ className, ink = "#FFFFFF", cut = "#0F172A" }: { className?: string; ink?: string; cut?: string }) {
  return (
    <svg viewBox="0 -50 1788 340" role="img" aria-label="Drush Hour" className={className}>
      <g>
        <rect x="0" y="0" width="186" height="290" fill={ink}/>
        <circle cx="82.0" cy="165" r="70" fill={cut}/>
        <rect x="164" y="-50" width="22" height="51" fill={ink}/>
        <rect x="204" y="0" width="150" height="290" fill={ink}/>
        <path d="M266 294V165A70 70 0 0 1 336 95H358V294Z" fill={cut}/>
        <rect x="372" y="0" width="186" height="290" fill={ink}/>
        <path d="M395.0 -4V165A70 70 0 0 0 535.0 165V-4Z" fill={cut}/>
        <rect x="576" y="0" width="176" height="290" fill={ink}/>
        <circle cx="664.0" cy="165" r="70" fill={cut}/>
        <rect x="593.0" y="154.0" width="142" height="22" fill={ink}/>
        <rect x="664.0" y="124.0" width="89.0" height="30" fill={cut}/>
        <rect x="575" y="176.0" width="89.0" height="30" fill={cut}/>
        <rect x="770" y="0" width="186" height="290" fill={ink}/>
        <path d="M793.0 294V165A70 70 0 0 1 933.0 165V294Z" fill={cut}/>
        <rect x="770" y="-50" width="22" height="51" fill={ink}/>
        <rect x="1026" y="0" width="186" height="290" fill={ink}/>
        <path d="M1049.0 294V165A70 70 0 0 1 1189.0 165V294Z" fill={cut}/>
        <rect x="1026" y="-50" width="22" height="51" fill={ink}/>
        <rect x="1230" y="0" width="186" height="290" fill={ink}/>
        <circle cx="1323.0" cy="165" r="70" fill={cut}/>
        <path d="M1323.0 165V119M1323.0 165L1304.0 198" fill="none" stroke={ink} strokeWidth="13" strokeLinecap="round"/>
        <circle cx="1323.0" cy="165" r="10" fill={ink}/>
        <rect x="1434" y="0" width="186" height="290" fill={ink}/>
        <path d="M1457.0 -4V165A70 70 0 0 0 1597.0 165V-4Z" fill={cut}/>
        <rect x="1638" y="0" width="150" height="290" fill={ink}/>
        <path d="M1700 294V165A70 70 0 0 1 1770 95H1792V294Z" fill={cut}/>
      </g>
    </svg>
  );
}
