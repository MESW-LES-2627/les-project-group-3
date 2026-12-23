// The look of everything pressable. A class builder and not a component, because the
// same look goes on <button>, <Link>, <a> and <label>.
const BASE =
  "inline-flex items-center justify-center gap-2 rounded-[0.625rem] text-center font-bold leading-tight transition-[background-color,border-color,color,transform] duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55 disabled:active:translate-y-0";

const VARIANTS = {
  primary: "bg-petrol text-white hover:bg-petrol-deep",
  // The one thing to do on a petrol ground, and the request to adopt.
  accent: "bg-apricot text-ink hover:bg-apricot-deep",
  secondary:
    "border-[1.5px] border-field bg-surface text-ink hover:border-petrol hover:text-petrol",
  onEnamel: "border-[1.5px] border-white/70 text-white hover:border-white hover:bg-white/10",
  quiet: "text-petrol hover:bg-mist",
  quietDanger: "text-danger hover:bg-danger-soft",
  danger: "bg-danger text-white hover:bg-danger-deep",
  dangerOutline:
    "border-[1.5px] border-danger bg-surface text-danger hover:bg-danger-soft",
} as const;

const SIZES = {
  sm: "min-h-10 px-3.5 text-[0.9375rem]",
  md: "min-h-12 px-5 text-base",
  lg: "min-h-14 px-7 text-lg",
} as const;

export function buttonClass(
  variant: keyof typeof VARIANTS = "primary",
  size: keyof typeof SIZES = "md",
): string {
  return `${BASE} ${VARIANTS[variant]} ${SIZES[size]}`;
}
