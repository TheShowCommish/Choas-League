import "./cartoons.css";

/**
 * A looping cartoon for each season title, keyed by ESPN team id like
 * SEASON_TITLES. Plain SVG moved by cartoons.css, so nothing ships to the
 * client. Each drawing also reads as a still, for reduced motion.
 */

type Kids = { children?: React.ReactNode };

/** Placed by (x, y), animated by class. The class always pivots on (x, y). */
function At({ x, y, c, children }: { x: number; y: number; c?: string } & Kids) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={c}>{children}</g>
    </g>
  );
}

const SKIN = "#f2c39b";
const INK = "#1b1d2a";

/** A little person standing on (0, 0), 68 units tall. */
function Guy({ shirt, pants = "#2c3350", skin = SKIN, mood = "flat", walk, armL, armR, head, torso, hat, holdL, holdR, noArmL }: {
  shirt: string; pants?: string; skin?: string; mood?: "happy" | "flat" | "sad";
  walk?: string; armL?: string; armR?: string; head?: string; torso?: string;
  hat?: React.ReactNode; holdL?: React.ReactNode; holdR?: React.ReactNode; noArmL?: boolean;
}) {
  const mouth = { happy: "M-4 4 Q0 9 4 4", flat: "M-3 5 H3", sad: "M-4 7 Q0 2 4 7" }[mood];
  const limb = { strokeWidth: 7, strokeLinecap: "round" as const };
  return (
    <g>
      <At x={-4} y={-23} c={walk && `ct-leg-a ${walk}`}><path d="M0 0V19" stroke={pants} {...limb} /></At>
      <At x={4} y={-23} c={walk && `ct-leg-b ${walk}`}><path d="M0 0V19" stroke={pants} {...limb} /></At>
      <At x={0} y={-23} c={torso}>
        {!noArmL && <At x={-9} y={-20} c={armL}><path d="M0 0V17" stroke={skin} {...limb} strokeWidth={6} />{holdL}</At>}
        <rect x={-10} y={-25} width={20} height={28} rx={7} fill={shirt} />
        {noArmL && <><circle cx={-10} cy={-18} r={5} fill={shirt} /><circle cx={-13} cy={-17} r={3} fill="#d8443c" /></>}
        <At x={0} y={-25} c={head}>
          <g transform="translate(0 -9)">
            <circle r={11} fill={skin} />
            <circle cx={-4} cy={-1} r={1.6} fill={INK} /><circle cx={4} cy={-1} r={1.6} fill={INK} />
            <path d={mouth} stroke={INK} strokeWidth={1.8} fill="none" strokeLinecap="round" />
            {hat}
          </g>
        </At>
        <At x={9} y={-20} c={armR}><path d="M0 0V17" stroke={skin} {...limb} strokeWidth={6} />{holdR}</At>
      </At>
    </g>
  );
}

function Say({ x, y, w, c, children, fill = "#fff", ink = INK }: { x: number; y: number; w: number; c?: string; fill?: string; ink?: string } & Kids) {
  return (
    <At x={x} y={y} c={c}>
      <rect x={-w / 2} y={-13} width={w} height={26} rx={8} fill={fill} />
      <text y={6} fontSize={17} textAnchor="middle" fill={ink}>{children}</text>
    </At>
  );
}

const Backdrop = ({ sky, ground, y = 150 }: { sky: string; ground: string; y?: number }) => (
  <><rect width={320} height={180} fill={sky} /><rect y={y} width={320} height={180 - y} fill={ground} /></>
);

