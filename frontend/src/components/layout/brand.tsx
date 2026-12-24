/**
 * Marca de IOTER Taller.
 * Signo: estructura metálica (dos montantes y un dintel sobre placa).
 * Un solo color, sin degradados ni sombras.
 */
export function BrandMark({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden focusable="false">
      <path
        d="M3 5h18M3 19h18M8 5v14M16 5v14M8 12h8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="square"
      />
    </svg>
  );
}

/**
 * Lockup horizontal. `surface` = sobre fondo claro (texto de tinta);
 * `sidebar` = sobre la barra oscura (texto claro).
 */
export function BrandLockup({
  variant = "surface",
  size = "md",
  className = "",
}: {
  variant?: "surface" | "sidebar";
  size?: "sm" | "md";
  className?: string;
}) {
  const onDark = variant === "sidebar";
  return (
    <span className={`flex items-center gap-2.5 ${className}`}>
      <span className="text-accent">
        <BrandMark className={size === "sm" ? "h-5 w-5" : "h-7 w-7"} />
      </span>
      <span className="flex flex-col leading-none">
        <span
          className={`font-semibold tracking-[0.14em] ${size === "sm" ? "text-[13px]" : "text-[15px]"} ${
            onDark ? "text-on-dark" : "text-foreground"
          }`}
        >
          IOTER
        </span>
        <span
          className={`mt-1 text-[10.5px] font-medium tracking-[0.22em] uppercase ${
            onDark ? "text-on-dark-muted" : "text-muted-foreground"
          }`}
        >
          Taller
        </span>
      </span>
    </span>
  );
}
