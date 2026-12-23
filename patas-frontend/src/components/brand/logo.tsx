// The mark: a house plate with ears. Its two screws are the eyes.
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 44" aria-hidden="true" className={className}>
      <path
        d="M5 21 6.6 4.9C6.8 2.7 9.4 1.8 11 3.3L20 12h8l9-8.7c1.6-1.5 4.2-.6 4.4 1.6L43 21Z"
        fill="#fff"
      />
      <rect x="2" y="11" width="44" height="28" rx="7" fill="#fff" />
      <rect
        x="5.2"
        y="14.2"
        width="37.6"
        height="21.6"
        rx="4.5"
        fill="none"
        stroke="#0f4c5c"
        strokeWidth="1.8"
      />
      <circle cx="14.5" cy="23" r="3.4" fill="#0f4c5c" />
      <circle cx="33.5" cy="23" r="3.4" fill="#0f4c5c" />
      <path
        d="m12.7 24.5 3.6-3M31.7 21.5l3.6 3"
        stroke="#fff"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <path
        d="M20.5 28.5h7V34a3.5 3.5 0 0 1-7 0Z"
        transform="translate(0 1)"
        fill="#f7a3a8"
      />
      <path
        d="M21.7 24h4.6c1 0 1.5 1.1.9 1.9l-2.3 2.7a1.2 1.2 0 0 1-1.8 0l-2.3-2.7c-.6-.8-.1-1.9.9-1.9Z"
        fill="#10272e"
      />
      <path
        d="M17.5 29.7c2 1.5 4.6 1.5 6.5-.4 1.9 1.9 4.5 1.9 6.5.4"
        fill="none"
        stroke="#10272e"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark className="h-10 w-11" />
      <span className="font-sign text-[2rem] font-extrabold leading-none text-white">
        Patas
      </span>
    </span>
  );
}