function Crockpot() {
  return (
    <>
      <Backdrop sky="#7d9bc4" ground="#8a5a3c" y={146} />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <rect key={i} x={i * 42 - 8} y={104} width={39} height={18} fill="#91aed4" />)}
      <At x={294} y={22}>
        <circle r={14} fill="#eee" /><circle r={5} className="crock-alarm" fill="#ff3b30" />
        <g className="crock-beep"><text y={32} fontSize={15} textAnchor="middle" fill="#c4161c">BEEP</text></g>
      </At>
      <g className="crock-smoke">
        {[[132, 0], [186, 1], [160, 2], [112, 3], [206, 4], [146, 5], [176, 6]].map(([x, i]) => (
          <At key={i} x={x} y={88} c={`crock-puff crock-p${i}`}><circle r={24} fill={i % 2 ? "#23252e" : "#353844"} /></At>
        ))}
      </g>
      <g className="crock-pot">
        <rect x={92} y={96} width={136} height={56} rx={16} fill="#b3352c" />
        <rect x={92} y={96} width={136} height={12} rx={6} fill="#d9d9de" />
        <rect x={76} y={114} width={20} height={11} rx={5} fill="#22242e" /><rect x={224} y={114} width={20} height={11} rx={5} fill="#22242e" />
        <circle cx={160} cy={132} r={9} fill="#22242e" /><path d="M160 132L166 126" stroke="#fff" strokeWidth={2.4} />
        <text x={194} y={137} fontSize={11} textAnchor="middle" fill="#fff">HIGH</text>
      </g>
      <At x={96} y={96} c="crock-lid">
        <path d="M0 0Q64 -34 128 0Z" fill="#aeb9cc" opacity={0.95} /><rect x={55} y={-25} width={18} height={10} rx={4} fill="#22242e" />
      </At>
      <At x={160} y={48} c="crock-msg">
        <text y={2} fontSize={38} textAnchor="middle" fill="#ff9d3c">BURNT</text>
        <text y={22} fontSize={14} textAnchor="middle" fill="#fff">since September</text>
      </At>
    </>
  );
}

/** The severed arm: hand at (0, 0), sleeve trailing off. */
const LooseArm = () => (
  <g>
    <path d="M0 0H15" stroke={SKIN} strokeWidth={6} strokeLinecap="round" />
    <path d="M14 0H20" stroke="#5d6b3f" strokeWidth={8} /><circle cx={21} r={3.2} fill="#d8443c" /><circle cx={22} r={1.4} fill="#fff" />
  </g>
);

function Medic() {
  const hedgehog = "M-14 0L14 -28M14 0L-14 -28M0 3V-32";
  return (
    <>
      <Backdrop sky="#7d8791" ground="#b7a681" y={136} />
      <rect y={104} width={320} height={34} fill="#56656f" />
      <path d="M0 112Q20 106 40 112T80 112T120 112T160 112T200 112T240 112T280 112T320 112" stroke="#8fa0aa" strokeWidth={2} fill="none" />
      {[[62, 0], [250, 1], [150, 2]].map(([x, i]) => (
        <At key={i} x={x} y={128} c={`med-boom med-b${i}`}>
          <path d="M-22 0L-26 -26L-10 -18L-6 -46L6 -22L20 -40L18 -14L30 -10L22 0Z" fill="#ff9d3c" /><path d="M-10 0L-10 -14L0 -26L8 -12L12 0Z" fill="#ffe08a" />
        </At>
      ))}
      <g stroke="#3a3f46" strokeWidth={6} strokeLinecap="round"><path d={hedgehog} transform="translate(34 146)" /><path d={hedgehog} transform="translate(286 142)" /></g>
      <g stroke="#ffe9b0" strokeWidth={2}><path className="med-shot" d="M0 58H26" /><path className="med-shot med-shot2" d="M0 84H20" /></g>
      <At x={192} y={163} c="med-ground"><g transform="scale(1.55)"><LooseArm /></g></At>
      <At x={0} y={166} c="med-walk">
        <g transform="scale(1.55)"><Guy
          shirt="#5d6b3f" pants="#4c5834" noArmL walk="med-legs" torso="med-bend" head="med-look" armR="med-arm"
          holdR={<At x={0} y={18} c="med-held"><g transform="rotate(35)"><LooseArm /></g></At>}
          hat={<g><path d="M-14 -2Q-13 -16 0 -16T14 -2Z" fill="#4c5834" /><circle cy={-9} r={5.5} fill="#fff" /><path d="M0 -12.5V-5.5M-3.5 -9H3.5" stroke="#d8443c" strokeWidth={2.4} /></g>}
        /></g>
      </At>
      <Say x={160} y={30} w={96} c="med-say">Found it!</Say>
    </>
  );
}

