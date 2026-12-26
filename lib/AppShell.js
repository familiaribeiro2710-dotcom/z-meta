"use client";
import { useState, useEffect, useRef, createContext, useContext } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Sun, Moon, SunMoon, Plus } from "lucide-react";
import { supabase } from "./supabaseClient";
import Logo from "./Logo";
import EditProfile from "./EditProfile";
import NotificationBell from "./PushNotifications";
import { SavedNoticeProvider } from "./SavedNotice";
import { useThemeToggle } from "./ThemeContext";
import { clearPersistedNav } from "./usePersistentState";
import { usePullToRefresh, PullIndicator } from "./PullToRefresh";

function initials(name) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] || "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

// 2026-09-26 (pedido do Felipe, mockup MOCKUP_TEMA_AUTOMATICO.html, opção A): o ícone de tema
// deixou de ser um toggle claro/escuro e passou a abrir um popover com 3 opções — Claro, Escuro e
// Automático (segue o tema do aparelho, ver lib/ThemeContext.js). O popover é ancorado na borda
// direita do CONTAINER do header (não no botão), com largura limitada a 100vw-1.5rem: no celular o
// botão fica no meio da barra (sino/avatar/Sair à direita) e um popover alinhado a ele vazaria pela
// esquerda da tela em aparelhos estreitos (320–375px).
const THEME_OPTIONS = [
  { key: "light", label: "Claro", Icon: Sun },
  { key: "dark", label: "Escuro", Icon: Moon },
  { key: "system", label: "Automático", Icon: SunMoon },
];

