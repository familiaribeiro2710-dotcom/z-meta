"use client";
// Aba "Remarketing" (2026-12-06, pedido do Felipe, mockup aprovado — artboard ConsRemarketing).
// Gerente e acima puxam, por período, os leads que não viraram venda (não compareceu, perdido,
// sem contato, cancelado… e opcionalmente follow-up/em negociação), veem o responsável e
// redistribuem: manter o mesmo colaborador, passar pra outro ou dividir igualmente entre a
// equipe ativa — e/ou mover a etapa (Novo / Follow-up). Cada lead atualizado gera os eventos de
// transferência/etapa na linha do tempo (trigger log_crm_lead_event), com quem fez.
import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, History, Loader2, Download } from "lucide-react";
import { supabase } from "./supabaseClient";
import { fetchAllRows } from "./fetchAllRows";
import SelectField from "./SelectField";
import ConfirmModal from "./ConfirmModal";
import LeadHistoryPanel from "./LeadHistoryPanel";
import { useSavedNotice } from "./SavedNotice";
import { todayStr, firstDayOfMonth } from "./date";
import { ReuniaoTipoBadge } from "./leadShared";

const STATUS_OPTS = [
  { key: "nao_compareceu", label: "Não compareceu", chip: "bg-[rgba(224,138,99,0.16)] text-[#b4441b]", on: true },
  { key: "perdido", label: "Perdido", chip: "bg-danger/15 text-danger", on: true },
  { key: "sem_contato", label: "Sem contato", chip: "bg-[rgba(100,116,139,0.14)] text-[#475569]", on: true },
  { key: "cancelado", label: "Cancelado", chip: "bg-line text-muted", on: true },
  { key: "follow_up", label: "Follow-up", chip: "bg-warn/15 text-warn", on: false },
  { key: "em_negociacao", label: "Em negociação", chip: "bg-teal/15 text-teal", on: false },
];
const STATUS_BY_KEY = Object.fromEntries(STATUS_OPTS.map((s) => [s.key, s]));
const MOVE_TO = [
  { key: "", label: "Manter a etapa atual" },
  { key: "novo", label: "Novo" },
  { key: "follow_up", label: "Follow-up" },
];
const PAGE = 50;

function fmtDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "America/Sao_Paulo" });
}

function defaultStatuses() {
  return Object.fromEntries(STATUS_OPTS.map((s) => [s.key, s.on]));
}

