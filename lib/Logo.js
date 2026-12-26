"use client";

// 2026-12 — marca nova (redesign 60-30-10, logo "A · Alvo" aprovado pelo Felipe no protótipo):
// ladrilho Azul Lago Fundo (#142B4D) com anéis abertos brancos e o centro + flecha em Laranja
// Colete (#FF6A13) = "meta acertada". Nome escrito "zmeta." em minúsculo, com o ponto laranja.
// Os anéis e a flecha são traços simples (sem gradiente/<defs>), então várias instâncias na mesma
// tela não brigam por id — o bug antigo de gradiente escondido (2026-10) deixa de existir.
// `compact` = só o símbolo. `onDark` = nome em branco (usar sobre fundo escuro fixo).
export function LogoMark({ size = 38, className = "" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className={`shrink-0 ${className}`} aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="120" rx="27" fill="#142B4D" />
      <g transform="translate(18 18) scale(.7)" fill="none" strokeLinecap="round">
        <path d="M60 16a44 44 0 1 0 44 44" stroke="#fff" strokeWidth="11" />
        <path d="M60 38a22 22 0 1 0 22 22" stroke="#fff" strokeWidth="11" />
        <circle cx="60" cy="60" r="9" fill="#FF6A13" />
        <path d="M76 44L102 18" stroke="#FF6A13" strokeWidth="11" />
        <path d="M90 16h14v14" stroke="#FF6A13" strokeWidth="11" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export default function Logo({ size = "md", compact = false, onDark = false }) {
  const dims = { sm: 30, md: 38, lg: 56 }[size] || 38;
  const text = { sm: "text-lg", md: "text-2xl", lg: "text-4xl" }[size] || "text-2xl";
  return (
    <div className="flex items-center gap-2.5 select-none">
      <LogoMark size={dims} className="dark:ring-1 dark:ring-white/10 rounded-[27%]" />
      {!compact && (
        <span className={`font-black tracking-[-0.04em] leading-none ${text} ${onDark ? "text-white" : "text-navy"}`}>
          zmeta<span className="text-gold">.</span>
        </span>
      )}
    </div>
  );
}
