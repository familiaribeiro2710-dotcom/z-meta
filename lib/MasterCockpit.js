"use client";
// 2026-11-28 (redesign do Master Admin, mockup "Master Admin — proposta" no artifact do protótipo,
// aprovado pelo Felipe). Topo da aba Início do Master: em vez de só contar empresas/usuários,
// responde "quanto o Z Meta fatura e o que falta pra faturar".
// FONTES (as mesmas da aba Financeiro, nenhum cálculo paralelo): RPC `admin_financeiro` (usuários,
// valor_por_usuario, desconto por empresa) + `empresa_billing.payment_status` (Stripe) +
// `empresas.is_teste` (coluna nova, 2026-11-28) + atividade das lojas (`allEmpresas`, vinda de
// admin_lojas_health no app/admin/page.js) + `profiles.pending_approval`.
// Quanto cobrar = usuários × valor por usuário − desconto (igual FinanceiroTab).
// MRR = soma do "quanto cobrar" das empresas reais com cobrança `pago` ou `atrasado` (contratadas).
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, FlaskConical } from "lucide-react";
import { supabase } from "./supabaseClient";
import { formatBRL } from "./scoring";
import { firstDayOfMonth, todayStr } from "./date";

const STAGE = {
  sem_preco: { label: "Trial · sem preço", cls: "bg-warn/15 text-warn" },
  preco: { label: "Preço definido", cls: "bg-blue/10 text-blue" },
  link: { label: "Link enviado", cls: "bg-purple/10 text-purple" },
  pago: { label: "Pagando", cls: "bg-success/15 text-success" },
  atrasado: { label: "Atrasado", cls: "bg-danger/10 text-danger" },
  cancelado: { label: "Cancelado", cls: "bg-line text-muted" },
};

function daysSince(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (d.getFullYear() < 1980) return null; // epoch = nunca teve atividade
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
}
function parseNum(s) {
  let t = String(s || "").trim();
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  return parseFloat(t) || 0;
}

export function useMasterBilling() {
  const [state, setState] = useState({ loading: true, rows: [], pending: 0 });
  const reload = async () => {
    const month = firstDayOfMonth(todayStr());
    const { data: fin } = await supabase.rpc("admin_financeiro", { p_month: month });
    const list = fin || [];
    const ids = list.map((r) => r.empresa_id);
    const [{ data: billing }, { data: emps }, { count }] = await Promise.all([
      ids.length ? supabase.from("empresa_billing").select("empresa_id, payment_status, grace_until").in("empresa_id", ids) : Promise.resolve({ data: [] }),
      ids.length ? supabase.from("empresas").select("id, is_teste").in("id", ids) : Promise.resolve({ data: [] }),
      supabase.from("profiles").select("id", { count: "exact", head: true }).eq("pending_approval", true),
    ]);
    const bMap = Object.fromEntries((billing || []).map((b) => [b.empresa_id, b]));
    const tMap = Object.fromEntries((emps || []).map((e) => [e.id, !!e.is_teste]));
    const rows = list.map((r) => {
      const b = bMap[r.empresa_id] || null;
      const vpu = Number(r.valor_por_usuario) || 0;
      const cobrar = Math.max(0, Number(r.usuarios_count) * vpu - Number(r.desconto || 0));
      const ps = b?.payment_status;
      const stage = ps === "pago" ? "pago" : ps === "atrasado" ? "atrasado" : ps === "cancelado" ? "cancelado" : vpu <= 0 ? "sem_preco" : ps === "aguardando_pagamento" ? "link" : "preco";
      return { ...r, cobrar, stage, isTeste: !!tMap[r.empresa_id], graceUntil: b?.grace_until || null };
    });
    setState({ loading: false, rows, pending: count || 0 });
  };
  useEffect(() => { reload(); }, []);
  return { ...state, reload };
}

