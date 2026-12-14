import { Star } from "lucide-react";

/** Distintivo de «oportunidad top»: índice comercial 65 o más (ubicación, tamaño y valor excepcionales). */
export default function TopStar({ label = false, className = "" }: { label?: boolean; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-principal px-1.5 py-0.5 text-[11px] font-semibold text-[#f3d27a] ${className}`}
      title="Oportunidad top: mejor ubicación, tamaño y valor (índice comercial 65 o más)"
    >
      <Star className="h-3 w-3 fill-current" aria-hidden />
      {label ? <span>Oportunidad top</span> : <span className="sr-only">Oportunidad top</span>}
    </span>
  );
}