function Coaster() {
  return (
    <>
      <Backdrop sky="#4a86c5" ground="#5a9a4c" y={150} />
      <g stroke="#e8edf5" strokeWidth={2} opacity={0.55}>{[30, 60, 90, 120, 150, 180, 210, 240, 270, 300].map((x) => <path key={x} d={`M${x} 150V${x < 90 ? 112 - x * 0.8 : x < 170 ? 40 + (x - 90) * 0.75 : x < 230 ? 100 - (x - 170) * 0.67 : 60 + (x - 230) * 0.33}`} />)}</g>
      <path d="M0 112L90 40L170 100L230 60L320 90" stroke="#d8443c" strokeWidth={6} fill="none" strokeLinejoin="round" />
      <g className="coast-train">
        {[0, -25, -50].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <circle cx={0} cy={-17} r={5} fill={SKIN} /><path d="M-4 -19L-8 -29M4 -19L8 -29" stroke={SKIN} strokeWidth={3} strokeLinecap="round" />
            <rect x={-11} y={-14} width={22} height={12} rx={4} fill="#ffc93c" />
          </g>
        ))}
      </g>
      {/* the height check */}
      <rect x={166} y={72} width={6} height={96} fill="#7a4b2b" />
      <rect x={104} y={86} width={66} height={7} rx={3} fill="#ffc93c" />
      <rect x={110} y={48} width={100} height={30} rx={5} fill="#fff" />
      <text x={160} y={60} fontSize={11} textAnchor="middle" fill={INK}>YOU MUST BE</text>
      <text x={160} y={73} fontSize={11} textAnchor="middle" fill={INK}>THIS TALL</text>
      <At x={228} y={168}>
        <Guy shirt="#d8443c" pants="#22242e" head="coast-shake" armL="coast-point" hat={<path d="M-12 -5Q-11 -14 0 -14T12 -5H-17Z" fill="#d8443c" />} />
      </At>
      <At x={146} y={168} c="coast-mess">
        <path d="M-24 0L-20 -5H20L24 0Z" fill="#d9b382" /><path d="M-20 -5L-29 -24H9L20 -5Z" fill="#e8c79a" />
        <ellipse cx={4} cy={2} rx={21} ry={6} fill="#c8371f" /><ellipse cx={2} cy={0} rx={17} ry={5} fill="#ffc93c" />
        <circle cx={-6} r={2.6} fill="#a3271a" /><circle cx={3} cy={2} r={2.6} fill="#a3271a" /><circle cx={11} cy={-1} r={2.6} fill="#a3271a" />
      </At>
      <At x={0} y={168} c="coast-kid">
        <g className="coast-turn">
          <g className="coast-hop">
            <g transform="scale(0.8)">
              <Guy shirt="#ffc93c" pants="#3057c9" mood="sad" walk="coast-legs" head="coast-head" armL="coast-arm" armR="coast-arm" hat={<>
                <circle r={11} fill="#ff3b30" className="coast-mad" />
                <path d="M-11 -3Q-10 -14 0 -14T11 -3Q4 -8 -11 -3Z" fill="#6b3f1f" />
                <path d="M-7 -5L-2 -3M7 -5L2 -3" stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
                <g className="coast-steam"><circle cx={-15} cy={-12} r={4} fill="#fff" /><circle cx={15} cy={-12} r={4} fill="#fff" /><circle cx={-20} cy={-19} r={5} fill="#fff" /><circle cx={20} cy={-19} r={5} fill="#fff" /></g>
              </>} />
              <g className="coast-box"><rect x={-19} y={-9} width={38} height={9} rx={1.5} fill="#e8c79a" stroke="#b98a52" strokeWidth={1.2} /><text y={-1.6} fontSize={8} textAnchor="middle" fill="#c8371f">PIZZA</text></g>
            </g>
          </g>
        </g>
      </At>
      <Say x={262} y={84} w={64} c="coast-nope">Nope.</Say>
    </>
  );
}

const Glove = ({ fill }: { fill: string }) => (
  <g><rect x={-120} y={-8} width={100} height={16} fill={SKIN} /><rect x={-32} y={-13} width={14} height={26} rx={3} fill="#fff" /><rect x={-20} y={-17} width={40} height={34} rx={15} fill={fill} /><rect x={-10} y={-21} width={22} height={13} rx={6} fill={fill} stroke="#0003" /></g>
);