export default function MasterCockpit({ allEmpresas, onOpenEmpresa, onGoTab }) {
  const { loading, rows, pending } = useMasterBilling();
  const [sim, setSim] = useState("29,90");
  const [simOpen, setSimOpen] = useState(false);

  const activityById = useMemo(() => {
    const m = {};
    (allEmpresas || []).forEach((e) => {
      const ds = (e.lojas || []).filter((l) => l.loja_active).map((l) => daysSince(l.last_activity)).filter((d) => d !== null);
      m[e.empresa_id] = { days: ds.length ? Math.min(...ds) : null, empresa: e };
    });
    return m;
  }, [allEmpresas]);

  if (loading) return <div className="hero-card h-64 animate-pulse" />;

  const real = rows.filter((r) => !r.isTeste);
  const tests = rows.filter((r) => r.isTeste);
  const contracted = real.filter((r) => r.stage === "pago" || r.stage === "atrasado");
  const mrr = contracted.reduce((a, r) => a + r.cobrar, 0);
  const realUsers = real.reduce((a, r) => a + Number(r.usuarios_count || 0), 0);
  const simVal = parseNum(sim);
  const count = (k) => real.filter((r) => r.stage === k).length;
  const late = real.filter((r) => r.stage === "atrasado");
  const act = (r) => activityById[r.empresa_id]?.days ?? null;
  const used7 = real.filter((r) => act(r) !== null && act(r) <= 7).length;

  const alerts = [];
  if (!contracted.length && real.length) {
    alerts.push({ key: "nopay", t: "Nenhuma empresa paga hoje", s: `${real.length} cliente(s) real(is) sem cobrança ativa. MRR R$ 0.`, tone: "warn", go: () => onGoTab("financeiro") });
  }
  late.forEach((r) => alerts.push({ key: "late" + r.empresa_id, t: `${r.empresa_name} está em atraso`, s: r.graceUntil ? `carência até ${new Date(r.graceUntil).toLocaleDateString("pt-BR")}, depois suspende` : "pagamento atrasado", tone: "danger", go: () => onOpenEmpresa(r.empresa_id) }));
  real.filter((r) => r.stage === "sem_preco" && act(r) !== null && act(r) <= 7).forEach((r) =>
    alerts.push({ key: "ready" + r.empresa_id, t: `${r.empresa_name} usa e não paga`, s: `ativa nos últimos 7 dias, ${r.usuarios_count} usuários, sem preço definido`, tone: "gold", go: () => onOpenEmpresa(r.empresa_id) })
  );
  real.filter((r) => act(r) === null).forEach((r) => alerts.push({ key: "never" + r.empresa_id, t: `${r.empresa_name} nunca usou`, s: "nenhuma atividade registrada nas lojas", tone: "danger", go: () => onOpenEmpresa(r.empresa_id) }));
  real.filter((r) => act(r) !== null && act(r) > 7).forEach((r) => alerts.push({ key: "stale" + r.empresa_id, t: `${r.empresa_name} parada há ${act(r)} dias`, s: "sem atividade recente", tone: "warn", go: () => onOpenEmpresa(r.empresa_id) }));
  if (pending > 0) alerts.push({ key: "pend", t: `${pending} cadastro(s) aguardando liberação`, s: "aba Pendentes", tone: "warn", go: () => onGoTab("pendentes") });

  const TONE = { warn: "bg-warn/15 text-warn", danger: "bg-danger/10 text-danger", gold: "bg-goldsoft text-goldtext" };
  // 2026-12 (mockup "Herocard master"): sem cores por etapa — número branco, e só a(s) etapa(s)
  // onde há clientes ganha o destaque laranja.
  const funnel = [
    { k: "sem_preco", l: "Em trial sem preço" },
    { k: "preco", l: "Preço definido" },
    { k: "link", l: "Link enviado" },
    { k: "pago", l: "Pagando" },
  ];
  const sorted = [...rows].sort((a, b) => (a.isTeste - b.isTeste) || ((act(b) ?? 9999) - (act(a) ?? 9999)));

  return (
    <>
      <div className="hero-card">
        <div className="flex flex-wrap justify-between gap-6">
          <div>
            <p className="text-xs font-semibold text-white/70">Receita recorrente (MRR)</p>
            <p className="text-4xl sm:text-5xl font-extrabold tracking-tight mt-1 whitespace-nowrap">{formatBRL(mrr)}</p>
            <p className="text-xs text-white/60 mt-1.5">
              {contracted.length ? `${contracted.length} empresa(s) com cobrança ativa` : `Nenhuma empresa pagando ainda · ${real.length} cliente(s) real(is)`}
              {tests.length > 0 && ` · ${tests.length} de teste fora da conta`}
            </p>
          </div>
          <div className="sm:text-right">
            <p className="text-xs font-semibold text-white/70">Potencial com os clientes reais</p>
            <p className="text-2xl sm:text-3xl font-extrabold text-white mt-1 whitespace-nowrap">{formatBRL(realUsers * simVal)}</p>
            <p className="text-[11px] text-white/60 mt-1">
              {realUsers} usuários ×{" "}
              {simOpen ? (
                <input
                  autoFocus
                  inputMode="decimal"
                  value={sim}
                  onChange={(e) => setSim(e.target.value)}
                  onBlur={() => setSimOpen(false)}
                  aria-label="Preço por usuário (simulação)"
                  className="w-20 h-7 rounded-lg bg-white/10 border border-white/20 px-2 text-white font-bold text-xs outline-none focus:border-goldlight"
                />
              ) : (
                <button type="button" onClick={() => setSimOpen(true)} className="underline underline-offset-2 hover:text-white">{formatBRL(simVal)} · simular preço</button>
              )}
            </p>
          </div>
        </div>
        <p className="text-[11px] font-bold text-white/60 mt-5 mb-2">Caminho até a cobrança</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {funnel.map((f, i) => {
            const n = count(f.k) + (f.k === "pago" ? count("atrasado") : 0);
            return (
              <div key={f.k} className={`relative rounded-2xl px-3 py-2.5 border ${n > 0 ? "bg-gold/15 border-gold/50" : "bg-white/[0.06] border-white/[0.08]"}`}>
                {i > 0 && <span aria-hidden="true" className="hidden sm:block absolute -left-[9px] top-1/2 -translate-y-1/2 text-white/40 text-sm">›</span>}
                <p className={`text-2xl font-extrabold ${n > 0 ? "text-goldlight" : "text-white"}`}>{n}</p>
                <p className="text-[11px] font-semibold text-white/60">{f.l}{f.k === "pago" && count("atrasado") ? ` (${count("atrasado")} atrasada)` : ""}</p>
              </div>
            );
          })}
        </div>
      </div>

      <div className="kpi-row">
        <div className="kpi-tile"><p className="text-xl font-extrabold text-navy">{real.length}</p><p className="text-[11px] font-semibold text-muted">Clientes reais · {rows.length} cadastradas</p></div>
        <div className="kpi-tile"><p className="text-xl font-extrabold text-navy">{realUsers}</p><p className="text-[11px] font-semibold text-muted">Usuários (base da cobrança)</p></div>
        <div className="kpi-tile"><p className="text-xl font-extrabold text-navy">{used7} de {real.length}</p><p className="text-[11px] font-semibold text-muted">Usaram nos últimos 7 dias</p></div>
        <button type="button" onClick={() => onGoTab("pendentes")} className="kpi-tile text-left hover:border-gold transition-colors">
          <p className={`text-xl font-extrabold ${pending ? "text-warn" : "text-navy"}`}>{pending}</p>
          <p className="text-[11px] font-semibold text-muted">Cadastros pendentes</p>
        </button>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-4 items-start">
        <div className="card !p-2">
          <p className="label px-3 pt-3">Saúde das empresas</p>
          <ul>
            {sorted.map((r) => {
              const d = act(r);
              const st = STAGE[r.stage];
              return (
                <li key={r.empresa_id}>
                  <button type="button" onClick={() => onOpenEmpresa(r.empresa_id)} className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-paper transition-colors text-left">
                    <span className="avatar-chip">{r.empresa_name.slice(0, 2).toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-navy truncate">{r.empresa_name}</span>
                        {r.isTeste && <span className="text-[10px] font-bold rounded-full px-1.5 py-0.5 bg-line text-muted">teste</span>}
                      </span>
                      <span className="block text-[11px] text-muted">{r.usuarios_count} usuários · cobra {formatBRL(r.cobrar)}/mês</span>
                    </span>
                    <span className={`hidden sm:block text-xs font-bold whitespace-nowrap ${d === null || d > 7 ? "text-danger" : "text-success"}`}>
                      {d === null ? "Nunca usou" : d === 0 ? "Usou hoje" : d > 7 ? `Parada há ${d} dias` : `há ${d} dia(s)`}
                    </span>
                    <span className={`text-[10.5px] font-bold rounded-full px-2 py-1 whitespace-nowrap ${r.isTeste ? "bg-line text-muted" : st.cls}`}>{r.isTeste ? "Teste" : st.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="card">
          <p className="label">Precisa da sua atenção</p>
          {alerts.length === 0 && <p className="text-sm text-muted py-4">Nada pendente. Tudo em dia.</p>}
          <ul className="space-y-1">
            {alerts.map((a) => (
              <li key={a.key}>
                <button type="button" onClick={a.go} className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-paper transition-colors text-left">
                  <span className={`w-8 h-8 rounded-lg grid place-items-center shrink-0 ${TONE[a.tone]}`}><AlertTriangle size={15} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-navy">{a.t}</span>
                    <span className="block text-[11.5px] text-muted">{a.s}</span>
                  </span>
                  <ChevronRight size={15} className="text-muted shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}

// Chave "Empresa de teste" no detalhe da empresa (Master) — tira a empresa do MRR, do potencial e
// dos alertas. Só métrica: não muda acesso nem cobrança.
export function EmpresaTesteToggle({ empresaId, onChanged }) {
  const [on, setOn] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let alive = true;
    supabase.from("empresas").select("is_teste").eq("id", empresaId).single().then(({ data }) => { if (alive) setOn(!!data?.is_teste); });
    return () => { alive = false; };
  }, [empresaId]);
  if (on === null) return null;
  async function toggle() {
    setSaving(true);
    const next = !on;
    const { error } = await supabase.from("empresas").update({ is_teste: next }).eq("id", empresaId);
    setSaving(false);
    if (!error) { setOn(next); onChanged && onChanged(); }
  }
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-paper px-4 py-3">
      <div className="flex items-start gap-2.5">
        <FlaskConical size={16} className="text-muted mt-0.5 shrink-0" />
        <div>
          <p className="text-sm font-bold text-navy">Empresa de teste</p>
          <p className="text-[11.5px] text-muted">Fica fora do MRR, do potencial e dos alertas do painel. Não muda acesso nem cobrança.</p>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Empresa de teste"
        disabled={saving}
        onClick={toggle}
        className={`w-12 h-7 rounded-full p-[3px] shrink-0 transition-colors ${on ? "bg-success" : "bg-line"}`}
      >
        <span className={`block w-[22px] h-[22px] rounded-full bg-white shadow transition-transform ${on ? "translate-x-5" : ""}`} />
      </button>
    </div>
  );
}
