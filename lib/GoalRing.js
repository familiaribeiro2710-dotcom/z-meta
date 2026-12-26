"use client";
import { useId } from "react";
import { Check } from "lucide-react";

// 2026-12 (redesign 60-30-10, artboard "ZM6030Anel" do protótipo aprovado): anel do herocard.
// Marca quanto da META DO MÊS (primeira camada, "Meta") já foi vendido — escolha do Felipe.
// Arco fino em Laranja Colete com brilho na ponta; ao bater a Meta o anel fecha, acende e mostra
// o check. Feito pra fundo navy (.hero-card). `tiers` = valores das camadas em qualquer ordem.
export default function GoalRing({ sold, tiers, className = "" }) {
  const rawId = useId().replace(/:/g, "");
  const list = (tiers || []).map(Number).filter((v) => v > 0).sort((a, b) => a - b);
  if (!list.length) return null;
  const meta = list[0];
  const s = Number(sold || 0);
  const ratio = s / meta;
  const done = ratio >= 1;
  const pct = Math.min(100, Math.max(0, Math.floor(ratio * 100)));
  const size = 132;
  const r = size / 2 - 10;
  const C = 2 * Math.PI * r;
  const off = C * (1 - (done ? 1 : pct / 100));
  const fid = `ringGlow-${rawId}`;
  return (
    <div
      className={`relative shrink-0 w-[96px] h-[96px] sm:w-[132px] sm:h-[132px] ${className}`}
      role="img"
      aria-label={done ? "Meta do mês batida" : `${pct}% da Meta do mês`}
    >
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 w-full h-full overflow-visible">
        <defs>
          <filter id={fid} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.10)" strokeWidth="6" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#FF6A13"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={C.toFixed(1)}
          strokeDashoffset={off.toFixed(1)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          filter={`url(#${fid})`}
          className="goal-ring"
          style={{ "--ring-c": `${C.toFixed(1)}px` }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-white">
        {done ? (
          <div className="flex flex-col items-center">
            <span className="w-10 h-10 sm:w-12 sm:h-12 rounded-full grid place-items-center" style={{ background: "rgba(255,106,19,.22)" }}>
              <Check size={22} strokeWidth={3} />
            </span>
            <span className="text-[9px] sm:text-[10px] font-semibold text-white/70 mt-1">Meta batida</span>
          </div>
        ) : (
          <div className="text-center leading-none">
            <span className="text-[24px] sm:text-[32px] font-black tracking-[-0.03em]">{pct}</span>
            <span className="text-[11px] sm:text-[13px] text-white/70">%</span>
            <p className="text-[9px] sm:text-[10px] text-white/70 mt-1">da Meta</p>
          </div>
        )}
      </div>
    </div>
  );
}
