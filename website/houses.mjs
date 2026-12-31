/**
 * The houses of the street (#598), one per app, drawn for the website: each shows what its app is for.
 * 120 x 150, standing on the lower edge. Colours come from style.css: `h-wall` (the app's own colour),
 * `h-shade`, `h-paper`, `h-gold`, `h-window` (lit at night).
 */
export const houses = {
  // A filing cabinet with a letter on top.
  ablago: `
    <g transform="rotate(-9 62 30)"><rect class="h-gold" x="42" y="8" width="38" height="50" rx="3"/>
      <path class="h-line-dark" d="M50 20h22M50 28h15"/></g>
    <rect class="h-wall" x="12" y="42" width="96" height="108" rx="4"/>
    <rect class="h-shade" x="20" y="51" width="80" height="26" rx="2"/>
    <rect class="h-shade" x="20" y="83" width="80" height="26" rx="2"/>
    <rect class="h-shade" x="20" y="115" width="80" height="26" rx="2"/>
    <rect class="h-window" x="46" y="57" width="28" height="9" rx="1"/>
    <rect class="h-window" x="46" y="89" width="28" height="9" rx="1"/>
    <rect class="h-window" x="46" y="121" width="28" height="9" rx="1"/>
    <path class="h-line" d="M52 72h16M52 104h16M52 136h16"/>`,
  // A small shop with an awning and pages on its front.
  domuspagina: `
    <rect class="h-wall" x="10" y="62" width="100" height="88"/>
    <path class="h-shade" d="M10 62 18 44H102L110 62Z"/>
    <path class="h-paper" d="M4 62H22V76a9 9 0 0 1-18 0ZM41 62H60V76a9.500 9.500 0 0 1-19 0ZM79 62H98V76a9.500 9.500 0 0 1-19 0Z"/>
    <path class="h-gold" d="M22 62H41V76a9.500 9.500 0 0 1-19 0ZM60 62H79V76a9.500 9.500 0 0 1-19 0ZM98 62H116V76a9 9 0 0 1-18 0Z"/>
    <rect class="h-window" x="19" y="94" width="24" height="32" rx="1"/>
    <rect class="h-window" x="48" y="94" width="24" height="32" rx="1"/>
    <path class="h-line-dark" d="M24 102h14M24 109h14M24 116h8M53 102h14M53 109h9"/>
    <path class="h-shade" d="M79 150V94H102V150Z"/><circle class="h-gold" cx="84" cy="123" r="2.200"/>`,
  // A chest with a roof, a coin dropping in.
  domusarca: `
    <circle class="h-gold" cx="60" cy="26" r="13"/><path class="h-line-dark" d="M60 20v12"/>
    <path class="h-wall" d="M6 78 60 46 114 78Z"/>
    <path class="h-shade" d="M49 52.500 60 46 71 52.500V56H49Z"/>
    <rect class="h-wall" x="14" y="78" width="92" height="72"/>
    <path class="h-shade" d="M14 78H106V90H14Z"/>
    <rect class="h-window" x="23" y="101" width="18" height="20" rx="1"/>
    <rect class="h-window" x="79" y="101" width="18" height="20" rx="1"/>
    <rect class="h-gold" x="50" y="82" width="20" height="24" rx="3"/>
    <circle class="h-dark" cx="60" cy="92" r="3"/><path class="h-line-dark" d="M60 93v6"/>
    <path class="h-shade" d="M50 150V120H70V150Z"/>`,
  // A gatehouse: two towers, an arch, a shield above it.
  custoshome: `
    <path class="h-wall" d="M6 150V34H12V42H18V34H24V42H30V34H36V150ZM84 150V34H90V42H96V34H102V42H108V34H114V150Z"/>
    <rect class="h-wall" x="34" y="62" width="52" height="88"/>
    <path class="h-shade" d="M34 62H86V70H34Z"/>
    <path class="h-window" d="M44 150V120a16 16 0 0 1 32 0V150Z"/>
    <path class="h-line-dark" d="M52 107V150M60 104V150M68 107V150M44 126H76M44 138H76"/>
    <path class="h-paper h-shield" d="M60 50 76 56V70C76 81 69 87 60 91 51 87 44 81 44 70V56Z"/>
    <path class="h-line-wall" d="M53 70 58.500 76 68 64"/>
    <rect class="h-window" x="17" y="58" width="8" height="18" rx="4"/>
    <rect class="h-window" x="95" y="58" width="8" height="18" rx="4"/>
    <rect class="h-window" x="17" y="96" width="8" height="18" rx="4"/>
    <rect class="h-window" x="95" y="96" width="8" height="18" rx="4"/>`,
  // A home that speaks: the windows are a sound wave.
  domusvox: `
    <rect class="h-shade" x="84" y="32" width="12" height="34"/>
    <path class="h-wall" d="M8 78 60 28 112 78Z"/>
    <rect class="h-wall" x="16" y="76" width="88" height="74"/>
    <rect class="h-window" x="27" y="92" width="9" height="20" rx="4.500"/>
    <rect class="h-window" x="42" y="80" width="9" height="44" rx="4.500"/>
    <rect class="h-window" x="57" y="66" width="9" height="72" rx="4.500"/>
    <rect class="h-window" x="72" y="82" width="9" height="40" rx="4.500"/>
    <rect class="h-window" x="87" y="94" width="9" height="16" rx="4.500"/>`,
  // A tower of servers.
  "netcup-ccp": `
    <path class="h-line-wall" d="M60 40V18"/><circle class="h-gold" cx="60" cy="15" r="4"/>
    <rect class="h-wall" x="26" y="38" width="68" height="112" rx="3"/>
    <path class="h-shade" d="M33 47H87V63H33ZM33 69H87V85H33ZM33 91H87V107H33ZM33 113H87V129H33Z"/>
    <path class="h-line" d="M58 55H81M58 77H81M58 99H81M58 121H81"/>
    <circle class="h-window" cx="41" cy="55" r="3"/><circle class="h-window" cx="50" cy="55" r="3"/>
    <circle class="h-window" cx="41" cy="77" r="3"/><circle class="h-gold" cx="50" cy="77" r="3"/>
    <circle class="h-window" cx="41" cy="99" r="3"/><circle class="h-window" cx="50" cy="99" r="3"/>
    <circle class="h-gold" cx="41" cy="121" r="3"/><circle class="h-window" cx="50" cy="121" r="3"/>
    <path class="h-shade" d="M50 150V136H70V150Z"/>`,
  // A workshop that measures the distance to a wall.
  laserlog: `
    <path class="h-wall" d="M4 150V92L24 76V92L44 76V92L64 76V150Z"/>
    <rect class="h-window" x="13" y="104" width="16" height="13" rx="1"/>
    <path class="h-shade" d="M14 150V126H30V150Z"/>
    <rect class="h-paper" x="42" y="103" width="22" height="14" rx="2"/>
    <path class="h-beam" d="M64 110H101"/><circle class="h-gold" cx="102" cy="110" r="4.500"/>
    <rect class="h-wall" x="105" y="70" width="9" height="80"/>`,
};
