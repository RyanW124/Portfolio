import { ink } from "@/lib/colors";

/**
 * A small blob peeking out of an empty cardboard box, drawn in the kit's style
 * (3px ink outlines, flat kit colours). Decorative: the empty-state text says it all.
 */
export function EmptyBoxArt({ className }: { className?: string }) {
  const stroke = { stroke: ink.ink, strokeWidth: 3, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  return (
    <svg viewBox="0 0 220 170" className={className} aria-hidden="true" focusable="false">
      {/* ground shadow */}
      <ellipse cx="110" cy="152" rx="78" ry="9" fill={ink.faint} />

      {/* back of the box, seen through the open top */}
      <path d="M58 84 L162 84 L150 70 L70 70 Z" fill="#c98f00" {...stroke} />

      {/* the blob */}
      <g className="motion-safe:animate-[peek_3.2s_ease-in-out_infinite]">
        <path d="M78 104 L78 92 C78 56 142 56 142 92 L142 104 Z" fill={ink.bubble} {...stroke} />
        <circle cx="99" cy="76" r="3.6" fill={ink.ink} />
        <circle cx="121" cy="76" r="3.6" fill={ink.ink} />
        <circle cx="100.3" cy="74.6" r="1.1" fill="#fff" />
        <circle cx="122.3" cy="74.6" r="1.1" fill="#fff" />
        <ellipse cx="91" cy="84" rx="5" ry="3" fill={ink.classB} opacity="0.35" />
        <ellipse cx="129" cy="84" rx="5" ry="3" fill={ink.classB} opacity="0.35" />
        <path d="M106 85 Q110 88.5 114 85" fill="none" {...stroke} strokeWidth={2.5} />
        {/* little hands on the rim */}
        <ellipse cx="84" cy="91" rx="6.5" ry="4.5" fill={ink.bubble} {...stroke} strokeWidth={2.5} />
        <ellipse cx="136" cy="91" rx="6.5" ry="4.5" fill={ink.bubble} {...stroke} strokeWidth={2.5} />
      </g>

      {/* front of the box */}
      <path d="M58 92 L162 92 L162 146 L58 146 Z" fill={ink.sun} {...stroke} />
      {/* open flaps */}
      <path d="M58 92 L34 74 L46 66 L70 84 Z" fill={ink.sun} {...stroke} />
      <path d="M162 92 L186 74 L174 66 L150 84 Z" fill={ink.sun} {...stroke} />
      {/* tape and a "fragile" scribble */}
      <path d="M110 92 L110 112" {...stroke} strokeWidth={2.5} />
      <path d="M74 126 L96 126 M74 133 L90 133" {...stroke} strokeWidth={2.5} opacity="0.55" />

      {/* floating question marks */}
      <g fill={ink.classA} fontFamily="var(--font-bricolage), sans-serif" fontWeight="800">
        <text x="150" y="44" fontSize="26" transform="rotate(12 150 44)">?</text>
        <text x="58" y="50" fontSize="18" transform="rotate(-14 58 50)">?</text>
      </g>
      {/* sparkles */}
      <path d="M182 34 l0 10 M177 39 l10 0" {...stroke} stroke={ink.mint} strokeWidth={2.5} />
      <path d="M36 38 l0 8 M32 42 l8 0" {...stroke} stroke={ink.sun} strokeWidth={2.5} />
    </svg>
  );
}