function PunchingBag() {
  return (
    <>
      <Backdrop sky="#33293f" ground="#5b4636" y={156} />
      <path d="M0 40H320M0 66H320" stroke="#d8443c" strokeWidth={4} opacity={0.4} />
      <At x={160} y={-6} c="punch-bag">
        <path d="M0 0V32M-16 46L0 30L16 46" stroke="#c4c8d2" strokeWidth={3} fill="none" />
        <clipPath id="bag"><rect x={-30} y={44} width={60} height={104} rx={14} /></clipPath>
        <g clipPath="url(#bag)"><rect x={-30} y={44} width={20} height={104} fill="#009246" /><rect x={-10} y={44} width={20} height={104} fill="#fff" /><rect x={10} y={44} width={20} height={104} fill="#ce2b37" /></g>
        <g stroke={INK} strokeWidth={3.4} strokeLinecap="round"><path d="M-16 78L-7 87M-7 78L-16 87" /><path d="M7 78L16 87M16 78L7 87" /></g>
        <path d="M-10 107Q-5 100 0 107T10 107" stroke={INK} strokeWidth={3.4} fill="none" strokeLinecap="round" />
        <g transform="rotate(-28 14 70)"><rect x={4} y={66} width={22} height={8} rx={3} fill="#f5d6a8" /></g>
      </At>
      <At x={106} y={100} c="punch-l"><Glove fill="#2f6fe0" /></At>
      <g transform="translate(214 88) scale(-1 1)"><g className="punch-r"><Glove fill="#ffb300" /></g></g>
      <At x={98} y={42} c="punch-pow1"><text fontSize={30} textAnchor="middle" fill="#ffc93c">POW!</text></At>
      <At x={234} y={48} c="punch-pow2"><text fontSize={30} textAnchor="middle" fill="#ff9d3c">OOF!</text></At>
    </>
  );
}

function Overthinker() {
  const colors = ["#d8443c", "#2f6fe0", "#24a35a", "#ffc93c", "#ff9d3c", "#b36bff", "#3cc8d8"];
  return (
    <>
      <Backdrop sky="#2b2450" ground="#4a3a78" y={156} />
      <At x={124} y={74} c="think-orbit">
        {colors.map((c, i) => (
          <g key={c} transform={`rotate(${(i * 360) / 7}) translate(0 -57)`}>
            <path d="M-13 -9L-6 -13H6L13 -9L10 -1L7 -3V12H-7V-3L-10 -1Z" fill={c} /><text y={7} fontSize={11} textAnchor="middle" fill="#fff">QB</text>
          </g>
        ))}
      </At>
      {/* thinking so hard it goes off */}
      <path d="M100 168V134Q100 112 124 112T148 134V168Z" fill="#6f4fe0" />
      <At x={124} y={108} c="think-head">
        <circle cy={-32} r={31} fill={SKIN} /><circle cy={-32} r={31} fill="#ff3b30" className="think-red" />
        <path d="M-31 -36Q-30 -64 0 -64T31 -36Q14 -52 -31 -36Z" fill="#3b2a20" />
        <circle cx={-10} cy={-31} r={5.5} fill="#fff" /><circle cx={10} cy={-31} r={5.5} fill="#fff" /><circle cx={-9} cy={-32} r={2.4} fill={INK} className="think-eyes" /><circle cx={11} cy={-32} r={2.4} fill={INK} className="think-eyes" />
        <path d="M-9 -14Q-4 -19 0 -14T9 -14" stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" />
      </At>
      <At x={124} y={74} c="think-boom">
        <path d="M-46 0L-26 -12L-34 -36L-10 -26L0 -52L12 -28L36 -38L28 -12L50 0L28 12L36 34L10 24L0 44L-10 24L-34 34L-26 12Z" fill="#ff9d3c" />
        <text y={8} fontSize={24} textAnchor="middle" fill={INK}>POP</text>
      </At>
      {/* the coin that would like the job */}
      <At x={258} y={104} c="think-coin"><circle r={27} fill="#ffc93c" /><circle r={21} fill="none" stroke="#c98d12" strokeWidth={2.5} /><circle cx={-7} cy={-5} r={2.4} fill={INK} /><circle cx={7} cy={-5} r={2.4} fill={INK} /><path d="M-7 5Q0 12 7 5" stroke={INK} strokeWidth={2.4} fill="none" strokeLinecap="round" /><path d="M-4 20H4L6 38L0 45L-6 38Z" fill="#d8443c" /></At>
      <Say x={258} y={34} w={92} c="think-say">Hire me.</Say>
    </>
  );
}

