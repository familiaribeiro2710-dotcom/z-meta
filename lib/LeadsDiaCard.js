"use client";
// "Meta de leads do dia" (2026-12-06, pedido do Felipe, mockup aprovado — artboard
// ConsGerenteMetaLeads). Card do gerente (e superiores) na sub-aba Tarefas do consórcio:
// - liga/desliga por loja (lead_daily_goal_settings). Ligado, todo colaborador vê no Início a
//   pergunta "Quantos leads novos você tem pra hoje?"; a resposta vira a tarefa única do dia
//   (task_type 'leads_dia') com check automático ao bater a meta;
// - lista como cada um está hoje (feitos/meta) e permite dar check manual;
// - 2026-12-07: histórico por dia (LeadsDiaHistory) logo abaixo.
import { useCallback, useEffect, useState } from "react";
import { Target, Check } from "lucide-react";
import { supabase } from "./supabaseClient";
import { todayStr } from "./date";
import { useSavedNotice } from "./SavedNotice";
import ConfirmModal from "./ConfirmModal";
import LeadsDiaHistory from "./LeadsDiaHistory";

export default function LeadsDiaCard({ lojaId, empresaId, employees = [], canManage = true }) {
  const notifySaved = useSavedNotice();
  const today = todayStr();
  const [active, setActive] = useState(null);
  const [rows, setRows] = useState([]);
  const [saving, setSaving] = useState(false);
  const [confirmToggle, setConfirmToggle] = useState(false);
  const colabs = employees.filter((e) => e.active !== false);
  const scopeKey = colabs.map((e) => e.id).join(",");

  const load = useCallback(async () => {
    if (!lojaId) return;
    const { data: setRow } = await supabase.from("lead_daily_goal_settings").select("active").eq("loja_id", lojaId).maybeSingle();
    setActive(!!setRow?.active);
    const ids = colabs.map((e) => e.id);
    if (!ids.length) { setRows([]); return; }
    const [{ data: tasks }, { data: leadRows }] = await Promise.all([
      supabase.from("tasks").select("id, employee_id, contacts_target").eq("task_type", "leads_dia").eq("once_date", today).in("employee_id", ids),
      supabase.from("crm_leads").select("employee_id").in("employee_id", ids).gte("created_at", `${today}T00:00:00-03:00`).lte("created_at", `${today}T23:59:59-03:00`),
    ]);
    const taskIds = (tasks || []).map((t) => t.id);
    let comp = {};
    if (taskIds.length) {
      const { data: c } = await supabase.from("task_completions").select("task_id, completed").in("task_id", taskIds).eq("completion_date", today);
      (c || []).forEach((r) => { comp[r.task_id] = r.completed; });
    }
    const count = {};
    (leadRows || []).forEach((l) => { count[l.employee_id] = (count[l.employee_id] || 0) + 1; });
    const byEmp = Object.fromEntries((tasks || []).map((t) => [t.employee_id, t]));
    setRows(colabs.map((e) => {
      const t = byEmp[e.id];
      return { emp: e, task: t || null, feitos: count[e.id] || 0, meta: t ? Number(t.contacts_target) || 0 : null, done: t ? !!comp[t.id] : false };
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lojaId, scopeKey, today]);

  useEffect(() => { load(); }, [load]);

  async function toggle() {
    setSaving(true);
    const { data: { session } } = await supabase.auth.getSession();
    const next = !active;
    const { error } = await supabase.from("lead_daily_goal_settings").upsert(
      { loja_id: lojaId, empresa_id: empresaId, active: next, updated_by: session?.user?.id || null, updated_at: new Date().toISOString() },
      { onConflict: "loja_id" }
    );
    setSaving(false);
    setConfirmToggle(false);
    if (error) { notifySaved("Não foi possível salvar: " + error.message); return; }
    setActive(next);
    notifySaved(next ? "Meta de leads do dia ligada." : "Meta de leads do dia desligada.");
  }

  async function checkManual(task) {
    const { error } = await supabase
      .from("task_completions")
      .upsert({ task_id: task.id, completion_date: today, completed: true, completed_at: new Date().toISOString() }, { onConflict: "task_id,completion_date" });
    if (error) { notifySaved("Não foi possível dar check: " + error.message); return; }
    notifySaved("Check dado na tarefa.");
    load();
  }

  if (active === null) return null;

  return (
    <div className="card">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="label mb-0 flex items-center gap-1.5"><Target size={14} /> Meta de leads do dia</p>
          <p className="text-sm font-bold text-navy mt-2">Colaborador informa quantos leads novos vai cadastrar hoje</p>
          <p className="text-xs text-muted mt-1">Ligado: a pergunta aparece no Início de cada colaborador da loja, todo dia. A resposta vira a tarefa &ldquo;Cadastrar leads novos&rdquo; com barra de progresso e check automático ao bater a meta (conta todo lead cadastrado no dia, agendado ou não).</p>
        </div>
        {canManage && (
          <button
            type="button"
            role="switch"
            aria-checked={active}
            aria-label="Ligar meta de leads do dia"
            disabled={saving}
            onClick={() => setConfirmToggle(true)}
            className={`relative shrink-0 w-14 h-8 rounded-full transition-colors ${active ? "bg-success" : "bg-line"}`}
          >
            <span className={`absolute top-1 w-6 h-6 rounded-full bg-white shadow transition-all ${active ? "left-7" : "left-1"}`} />
          </button>
        )}
      </div>

      {active && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="label">Hoje na equipe</p>
          {rows.length === 0 ? (
            <p className="text-sm text-muted">Nenhum colaborador ativo.</p>
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((r) => {
                const pct = r.meta ? Math.min(100, (r.feitos / r.meta) * 100) : 0;
                return (
                  <li key={r.emp.id} className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1.5 py-2.5 text-sm">
                    <span className="font-bold text-navy flex-1 sm:flex-none sm:w-40 min-w-0 truncate">{r.emp.full_name}</span>
                    {r.task ? (
                      <>
                        <span className="order-last sm:order-none basis-full sm:basis-auto flex-1 h-2 rounded-full bg-line overflow-hidden"><span className={`block h-full rounded-full ${r.done ? "bg-success" : "bg-gold"}`} style={{ width: `${pct}%` }} /></span>
                        <span className="sm:w-16 text-right font-extrabold tabular-nums">{r.feitos}<span className="text-muted font-semibold">/{r.meta}</span></span>
                        <span className="sm:w-24 text-right">
                          {r.done ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-success"><Check size={13} /> ok</span>
                          ) : canManage ? (
                            <button type="button" className="btn-outline !py-1 !px-2.5 !text-[11px]" onClick={() => checkManual(r.task)}>Dar check</button>
                          ) : null}
                        </span>
                      </>
                    ) : (
                      <span className="basis-full sm:basis-auto sm:flex-1 text-xs text-muted">ainda não informou · {r.feitos} lead{r.feitos === 1 ? "" : "s"} hoje</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* 2026-12-07: histórico meta × feitos por colaborador e por dia (lib/LeadsDiaHistory.js).
          Aparece mesmo com a meta desligada hoje — o histórico dos dias em que estava ligada continua valendo. */}
      <LeadsDiaHistory colabs={colabs} />

      <ConfirmModal
        open={confirmToggle}
        title={active ? "Desligar a meta de leads do dia?" : "Ligar a meta de leads do dia?"}
        message={active ? "A pergunta some do Início dos colaboradores a partir de agora. As tarefas de hoje que já foram criadas continuam." : "A partir de agora, cada colaborador da loja vê a pergunta no Início e informa a meta do dia."}
        confirmLabel={active ? "Desligar" : "Ligar"}
        onConfirm={toggle}
        onCancel={() => setConfirmToggle(false)}
      />
    </div>
  );
}