export default function RemarketingTab({ employees = [], empresaId, canManage = true }) {
  const notifySaved = useSavedNotice();
  const today = todayStr();
  const [dataIni, setDataIni] = useState(firstDayOfMonth(today));
  const [dataFim, setDataFim] = useState(today);
  const [empFilter, setEmpFilter] = useState("");
  const [statuses, setStatuses] = useState(defaultStatuses);
  const [applied, setApplied] = useState({ dataIni: firstDayOfMonth(today), dataFim: today, empFilter: "", statuses: defaultStatuses() });
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState({});
  const [page, setPage] = useState(0);
  const [redistTo, setRedistTo] = useState(""); // "" manter | "__split__" dividir | id
  const [moveTo, setMoveTo] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [applying, setApplying] = useState(false);
  const [historyLead, setHistoryLead] = useState(null);
  const [produtoCategorias, setProdutoCategorias] = useState([]);
  const [lastMove, setLastMove] = useState({});

  const empIds = useMemo(() => employees.map((e) => e.id), [employees]);
  const empScopeKey = empIds.join(",");
  const empName = useMemo(() => Object.fromEntries(employees.map((e) => [e.id, e.full_name])), [employees]);
  const activeEmps = employees.filter((e) => e.active !== false);

  const load = useCallback(async () => {
    const st = STATUS_OPTS.filter((s) => applied.statuses[s.key]).map((s) => s.key);
    if (!empIds.length || !st.length) { setLeads([]); setLoading(false); return; }
    setLoading(true);
    const { data } = await fetchAllRows(() => {
      let q = supabase
        .from("crm_leads")
        .select("id, employee_id, empresa_id, loja_id, lista_id, nome_completo, telefone, status, data_ligacao, agendamento_at, reuniao_tipo, valor, categoria_produto_id, feedback, observacoes, motivo_cancelamento, motivo_nao_comparecimento, created_at, updated_at")
        .in("employee_id", applied.empFilter ? [applied.empFilter] : empIds)
        .in("status", st)
        .order("updated_at", { ascending: false });
      if (applied.dataIni) q = q.gte("updated_at", `${applied.dataIni}T00:00:00-03:00`);
      if (applied.dataFim) q = q.lte("updated_at", `${applied.dataFim}T23:59:59-03:00`);
      return q;
    });
    const rows = data || [];
    setLeads(rows);
    setSelected({});
    setPage(0);
    // última movimentação de verdade (linha do tempo), pra mostrar quando e o quê
    if (rows.length) {
      const ids = rows.slice(0, 500).map((l) => l.id);
      const { data: evs } = await supabase
        .from("crm_lead_events")
        .select("lead_id, created_at")
        .in("lead_id", ids)
        .neq("event_type", "nota")
        .order("created_at", { ascending: false });
      const m = {};
      (evs || []).forEach((e) => { if (!m[e.lead_id]) m[e.lead_id] = e.created_at; });
      setLastMove(m);
    } else {
      setLastMove({});
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empScopeKey, applied]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!empresaId) return;
    (async () => {
      const { data } = await supabase.from("consorcio_produto_categorias").select("*").eq("empresa_id", empresaId).eq("active", true).order("nome");
      setProdutoCategorias(data || []);
    })();
  }, [empresaId]);

  const counts = useMemo(() => {
    const c = {};
    leads.forEach((l) => { c[l.status] = (c[l.status] || 0) + 1; });
    return c;
  }, [leads]);

  const totalPages = Math.max(1, Math.ceil(leads.length / PAGE));
  const pageClamped = Math.min(page, totalPages - 1);
  const pageItems = leads.slice(pageClamped * PAGE, pageClamped * PAGE + PAGE);
  const selectedIds = Object.keys(selected).filter((id) => selected[id]);
  const allPageOn = pageItems.length > 0 && pageItems.every((l) => selected[l.id]);

  function aplicarFiltros(e) {
    e.preventDefault();
    setApplied({ dataIni, dataFim, empFilter, statuses: { ...statuses } });
  }

  function togglePage(on) {
    setSelected((prev) => {
      const next = { ...prev };
      pageItems.forEach((l) => { next[l.id] = on; });
      return next;
    });
  }

  function selectAll() {
    setSelected(Object.fromEntries(leads.map((l) => [l.id, true])));
  }

  const nothingToDo = !redistTo && !moveTo;
  const actionText = (() => {
    const parts = [];
    if (redistTo === "__split__") parts.push(`dividir entre ${activeEmps.length} colaboradores`);
    else if (redistTo) parts.push(`passar para ${empName[redistTo] || "—"}`);
    if (moveTo) parts.push(`mover para "${MOVE_TO.find((m) => m.key === moveTo)?.label}"`);
    return parts.join(" e ");
  })();

  async function applyBulk() {
    if (!selectedIds.length || nothingToDo) return;
    setApplying(true);
    const now = new Date().toISOString();
    const chosen = leads.filter((l) => selected[l.id]);
    const updates = chosen.map((l, i) => {
      const patch = { updated_at: now };
      if (redistTo === "__split__" && activeEmps.length) patch.employee_id = activeEmps[i % activeEmps.length].id;
      else if (redistTo) patch.employee_id = redistTo;
      if (moveTo) {
        patch.status = moveTo;
        patch.valor = null; // CHECK crm_leads_vendido_shape_chk: novo/follow_up exigem valor nulo
      }
      return { id: l.id, patch };
    });
    let failed = 0;
    for (let i = 0; i < updates.length; i += 20) {
      const chunk = updates.slice(i, i + 20);
      const res = await Promise.all(chunk.map((u) => supabase.from("crm_leads").update(u.patch).eq("id", u.id)));
      failed += res.filter((r) => r.error).length;
    }
    setApplying(false);
    setConfirmOpen(false);
    setRedistTo("");
    setMoveTo("");
    notifySaved(failed ? `${updates.length - failed} lead(s) atualizados, ${failed} com erro.` : `${updates.length} lead(s) atualizados.`);
    await load();
  }

  async function exportExcel() {
    const XLSX = await import("xlsx");
    const rows = leads.map((l) => ({
      Cliente: l.nome_completo,
      Telefone: l.telefone,
      Etapa: STATUS_BY_KEY[l.status]?.label || l.status,
      Responsável: empName[l.employee_id] || "—",
      "Última movimentação": fmtDate(lastMove[l.id] || l.updated_at),
      "Motivo / feedback": l.motivo_nao_comparecimento || l.motivo_cancelamento || l.feedback || "",
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Remarketing");
    XLSX.writeFile(wb, `remarketing-${applied.dataIni || "inicio"}_a_${applied.dataFim || "hoje"}.xlsx`);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-navy flex items-center gap-2"><RefreshCw size={22} className="text-gold" /> Remarketing</h1>
          <p className="text-xs text-muted mt-1">Leads que não viraram venda, pra trabalhar de novo. Período pela última movimentação.</p>
        </div>
        <button type="button" className="btn-outline !py-1.5 !text-xs" onClick={exportExcel} disabled={!leads.length}><Download size={13} /> Exportar Excel</button>
      </div>

      <form onSubmit={aplicarFiltros} className="card grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <div>
          <label className="label" htmlFor="rm-de">De</label>
          <input id="rm-de" type="date" className="input date-input" value={dataIni} max={dataFim || undefined} onChange={(e) => setDataIni(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="rm-ate">Até</label>
          <input id="rm-ate" type="date" className="input date-input" value={dataFim} min={dataIni || undefined} onChange={(e) => setDataFim(e.target.value)} />
        </div>
        <div>
          <label className="label">Colaborador</label>
          <SelectField className="w-full" value={empFilter} onChange={(e) => setEmpFilter(e.target.value)}>
            <option value="">Todos</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </SelectField>
        </div>
        <button type="submit" className="btn !py-2.5">Aplicar</button>
        <div className="sm:col-span-2 lg:col-span-4">
          <p className="label mb-2">Etapas</p>
          <div className="flex flex-wrap gap-2">
            {STATUS_OPTS.map((s) => {
              const on = !!statuses[s.key];
              return (
                <button
                  key={s.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setStatuses((p) => ({ ...p, [s.key]: !p[s.key] }))}
                  className={`h-9 px-3 rounded-full border text-xs font-bold transition-colors ${on ? "bg-navyfixed text-white border-navyfixed" : "bg-surface border-line text-navy hover:border-gold"}`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>
      </form>

      <p className="text-xs text-muted">
        <b className="text-navy">{leads.length}</b> lead{leads.length === 1 ? "" : "s"} no período
        {STATUS_OPTS.filter((s) => counts[s.key]).map((s) => ` · ${counts[s.key]} ${s.label.toLowerCase()}`).join("")}
      </p>

      <div className="card !p-0 overflow-x-auto">
        {loading ? (
          <p className="text-sm text-muted p-6 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> carregando…</p>
        ) : leads.length === 0 ? (
          <p className="text-sm text-muted p-6">Nenhum lead nessas etapas no período.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-muted border-b border-line">
                {canManage && (
                  <th className="py-3 pl-4 w-10">
                    <input type="checkbox" aria-label="Selecionar a página" checked={allPageOn} onChange={(e) => togglePage(e.target.checked)} />
                  </th>
                )}
                <th className="py-3 pr-3 pl-2">Cliente</th>
                <th className="py-3 pr-3">Etapa</th>
                <th className="py-3 pr-3">Responsável</th>
                <th className="py-3 pr-3">Última movimentação</th>
                <th className="py-3 pr-3">Motivo / feedback</th>
                <th className="py-3 pr-4" />
              </tr>
            </thead>
            <tbody>
              {pageItems.map((l) => {
                const st = STATUS_BY_KEY[l.status];
                const motivo = l.motivo_nao_comparecimento || l.motivo_cancelamento || l.feedback;
                return (
                  <tr key={l.id} className={`border-b border-line last:border-0 ${selected[l.id] ? "bg-gold/5" : ""}`}>
                    {canManage && (
                      <td className="py-2.5 pl-4">
                        <input type="checkbox" aria-label={`Selecionar ${l.nome_completo}`} checked={!!selected[l.id]} onChange={(e) => setSelected((p) => ({ ...p, [l.id]: e.target.checked }))} />
                      </td>
                    )}
                    <td className="py-2.5 pr-3 pl-2">
                      <p className="font-bold text-navy">{l.nome_completo}</p>
                      <p className="text-[11px] text-muted">{l.telefone}</p>
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span className={`badge !text-[10px] ${st?.chip || "bg-line text-muted"}`}>{st?.label || l.status}</span>
                      {l.status === "nao_compareceu" && l.reuniao_tipo && <ReuniaoTipoBadge tipo={l.reuniao_tipo} className="ml-1" />}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">{empName[l.employee_id] || "—"}</td>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-muted">{fmtDate(lastMove[l.id] || l.updated_at)}</td>
                    <td className="py-2.5 pr-3 text-muted max-w-[260px] truncate" title={motivo || ""}>{motivo || "—"}</td>
                    <td className="py-2.5 pr-4 text-right">
                      <button type="button" onClick={() => setHistoryLead(l)} className="inline-flex items-center gap-1 text-xs font-bold text-navy border border-line rounded-full px-2.5 py-1 hover:border-gold">
                        <History size={12} /> Linha do tempo
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted">
          <button type="button" className="btn-outline !py-1 !text-xs" disabled={pageClamped === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>Anterior</button>
          <span>Página {pageClamped + 1} de {totalPages}</span>
          <button type="button" className="btn-outline !py-1 !text-xs" disabled={pageClamped >= totalPages - 1} onClick={() => setPage((p) => p + 1)}>Próxima</button>
        </div>
      )}

      {canManage && selectedIds.length > 0 && (
        <div className="sticky bottom-28 md:bottom-24 z-20 rounded-2xl bg-navyfixed text-white p-3 sm:p-4 shadow-xl flex flex-wrap items-end gap-3">
          <div className="min-w-0">
            <p className="text-sm font-extrabold">{selectedIds.length} selecionado{selectedIds.length === 1 ? "" : "s"}</p>
            {selectedIds.length < leads.length && (
              <button type="button" className="text-[11px] text-goldlight underline" onClick={selectAll}>Selecionar todos os {leads.length}</button>
            )}
          </div>
          <div className="flex-1 min-w-[180px]">
            <label className="label-dark" htmlFor="rm-redist">Redistribuir para</label>
            <select id="rm-redist" className="input !text-navy" value={redistTo} onChange={(e) => setRedistTo(e.target.value)}>
              <option value="">Manter o mesmo colaborador</option>
              {activeEmps.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
              {activeEmps.length > 1 && <option value="__split__">Dividir igualmente entre a equipe</option>}
            </select>
          </div>
          <div className="flex-1 min-w-[160px]">
            <label className="label-dark" htmlFor="rm-move">Mover para a etapa</label>
            <select id="rm-move" className="input !text-navy" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
              {MOVE_TO.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          </div>
          <button type="button" className="btn" disabled={nothingToDo || applying} onClick={() => setConfirmOpen(true)}>
            Aplicar {selectedIds.length > 1 ? `aos ${selectedIds.length}` : ""}
          </button>
        </div>
      )}

      <ConfirmModal
        open={confirmOpen}
        title={`Atualizar ${selectedIds.length} lead${selectedIds.length === 1 ? "" : "s"}?`}
        message={`Vai ${actionText}. Cada movimentação fica registrada na linha do tempo do lead, com seu nome.`}
        confirmLabel={applying ? "Aplicando…" : "Aplicar"}
        onConfirm={applyBulk}
        onCancel={() => setConfirmOpen(false)}
      />

      <LeadHistoryPanel lead={historyLead} onClose={() => setHistoryLead(null)} canManage={canManage} produtoCategorias={produtoCategorias} onChanged={load} />
    </div>
  );
}
