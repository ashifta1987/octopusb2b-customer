/** Octo's face — the one mark used in the banner, chat bubbles and empty states. */
export function OctoAvatar({ className = "size-12 sm:size-16" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" className={className + " shrink-0"}>
      <circle cx="32" cy="32" r="31" fill="#3689e3" stroke="#86caff" />
      <path
        fill="white"
        d="M16 32a16 16 0 0 1 32 0c0 6 2 8 6 9-1 5-7 6-11 2-1 6-7 8-11 2-4 6-10 4-11-2-4 4-10 3-11-2 4-1 6-3 6-9Z"
      />
      <g fill="#142750">
        <circle cx="26" cy="31" r="2.3" />
        <circle cx="38" cy="31" r="2.3" />
      </g>
      <path d="M29 36q3 3 6 0" fill="none" stroke="#142750" strokeWidth="2" strokeLinecap="round" />
      <path fill="#b9faff" d="m49 8 1.8 5.2L56 15l-5.2 1.8L49 22l-1.8-5.2L42 15l5.2-1.8Z" />
    </svg>
  );
}

export function OctoBanner({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="relative isolate flex items-center gap-4 overflow-hidden bg-linear-to-br from-navy via-[#123f78] to-[#1760ac] px-5 py-6 text-white sm:gap-5 sm:px-8 sm:py-8">
      <div
        aria-hidden="true"
        className="absolute -right-12 -top-32 -z-10 size-72 rounded-full border border-white/15 shadow-[0_0_0_32px_#ffffff08,0_0_0_66px_#ffffff08]"
      />
      <div
        aria-hidden="true"
        className="absolute -bottom-24 left-1/3 -z-10 size-56 rounded-full bg-[#4aa3ff]/20 blur-3xl"
      />
      <span className="relative">
        <OctoAvatar />
        <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full border-2 border-[#15467f] bg-emerald-400" />
      </span>
      <div>
        <h1 className="bg-transparent! p-0! text-2xl! font-bold sm:text-3xl!">{title}</h1>
        <p className="mt-1.5 text-sm leading-5 text-blue-100">{subtitle}</p>
      </div>
    </div>
  );
}