// 2026-11-28 (redesign v2, protótipo "Z Meta — Protótipo Redesign", opção escolhida pelo Felipe):
// navegação flutuante. Celular = cápsula de vidro solta da borda embaixo (some ao rolar pra baixo,
// volta ao rolar pra cima); md+ = dock centralizado embaixo, mesmo estilo. O fundo dourado da aba
// ativa desliza até ela (mede o botão ativo). Substitui o trilho/menu lateral de 2026-10-12.
function FloatingTabs({ tabs, activeTab, onTabChange, mobile }) {
  const rowRef = useRef(null);
  const [ind, setInd] = useState(null);
  useEffect(() => {
    function measure() {
      const row = rowRef.current;
      if (!row) return;
      const el = row.querySelector('[data-active="true"]');
      if (!el || el.offsetParent === null) { setInd(null); return; }
      setInd({ left: el.offsetLeft, width: el.offsetWidth });
      // se a barra rola na horizontal (muitas abas), mantém a aba ativa à vista
      if (row.scrollWidth > row.clientWidth) {
        const l = el.offsetLeft, r = l + el.offsetWidth;
        if (l < row.scrollLeft) row.scrollTo({ left: l - 8, behavior: "smooth" });
        else if (r > row.scrollLeft + row.clientWidth) row.scrollTo({ left: r - row.clientWidth + 8, behavior: "smooth" });
      }
    }
    measure();
    const t = setTimeout(measure, 300); // fonte/ícones terminando de carregar
    window.addEventListener("resize", measure);
    return () => { clearTimeout(t); window.removeEventListener("resize", measure); };
  }, [activeTab, tabs]);
  const list = mobile ? tabs.filter((t) => !t.hideOnMobile) : tabs;
  return (
    <div ref={rowRef} className="relative flex overflow-x-auto scrollbar-hide">
      {ind && (
        <span
          aria-hidden="true"
          className="absolute top-0 bottom-0 rounded-[18px] bg-goldsoft transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ left: ind.left, width: ind.width }}
        />
      )}
      {list.map((t) => {
        const on = activeTab === t.key;
        return (
          <button
            key={t.key}
            data-active={on ? "true" : "false"}
            onClick={() => onTabChange(t.key)}
            aria-current={on ? "page" : undefined}
            className={`${!mobile && t.hideOnMobile ? "hidden lg:flex" : "flex"} relative z-[1] shrink-0 ${mobile ? "flex-1 min-w-[64px]" : "w-[88px]"} h-14 flex-col items-center justify-center gap-0.5 text-[10.5px] ${mobile ? "" : "lg:text-[11.5px]"} font-bold transition-colors active:scale-95 ${on ? "nav-on text-navy" : "text-muted hover:text-navy"}`}
          >
            {t.Icon && <t.Icon size={20} className={`nav-ico shrink-0 ${on ? "text-goldtext" : ""}`} />}
            <span className="truncate max-w-full px-1 leading-tight">{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

// Botão flutuante de ação rápida (celular) — uma tela registra a própria ação enquanto está aberta
// com useShellFab({ key, label, onClick, Icon? }); null = sem botão. Hoje só o colaborador de
// vestuário (Início, mês atual) registra "Lançar venda de hoje".
const ShellFabContext = createContext(null);
export function useShellFab(action) {
  const setFab = useContext(ShellFabContext);
  const ref = useRef(action);
  ref.current = action;
  const key = action ? action.key : null;
  useEffect(() => {
    if (!setFab) return;
    setFab(key ? { key, label: ref.current.label, Icon: ref.current.Icon, onClick: () => ref.current && ref.current.onClick() } : null);
    return () => setFab(null);
  }, [setFab, key]);
}

export default function AppShell({ userName, userId, userUsername, userAvatarUrl, onNameChange, onAvatarChange, tabs, activeTab, onTabChange, children }) {
  const router = useRouter();
  const { pull, refreshing } = usePullToRefresh();
  const [profileOpen, setProfileOpen] = useState(false);
  const { theme, preference, setPreference } = useThemeToggle(userId);
  const [themeOpen, setThemeOpen] = useState(false);
  const themeBtnRef = useRef(null);
  const themePopRef = useRef(null);
  const CurrentThemeIcon = (THEME_OPTIONS.find((o) => o.key === preference) || THEME_OPTIONS[2]).Icon;
  const [fab, setFab] = useState(null);
  // celular: a barra flutuante some ao rolar pra baixo (mais espaço de leitura) e volta ao rolar
  // pra cima ou perto do topo/fim da página
  const [navHidden, setNavHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    function onScroll() {
      const y = window.scrollY;
      const d = y - last;
      if (Math.abs(d) < 8) return;
      const nearEnd = window.innerHeight + y >= document.documentElement.scrollHeight - 40;
      setNavHidden(d > 0 && y > 80 && !nearEnd);
      last = y;
    }
    // 2026-11-28 (pedido do Felipe: "a barra flutuante fica atrapalhando algumas áreas"): no
    // desktop o dock também some ao rolar pra baixo, e volta ao rolar pra cima, perto do fim da
    // página ou quando o mouse chega na faixa de baixo da tela.
    function onMove(e) {
      if (e.clientY > window.innerHeight - 110) setNavHidden(false);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("mousemove", onMove);
    };
  }, []);
  useEffect(() => { setNavHidden(false); }, [activeTab]);
  // 2026-12: atalho pra trocar de aba a partir de dentro de uma tela (ex.: botão "Cadastrar metas"
  // do herocard de mês sem metas) sem passar setTab por props — dispara
  // window.dispatchEvent(new CustomEvent("zmeta:goto-tab", { detail: "metas" })).
  useEffect(() => {
    const go = (e) => { if (onTabChange && tabs?.some((t) => t.key === e.detail)) onTabChange(e.detail); };
    window.addEventListener("zmeta:goto-tab", go);
    return () => window.removeEventListener("zmeta:goto-tab", go);
  }, [tabs, onTabChange]);
  // aba salva (usePersistentState) que não existe mais pra esse papel → volta pra primeira
  useEffect(() => {
    if (tabs?.length && activeTab && onTabChange && !tabs.some((t) => t.key === activeTab)) onTabChange(tabs[0].key);
  }, [tabs, activeTab, onTabChange]);

  useEffect(() => {
    if (!themeOpen) return;
    function onDown(e) {
      if (themePopRef.current?.contains(e.target) || themeBtnRef.current?.contains(e.target)) return;
      setThemeOpen(false);
    }
    function onKey(e) { if (e.key === "Escape") setThemeOpen(false); }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [themeOpen]);

  async function handleSignOut() {
    await supabase.auth.signOut();
    clearPersistedNav();
    router.replace("/login");
  }

  // 2026-10-12 — redesign (mockup MOCKUP_REDESIGN.html, aprovado pelo Felipe). A navegação muda
  // por aparelho, mesmas abas em todos:
  // - celular (< md): barra inferior fixa, ao alcance do polegar (rola na horizontal se tiver
  //   muita aba); abas com hideOnMobile (Pipeline) não aparecem nela.
  // - iPad em pé / janela média (md, sem ser lg paisagem): trilho lateral só com ícone + rótulo
  //   curto; hideOnMobile continua escondida (mesma régua de antes: iPad em pé = mobile).
  // - desktop / iPad deitado (lg:landscape): menu lateral completo com logo e "Sair".
  // O cabeçalho do topo fica só com aparência / sino / perfil (e o título da aba no md+).
  const activeLabel = tabs?.find((t) => t.key === activeTab)?.label;
  return (
    <SavedNoticeProvider>
    <ShellFabContext.Provider value={setFab}>
    <div className="min-h-screen">

      <div>
        {/* 2026-12-07: no iPad (app instalado) o header ficava colado no topo, embaixo da barra de status,
            e o iPadOS 26 aplica ali o desfoque de borda do sistema — header "ofuscado". Agora ele
            respeita a área segura no md+ (env()=0 no navegador do computador → igual a antes). */}
        <header className="sticky top-0 md:top-[calc(env(safe-area-inset-top)+0.75rem)] md:mt-[calc(env(safe-area-inset-top)+0.75rem)] z-10 bg-paper/85 md:bg-surface/80 backdrop-blur-xl border-b md:border border-line md:mx-4 md:rounded-2xl md:shadow-soft pt-[env(safe-area-inset-top)] md:pt-0">
          <div className="relative max-w-6xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-3">
              <Logo size="sm" />
              {tabs && activeLabel && <p className="hidden md:block text-sm font-bold text-muted truncate border-l border-line pl-3">{activeLabel}</p>}
            </div>
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              ref={themeBtnRef}
              onClick={() => setThemeOpen((v) => !v)}
              className={`p-1.5 rounded-full border transition-colors shrink-0 ${themeOpen ? "border-gold text-gold" : "border-line text-muted hover:border-gold hover:text-gold"}`}
              title="Aparência"
              aria-label="Aparência"
              aria-haspopup="true"
              aria-expanded={themeOpen}
            >
              <CurrentThemeIcon size={16} />
            </button>
            <NotificationBell userId={userId} />
            <div className="relative shrink-0">
              <button
                onClick={() => setProfileOpen((v) => !v)}
                className="flex items-center gap-2 hover:opacity-80 transition-opacity"
                title="Meu perfil"
              >
                {userAvatarUrl ? (
                  <img
                    src={userAvatarUrl}
                    alt={userName}
                    className="w-8 h-8 rounded-full object-cover shrink-0 border border-line"
                  />
                ) : (
                  <div className="flex items-center justify-center w-8 h-8 rounded-full bg-goldsoft text-goldtext text-xs font-extrabold shrink-0">
                    {initials(userName)}
                  </div>
                )}
                <span className="text-xs text-muted hidden sm:inline font-medium max-w-[140px] truncate">{userName}</span>
              </button>
              {profileOpen && userId && (
                <EditProfile
                  userId={userId}
                  currentName={userName}
                  currentUsername={userUsername}
                  currentAvatarUrl={userAvatarUrl}
                  onNameChange={(name) => { onNameChange && onNameChange(name); }}
                  onAvatarChange={(url) => { onAvatarChange && onAvatarChange(url); }}
                  onClose={() => setProfileOpen(false)}
                />
              )}
            </div>
            <button
              onClick={handleSignOut}
              className="flex items-center gap-1 text-[11px] sm:text-xs font-bold text-muted hover:text-danger transition-colors shrink-0 whitespace-nowrap"
              aria-label="Sair"
            >
              <LogOut size={15} /> <span className="hidden sm:inline">Sair</span>
            </button>
            </div>
          {themeOpen && (
            <div
              ref={themePopRef}
              role="menu"
              className="absolute right-3 sm:right-4 top-full mt-1 z-30 w-[min(17rem,calc(100vw-1.5rem))] rounded-2xl border border-line bg-surface shadow-xl p-2.5 animate-fadeUp"
            >
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted px-1 pb-2">Aparência</p>
              <div className="grid grid-cols-3 gap-1.5">
                {THEME_OPTIONS.map(({ key, label, Icon }) => {
                  const selected = preference === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      onClick={() => { setPreference(key); setThemeOpen(false); }}
                      className={`min-w-0 flex flex-col items-center gap-1 rounded-xl border-2 px-1 py-2.5 text-[11px] font-bold transition-colors ${
                        selected ? "border-gold bg-gold/10 text-navy" : "border-line text-muted hover:text-navy hover:border-gold/50"
                      }`}
                    >
                      <Icon size={18} className="shrink-0" />
                      <span className="truncate max-w-full">{label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[10.5px] text-muted px-1 pt-2 leading-snug">
                {preference === "system"
                  ? `Seguindo o aparelho (agora: ${theme === "dark" ? "escuro" : "claro"}).`
                  : "Fixo, independente do tema do aparelho."}
              </p>
            </div>
          )}
          </div>
        </header>
        <PullIndicator pull={pull} refreshing={refreshing} />
        <main
          className={`page-enter max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-6 overflow-x-hidden ${tabs ? "pb-40 md:pb-32" : ""}`}
          // só translada enquanto o dedo está puxando (sem modal aberto); em repouso fica sem
          // transform — modais filhos usam position:fixed (regra de ouro das animações)
          style={pull > 0 ? { transform: `translateY(${pull * 0.6}px)` } : undefined}
        >
          {children}
        </main>
      </div>

      {tabs && (
        <nav
          aria-label="Navegação"
          className={`md:hidden fixed left-3 right-3 bottom-[calc(env(safe-area-inset-bottom)+12px)] z-20 rounded-[24px] p-1.5 bg-surface/80 backdrop-blur-xl border border-line shadow-[0_18px_40px_-16px_rgba(20,43,77,0.4)] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${navHidden ? "translate-y-[140%]" : ""}`}
        >
          <FloatingTabs tabs={tabs} activeTab={activeTab} onTabChange={onTabChange} mobile />
        </nav>
      )}
      {tabs && (
        <nav
          aria-label="Navegação"
          className={`hidden md:block fixed left-1/2 -translate-x-1/2 bottom-5 z-20 max-w-[calc(100vw-2rem)] rounded-[26px] p-1.5 bg-surface/80 backdrop-blur-xl border border-line shadow-[0_18px_40px_-16px_rgba(20,43,77,0.4)] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${navHidden ? "translate-y-[160%]" : ""}`}
        >
          <FloatingTabs tabs={tabs} activeTab={activeTab} onTabChange={onTabChange} />
        </nav>
      )}
      {tabs && fab && (
        <button
          type="button"
          aria-label={fab.label}
          title={fab.label}
          onClick={fab.onClick}
          className={`md:hidden fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+96px)] z-20 w-14 h-14 rounded-full flex items-center justify-center text-white shadow-popgold active:scale-90 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] animate-pop ${navHidden ? "translate-y-[180%]" : ""}`}
          style={{ background: "#FF6A13" }}
        >
          {fab.Icon ? <fab.Icon size={24} /> : <Plus size={24} strokeWidth={2.4} />}
        </button>
      )}
    </div>
    </ShellFabContext.Provider>
    </SavedNoticeProvider>
  );
}
