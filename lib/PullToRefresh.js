"use client";
// Puxar pra atualizar (2026-12-06, pedido do Felipe, mockup aprovado — artboards PuxarA..D).
// Só no app instalado (tela inicial / modo standalone): no navegador comum o próprio Safari/Chrome
// já tem esse gesto e os dois brigariam. No topo da página, arrastar pra baixo mostra o anel
// dourado ("Puxe para atualizar" → "Solte para atualizar"); soltando além do limite, recarrega.
// Como a aba/sub-aba/loja ficam salvas (lib/usePersistentState.js), a pessoa volta exatamente
// onde estava. Não dispara com modal aberto nem em gesto horizontal (Pipeline, carrosséis).
import { useEffect, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";

const LIMIT = 72; // px puxados (já amortecidos) pra liberar o "solte"
const MAX = 130;

function isStandalone() {
  if (typeof window === "undefined") return false;
  return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
}

export function usePullToRefresh() {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const st = useRef({ y: null, x: 0, cur: 0, armed: false });
  const refreshingRef = useRef(false);

  useEffect(() => {
    if (!isStandalone()) return;
    const s = st.current;

    function modalOpen() {
      return !!document.querySelector('[role="dialog"], .fixed.inset-0');
    }
    function onStart(e) {
      if (refreshingRef.current || window.scrollY > 0 || e.touches.length !== 1 || modalOpen()) { s.y = null; return; }
      s.y = e.touches[0].clientY;
      s.x = e.touches[0].clientX;
      s.cur = 0;
      s.armed = false;
    }
    function onMove(e) {
      if (s.y == null) return;
      const dy = e.touches[0].clientY - s.y;
      const dx = Math.abs(e.touches[0].clientX - s.x);
      if (dy <= 0 || dx > dy || window.scrollY > 0) {
        if (s.cur) { s.cur = 0; setPull(0); }
        if (dx > 12 && dx > dy) s.y = null; // gesto horizontal — não é com a gente
        return;
      }
      if (e.cancelable && dy > 6) e.preventDefault();
      s.cur = Math.min(MAX, dy * 0.5);
      if (!s.armed && s.cur >= LIMIT) {
        s.armed = true;
        if (navigator.vibrate) navigator.vibrate(8);
      } else if (s.armed && s.cur < LIMIT) {
        s.armed = false;
      }
      setPull(s.cur);
    }
    function onEnd() {
      if (s.y == null) return;
      s.y = null;
      if (s.cur >= LIMIT) {
        refreshingRef.current = true;
        setRefreshing(true);
        setPull(64);
        setTimeout(() => window.location.reload(), 450);
      } else {
        setPull(0);
      }
      s.cur = 0;
    }
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  return { pull, refreshing };
}

export function PullIndicator({ pull, refreshing }) {
  if (!pull && !refreshing) return null;
  const ready = refreshing || pull >= LIMIT;
  const progress = Math.min(1, pull / LIMIT);
  const C = 2 * Math.PI * 18;
  return (
    <div
      className="fixed left-0 right-0 z-30 flex flex-col items-center gap-1.5 pointer-events-none"
      style={{ top: `calc(env(safe-area-inset-top) + ${Math.max(8, pull - 52)}px)`, transition: pull === 0 ? "top .25s ease" : "none" }}
      aria-live="polite"
    >
      <div className="relative w-11 h-11 rounded-full bg-surface shadow-xl border border-line grid place-items-center">
        <svg width="44" height="44" viewBox="0 0 44 44" className={`absolute inset-0 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true">
          {ready && !refreshing ? (
            <circle cx="22" cy="22" r="20" fill="#c9a15a" />
          ) : (
            <>
              <circle cx="22" cy="22" r="18" fill="none" stroke="currentColor" strokeWidth="3" className="text-line" />
              <circle
                cx="22" cy="22" r="18" fill="none" stroke="#c9a15a" strokeWidth="3" strokeLinecap="round"
                strokeDasharray={refreshing ? `${C * 0.3} ${C}` : C}
                strokeDashoffset={refreshing ? 0 : C * (1 - progress)}
                transform="rotate(-90 22 22)"
              />
            </>
          )}
        </svg>
        {!refreshing && (
          <ArrowDown size={18} className={`relative transition-transform duration-200 ${ready ? "rotate-180 text-navyfixed" : "text-goldtext"}`} />
        )}
      </div>
      <span className="text-[11px] font-bold text-navy bg-surface/90 rounded-full px-2.5 py-0.5 shadow">
        {refreshing ? "Atualizando…" : ready ? "Solte para atualizar" : "Puxe para atualizar"}
      </span>
    </div>
  );
}