function Escape() {
  const hat = <g><rect x={-17} y={-3} width={34} height={5} rx={2.5} fill="#6b3f1f" /><path d="M-10 -2V-11Q0 -17 10 -11V-2Z" fill="#8a5429" /></g>;
  return (
    <>
      <Backdrop sky="#4b3a28" ground="#2e2318" y={160} />
      <g stroke="#3b2d1f" strokeWidth={3}><path d="M0 40H320M0 80H320M0 120H320M50 0V40M130 0V40M210 0V40M90 40V80M170 40V80M250 40V80M50 80V120M130 80V120M210 80V120M90 120V160M170 120V160" /></g>
      <rect x={212} width={108} height={160} fill="#f1b04c" opacity={0.85} />
      <At x={0} y={160} c="esc-hero">
        <g className="esc-slide"><Guy shirt="#e6d3a8" pants="#6b4a2c" mood="sad" walk="esc-legs" armL="esc-reach" armR="esc-other" hat={<g transform="translate(0 -8)" className="esc-worn">{hat}</g>} /></g>
      </At>
      <At x={186} y={158} c="esc-hat">{hat}</At>
      <At x={0} y={118} c="esc-boulder"><g className="esc-roll"><circle r={42} fill="#8b8378" /><path d="M-24 -20L-8 -10L-14 6M10 -30L16 -12M8 16L24 10M-20 24L-4 28" stroke="#5f594f" strokeWidth={4} fill="none" strokeLinecap="round" /></g></At>
      <At x={196} y={0} c="esc-door"><rect y={-8} width={26} height={168} fill="#6e665b" /><path d="M0 40H26M0 84H26M0 124H26" stroke="#4c463d" strokeWidth={3} /></At>
      <rect x={188} width={42} height={16} fill="#5a5247" />
    </>
  );
}

function Feast() {
  return (
    <>
      <Backdrop sky="#5c2b2b" ground="#7d4a2a" y={150} />
      <path d="M0 0H320V20Q300 34 280 20T240 20T200 20T160 20T120 20T80 20T40 20T0 20Z" fill="#8c3a34" />
      <At x={96} y={166} c="feast-man">
        <g transform="scale(1.35)"><Guy shirt="#3aa76d" mood="happy" armR="feast-arm" head="feast-chew"
          holdR={<g transform="translate(0 18) rotate(65)"><path d="M0 4V-12" stroke="#f4ead6" strokeWidth={5} strokeLinecap="round" /><g className="feast-bite"><ellipse cy={-22} rx={11} ry={14} fill="#a65a24" /></g></g>}
          hat={<path d="M-7 10H7L10 24H-10Z" fill="#fff" />} /></g>
      </At>
      <At x={0} y={150} c="feast-beast">
        {/* a drumstick, bigger, with opinions */}
        <path d="M44 -44L86 -20" stroke="#f4ead6" strokeWidth={16} strokeLinecap="round" /><circle cx={90} cy={-26} r={9} fill="#f4ead6" /><circle cx={84} cy={-11} r={9} fill="#f4ead6" />
        <g className="feast-jaw"><path d="M52 -46Q46 4 0 6Q-40 4 -50 -28L10 -42Z" fill="#8a4719" /><path d="M-48 -27L-39 -41L-29 -31L-20 -45L-9 -35L0 -48L10 -40" fill="#fff" /></g>
        <g className="feast-top"><path d="M54 -48Q56 -112 4 -114Q-46 -112 -54 -58L10 -44Z" fill="#b5652a" /><path d="M-52 -58L-42 -44L-32 -54L-22 -40L-11 -50L0 -37L10 -46" fill="#fff" /><circle cx={-14} cy={-86} r={9} fill="#fff" /><circle cx={-18} cy={-85} r={4} fill={INK} /><path d="M-27 -101L-6 -94" stroke={INK} strokeWidth={4} strokeLinecap="round" /></g>
      </At>
      <Say x={92} y={42} w={62} c="feast-yum">Yum!</Say>
      <Say x={112} y={56} w={74} c="feast-burp" fill="#ffc93c">BURP</Say>
    </>
  );
}

const Target = ({ x, children }: { x: number } & Kids) => (
  <g transform={`translate(${x} 152)`}>
    <path d="M0 0V-24" stroke="#7a4b2b" strokeWidth={6} />
    <g transform="translate(0 -56)"><rect x={-29} y={-34} width={58} height={70} rx={8} fill="#f6efe0" />{children}</g>
  </g>
);

