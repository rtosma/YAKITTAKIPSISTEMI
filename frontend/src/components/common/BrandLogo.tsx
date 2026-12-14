/** Marka logosu (public/logo.png). Boyut ve zemin `className` ile verilir. */
export function BrandLogo({ className = '' }: { className?: string }) {
  return (
    <div className={`bg-white border border-slate-200 flex items-center justify-center shrink-0 ${className}`}>
      <img src="/logo.png" alt="" className="w-[90%] h-[90%] object-contain" />
    </div>
  );
}