function Sniper() {
  return (
    <>
      <Backdrop sky="#28506b" ground="#8c5a36" y={150} />
      <path d="M0 0H320V16H0Z" fill="#d8443c" /><path d="M20 0H50V22H20ZM80 0H110V22H80ZM140 0H170V22H140ZM200 0H230V22H200ZM260 0H290V22H260Z" fill="#fff" />
      <Target x={72}>
        <path d="M0 -26L7 -10L24 -9L11 2L15 19L0 10L-15 19L-11 2L-24 -9L-7 -10Z" fill="#ffb300" className="snipe-star" /><text y={32} fontSize={12} textAnchor="middle" fill={INK}>STUD</text>
      </Target>
      <Target x={240}>
        <circle cy={-10} r={15} fill={SKIN} /><path d="M-15 -14H15" stroke="#fff" strokeWidth={7} /><path d="M-7 -7L-2 -3M-2 -7L-7 -3M3 -7L8 -3M8 -7L3 -3" stroke={INK} strokeWidth={1.8} /><path d="M-5 1Q0 -3 5 1" stroke={INK} strokeWidth={1.8} fill="none" />
        <path d="M22 -20V20M16 -20H28" stroke="#9b6a3a" strokeWidth={3.5} strokeLinecap="round" /><text x={-2} y={32} fontSize={12} textAnchor="middle" fill={INK}>DUD</text>
      </Target>
      <At x={240} y={88} c="snipe-splat"><path d="M0 -24L6 -10L22 -17L14 -3L28 6L12 9L14 24L0 13L-13 25L-12 9L-28 7L-14 -3L-21 -18L-6 -10Z" fill="#24d07a" /></At>
      <At x={0} y={0} c="snipe-aim"><circle r={36} fill="#ff3b3014" stroke="#ff3b30" strokeWidth={4} /><path d="M-46 0H-14M14 0H46M0 -46V-14M0 14V46" stroke="#ff3b30" strokeWidth={3} /><circle r={2.6} fill="#ff3b30" /></At>
      <Say x={156} y={62} w={100} c="snipe-hit" fill="#24d07a">Nailed it!</Say>
    </>
  );
}

function Auction() {
  // a haircut like a fresh paintbrush
  const bristles = <g><path d="M-11 -2L-14 -29L-10 -27L-7 -32L-3 -28L1 -33L5 -28L9 -32L14 -28L11 -2Q0 -9 -11 -2Z" fill="#c9893f" /><path d="M-8 -8L-10 -24M-3 -9L-4 -25M3 -9L3 -26M8 -8L9 -25" stroke="#8a5621" strokeWidth={1.6} strokeLinecap="round" /></g>;
  const paddle = <g transform="translate(0 17)"><path d="M0 0V12" stroke="#8a5a3c" strokeWidth={4} /><circle cy={24} r={14} fill="#fff" stroke="#2f6fe0" strokeWidth={3} /><text y={-18} transform="rotate(180)" fontSize={15} textAnchor="middle" fill="#2f6fe0">$</text></g>;
  return (
    <>
      <Backdrop sky="#4a2740" ground="#6b4a34" y={152} />
      <path d="M0 0H26Q32 80 14 152H0ZM320 0H294Q288 80 306 152H320Z" fill="#8c2f45" />
      <At x={66} y={150}><Guy shirt="#22242e" armR="auc-gavel" holdR={<g transform="translate(0 18)"><path d="M0 0V14" stroke="#c98d4a" strokeWidth={4} /><rect x={-13} y={12} width={26} height={13} rx={4} fill="#c98d4a" /></g>} hat={<path d="M-11 -2Q-10 -15 0 -13T11 -2Q0 -9 -11 -2Z" fill="#e8e8ee" />} /></At>
      <path d="M44 122H92L88 166H48Z" fill="#8a5a3c" /><rect x={40} y={116} width={66} height={9} rx={3} fill="#a9714a" />
      <At x={166} y={168}><Guy shirt="#ff9d3c" mood="happy" armR="auc-win" holdR={<g className="auc-prize"><ellipse cy={26} rx={8} ry={13} fill="#8a4719" /><path d="M0 20V32M-3 23H3M-3 26H3M-3 29H3" stroke="#fff" strokeWidth={1.6} /></g>} /></At>
      <At x={248} y={168} c="auc-jump"><Guy shirt="#2f6fe0" mood="sad" hat={bristles} armL="auc-up" armR="auc-up2" holdL={paddle} holdR={paddle} /></At>
      <Say x={118} y={42} w={72} c="auc-sold" fill="#ffc93c">SOLD!</Say>
      <Say x={234} y={42} w={104} c="auc-me">Me! Me! Me!</Say>
      <Say x={250} y={52} w={92} c="auc-why">Why me?!</Say>
      <Say x={250} y={42} w={96} c="auc-again">Next one!</Say>
    </>
  );
}

function PaperChampion() {
  return (
    <>
      <Backdrop sky="#4f7fb5" ground="#4b8a4a" y={156} />
      <rect className="paper-gloom" width={320} height={180} fill="#1d2636" />
      <path d="M70 142H250V172H70Z" fill="#d6a73a" /><text x={160} y={164} fontSize={20} textAnchor="middle" fill={INK}>AUGUST CHAMPION</text>
      <At x={160} y={142}><Guy shirt="#8e3fb5" mood="happy" head="paper-head" armL="paper-arm" armR="paper-arm2" /></At>
      {/* notebook-paper trophy */}
      <At x={160} y={80} c="paper-cup">
        <path d="M-6 0V-9H6V0ZM-13 4H13V-2H-13Z" fill="#fff" /><path d="M-18 -40H18Q18 -10 0 -9Q-18 -10 -18 -40Z" fill="#fff" /><path d="M-18 -34H-26Q-26 -20 -14 -18M18 -34H26Q26 -20 14 -18" stroke="#fff" strokeWidth={4} fill="none" /><path d="M-17 -33H17M-16 -26H16M-13 -19H13" stroke="#8fb7e8" strokeWidth={1.6} /><path d="M-10 -40V-13" stroke="#f29a9a" strokeWidth={1.4} />
      </At>
      <g className="paper-rain" stroke="#a9d3ff" strokeWidth={2.6} strokeLinecap="round">
        {[[90, 0], [112, 1], [132, 2], [154, 0], [174, 1], [196, 2], [216, 0], [236, 1]].map(([x, i]) => <path key={x} className={`paper-drop paper-d${i}`} d={`M${x} 48V60`} />)}
      </g>
      <At x={0} y={34} c="paper-cloud"><path d="M-66 12Q-84 10 -78 -6Q-70 -22 -50 -14Q-40 -36 -12 -28Q12 -42 32 -22Q62 -26 66 -4Q82 12 56 14Z" fill="#59647a" /></At>
    </>
  );
}

function FinalBoss() {
  const hero = (shirt: string) => <g transform="scale(0.62)"><Guy shirt={shirt} walk="boss-legs" armR="boss-sword" holdR={<path d="M0 17V48M-7 24H7" stroke="#dfe6f2" strokeWidth={4} strokeLinecap="round" />} /></g>;
  return (
    <>
      <Backdrop sky="#241238" ground="#4a1f2f" y={152} />
      <path d="M0 152L30 104L52 152ZM270 152L300 90L330 152Z" fill="#371a45" />
      <rect x={84} y={10} width={152} height={12} rx={3} fill="#000" /><rect x={86} y={12} width={148} height={8} rx={2} fill="#ff3b30" className="boss-hp" /><text x={76} y={22} fontSize={16} textAnchor="end" fill="#fff">BOSS</text>
      <At x={214} y={156} c="boss-body">
        <path d="M-32 0V-16H-10V0ZM10 0V-16H32V0Z" fill="#3b7d2f" />
        <path d="M-46 -12Q-54 -110 0 -112T46 -12Q0 0 -46 -12Z" fill="#59b347" /><ellipse cy={-34} rx={26} ry={23} fill="#a5e08d" />
        <path d="M-34 -96L-46 -126L-18 -108ZM34 -96L46 -126L18 -108Z" fill="#f4ead6" />
        <path d="M-26 -90L-7 -82M26 -90L7 -82" stroke={INK} strokeWidth={5} strokeLinecap="round" /><circle cx={-15} cy={-78} r={6.5} fill="#ffe34d" /><circle cx={15} cy={-78} r={6.5} fill="#ffe34d" /><circle cx={-17} cy={-78} r={2.8} fill={INK} /><circle cx={13} cy={-78} r={2.8} fill={INK} />
        <path d="M-20 -64H20L14 -55L8 -64L2 -55L-4 -64L-10 -55L-16 -64Z" fill="#fff" />
        <path d="M-24 -112L-16 -126L-8 -116L0 -130L8 -116L16 -126L24 -112Z" fill="#ffc93c" />
        <At x={42} y={-56}><path d="M0 0Q22 12 12 34" stroke="#3b7d2f" strokeWidth={16} fill="none" strokeLinecap="round" /></At>
        <At x={-40} y={-58} c="boss-swat"><path d="M0 0Q-20 14 -14 38" stroke="#3b7d2f" strokeWidth={17} fill="none" strokeLinecap="round" /><path d="M-22 44L-24 53M-14 47V56M-6 44L-3 53" stroke="#f4ead6" strokeWidth={4} strokeLinecap="round" /></At>
      </At>
      <At x={0} y={164} c="boss-hero boss-h1">{hero("#2f6fe0")}</At>
      <At x={0} y={164} c="boss-hero boss-h2">{hero("#ff9d3c")}</At>
      <At x={134} y={104} c="boss-pow"><path d="M0 -24L6 -9L22 -13L12 1L22 14L5 11L0 25L-6 11L-22 14L-12 1L-22 -13L-6 -9Z" fill="#ffe34d" /></At>
    </>
  );
}

function SureThing() {
  return (
    <>
      <Backdrop sky="#3a4150" ground="#565f70" y={150} />
      <path d="M0 156H320V174H0Z" fill="#a33a3a" /><path d="M0 156H320M0 174H320" stroke="#d6a73a" strokeWidth={2.4} />
      <g>
        <rect x={194} y={100} width={122} height={44} rx={4} fill="#6e4a30" />
        {[215, 255, 295].map((x, i) => (
          <g key={x}>
            <At x={x} y={92}><circle r={12} fill={SKIN} /><circle cx={-4} cy={-1} r={1.6} fill={INK} /><circle cx={4} cy={-1} r={1.6} fill={INK} /><path d="M-3 5H3" stroke={INK} strokeWidth={1.8} /></At>
            <At x={x} y={100} c={`khaki-card khaki-c${i}`}><path d="M0 0V-34" stroke="#c98d4a" strokeWidth={4} /><rect x={-16} y={-62} width={32} height={32} rx={4} fill="#fff" /><text y={-38} fontSize={24} textAnchor="middle" fill={INK}>7</text></At>
          </g>
        ))}
        <rect x={194} y={104} width={122} height={40} rx={4} fill="#6e4a30" /><text x={255} y={130} fontSize={16} textAnchor="middle" fill="#fff">JUDGES</text>
      </g>
      {/* nobody in them. they don't need anybody. */}
      <At x={0} y={168} c="khaki-walk">
        <g className="khaki-bob">
          <At x={10} y={-72} c="ct-leg-b khaki-legs"><path d="M-12 0H12L10 62H-9Z" fill="#b89a63" /><path d="M-10 62H16Q17 70 10 70H-10Z" fill="#5b3a22" /></At>
          <At x={-8} y={-72} c="ct-leg-a khaki-legs"><path d="M-12 0H13L10 62H-9Z" fill="#d3b67c" /><path d="M1 4V60" stroke="#b89a63" strokeWidth={2} /><path d="M-10 62H16Q17 70 10 70H-10Z" fill="#6f4a2d" /></At>
          <path d="M-22 -96H24L23 -66H-21Z" fill="#d3b67c" /><rect x={-23} y={-100} width={48} height={9} rx={2} fill="#5b3a22" /><rect x={-4} y={-101} width={12} height={11} rx={2} fill="#d6a73a" /><path d="M-18 -86L-11 -74M20 -86L14 -74" stroke="#b89a63" strokeWidth={2.4} />
        </g>
      </At>
      <At x={136} y={54} c="khaki-shine"><path d="M0 -15L4 -4L15 0L4 4L0 15L-4 4L-15 0L-4 -4Z" fill="#fff" /></At>
      <Say x={92} y={32} w={100} c="khaki-say">Solid. Fine.</Say>
    </>
  );
}

const CARTOONS: Record<number, { art: () => React.ReactNode; label: string }> = {
  1: { art: Crockpot, label: "A crockpot opens and burnt smoke pours out" },
  2: { art: Medic, label: "A one-armed medic finds the missing arm on a beach" },
  3: { art: Coaster, label: "A small child is turned away from a roller coaster, slams a pizza on the ground and storms off" },
  4: { art: PunchingBag, label: "A punching bag gets hit from both sides" },
  5: { art: Overthinker, label: "A head pops from thinking about seven quarterbacks while a coin applies for the job" },
  7: { art: Escape, label: "An explorer outruns a boulder and slides under a closing door" },
  8: { art: Sniper, label: "A scope skips the stud and hits the dud" },
  9: { art: Auction, label: "A bidder waves two paddles and loses anyway" },
  10: { art: Feast, label: "A man eats a drumstick, then a giant drumstick eats the man" },
  11: { art: PaperChampion, label: "A paper trophy goes soggy in the rain" },
  12: { art: FinalBoss, label: "A giant boss swats away one challenger after another" },
  13: { art: SureThing, label: "A pair of khakis walks past judges and scores straight sevens" },
};

export function Cartoon({ teamId }: { teamId: number }) {
  const toon = CARTOONS[teamId];
  if (!toon) return null;
  return <svg className="toon" viewBox="0 0 320 180" role="img" aria-label={toon.label}>{toon.art()}</svg>;
}
