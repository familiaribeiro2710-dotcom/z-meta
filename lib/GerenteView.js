"use client";
import usePersistentState from "./usePersistentState";
import { useEffect, useState, useCallback, useRef } from "react";
import { Store, Rocket, CalendarClock, ListTodo, Coins, Gift, Eye, ArrowLeft, CheckSquare, Check, AlertTriangle, Target, Trophy, PartyPopper, FileDown, Loader2 } from "lucide-react";
import { supabase } from "./supabaseClient";
import { useWeekdayWeights, weightedPeriodShare } from "./weekdayWeights";
import EmpresaDashboard, { EMPRESA_TABS, GESTAO_TABS } from "./EmpresaDashboard";
import ColaboradorView from "./ColaboradorView";
import MonthNav from "./MonthNav";
import ProgressBar from "./ProgressBar";
import Led from "./Led";
import AutoFitText from "./AutoFitText";
import TierBar from "./TierBar";
import GoalRing from "./GoalRing";
import HeroNoGoals from "./HeroNoGoals";
import NextDaysGoals, { useTierPick, TierPicker } from "./NextDaysGoals";
import SalesRanking from "./SalesRanking";
import Avatar from "./Avatar";
import CountUp from "./CountUp";
import Confetti from "./Confetti";
import MonthClosingAskModal from "./MonthClosingAskModal";
import MonthClosingButton from "./MonthClosingButton";
import MonthClosingCongratsModal from "./MonthClosingCongratsModal";
import PendingActivitiesModal from "./PendingActivitiesModal";
import ReportOptionsModal from "./ReportOptionsModal";
import { buildMonthlyReportData, downloadMonthlyReportPdf } from "./monthlyReport";
import { needsClosingAsk, unseenClosingWinners, markClosingWinnerSeen, closingTargetMonth, closingTargetMonthLabel } from "./monthClosing";
import { closedMonthStoreGoalCelebrations } from "./goalCelebrations";
import { formatBRL, currentGoalTarget } from "./scoring";
import { greeting, todayStr, firstDayOfMonth, nextMonth, remainingPeriodsInMonth, PACING_HERO_LABEL, PACING_UNIT, monthLabel, isTaskDueOn, daysElapsedInMonth, isPrizePeriodActive, prizeWindowLabel } from "./date";

export { EMPRESA_TABS, GESTAO_TABS };

// Mesmo padrão de medalha usada nos rankings de HierarchyHome.js/ColaboradorView.js
// (.rank-pos/.rank-pos-1/2/3/plain).
function rankPosClass(idx) {
  if (idx === 0) return "rank-pos-1";
  if (idx === 1) return "rank-pos-2";
  if (idx === 2) return "rank-pos-3";
  return "rank-pos-plain";
}

// Reaproveita a mesma experiência do gerente (herocard da loja/equipe + EmpresaDashboard) — usado
// tanto pela própria página do gerente quanto pelo supervisor, quando ele clica em um gerente na
// aba Colaboradores pra ver como se tivesse entrado com o id daquele gerente. Monte com
// key={profile.id} pra garantir estado limpo por pessoa.
export default function GerenteView({ profile, tab, viewedBySupervisor = false, hideViewBanner = false, onBack }) {
  const [lojaName, setLojaName] = useState("");
  const [viewingEmployee, setViewingEmployee] = useState(null);
  const [selectedMonth, setSelectedMonth] = useState(firstDayOfMonth(todayStr()));
  // sub-aba ativa dentro de <EmpresaDashboard> (placar/colaboradores/tarefas/advertencias/
  // premiacoes) — precisa estar aqui (e não só dentro do EmpresaDashboard) pra decidir se os
  // cards de apoio abaixo (Distribuição da meta, Ranking de vendas, Atividades por colaborador,
  // Painel pessoal) devem aparecer: eles só fazem sentido junto do Placar, não devem "vazar" pras
  // outras sub-abas.
  const [atSub, setAtSub] = usePersistentState(`gv:${profile.id}:atSub`, "placar");
  const didInit = useRef(false);
  const [hero, setHero] = useState({
    metaLoja: 0,
    soldLoja: 0,
    pendingToday: 0,
    commissionSoFar: 0,
    prizesSoFar: 0,
    commissionPct: 0,
    commissionTierLabel: "não atingimento",
    leaderName: null,
  });
  const [personalTasks, setPersonalTasks] = useState([]);
  const [personalCompletions, setPersonalCompletions] = useState({});
  const [personalWarnings, setPersonalWarnings] = useState([]);
  const [personalPrizes, setPersonalPrizes] = useState([]);
  const [goalsList, setGoalsList] = useState([]);
  const [teamEmps, setTeamEmps] = useState([]);
  const [activeGoal, setActiveGoal] = useState(null);
  // 2026-08-31, pedido do Felipe: clicar no número de "Atividades pendentes" do herocard abre a
  // lista de verdade (PendingActivitiesModal), com opção de já marcar como feita ali mesmo.
  const [pendingModalOpen, setPendingModalOpen] = useState(false);
  // 2026-08-31, pedido do Felipe: botão de baixar o relatório mensal (faturamento/comissão/
  // premiações) em PDF, direto do herocard — mockup aprovado antes de implementar
  // (MOCKUP_RELATORIO_MENSAL_PDF.html). 2026-08-31: antes de gerar, um modal (ReportOptionsModal)
  // deixa escolher quais seções entram no arquivo.
  const [reportLoading, setReportLoading] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [activeGoalAllocs, setActiveGoalAllocs] = useState([]);
  const [storeRanking, setStoreRanking] = useState([]);
  const [teamActivity, setTeamActivity] = useState([]);
  const [showClosingAsk, setShowClosingAsk] = useState(false);
  const [closingWinners, setClosingWinners] = useState([]);
  const [storeGoalCelebrations, setStoreGoalCelebrations] = useState([]); // fila de níveis de meta da loja batidos, um modal por vez
  const greet = greeting();
  const today = todayStr();
  const month = selectedMonth || firstDayOfMonth(today);
  const isCurrentMonth = month === firstDayOfMonth(today);
  // meta da loja pelo peso do dia da semana (só vale se a chave estiver ligada na loja — ver weekdayWeights.js)
  const weekdayWeights = useWeekdayWeights(profile.loja_id, today);

  // Ritual de fechamento de mês — só roda na sessão real do gerente (nunca em "ver como", onde
  // o auth.uid() de verdade é do supervisor/master, e a RPC de confirmação falharia por não ser
  // gerente). Reavalia toda vez que a aba Início é reaberta (dependência em `tab`), porque o
  // componente não desmonta ao trocar de aba — é exatamente esse gatilho que faz o modal de
  // pergunta "insistir" a cada visita, como pedido.
  useEffect(() => {
    if (tab !== "atividades" || viewedBySupervisor) return;
    let active = true;
    (async () => {
      const [winners, needsAsk] = await Promise.all([
        unseenClosingWinners(profile.id, "gerente"),
        needsClosingAsk(profile.id),
      ]);
      if (!active) return;
      setClosingWinners(winners);
      setShowClosingAsk(needsAsk);
    })();
    return () => { active = false; };
  }, [tab, profile.id, viewedBySupervisor]);

  // tarefas/advertências/premiações lançadas diretamente pro gerente (não pra equipe) — o supervisor
  // pode atribuir essas coisas tanto pra colaboradores quanto pra gerentes.
  const loadPersonal = useCallback(async (prof, monthArg) => {
    const nextMonth = new Date(monthArg + "T00:00:00");
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const nextMonthStr = nextMonth.toISOString().slice(0, 10);

    const { data: myTasks } = await supabase.from("tasks").select("*").eq("employee_id", prof.id).eq("active", true).order("created_at");
    setPersonalTasks(myTasks || []);
    const taskIds = (myTasks || []).map((t) => t.id);
    if (taskIds.length) {
      const { data: rows } = await supabase.from("task_completions").select("*").in("task_id", taskIds).eq("completion_date", todayStr());
      const map = {};
      (rows || []).forEach((r) => { map[r.task_id] = r; });
      setPersonalCompletions(map);
    } else {
      setPersonalCompletions({});
    }

    const { data: wRows } = await supabase
      .from("warnings")
      .select("*")
      .eq("employee_id", prof.id)
      .gte("warning_date", monthArg)
      .lt("warning_date", nextMonthStr);
    setPersonalWarnings(wRows || []);

    const { data: pRows } = await supabase.from("employee_prizes").select("*").eq("employee_id", prof.id).eq("month", monthArg);
    setPersonalPrizes(pRows || []);
  }, []);

  async function togglePersonalTask(taskId) {
    const current = !!personalCompletions[taskId]?.completed;
    const newVal = !current;
    await supabase.from("task_completions").upsert(
      { task_id: taskId, completion_date: today, completed: newVal, completed_at: newVal ? new Date().toISOString() : null },
      { onConflict: "task_id,completion_date" }
    );
    setPersonalCompletions((prev) => ({ ...prev, [taskId]: { ...(prev[taskId] || {}), completed: newVal } }));
  }

  const loadStats = useCallback(async (prof, monthArg) => {
    const { data: loja } = await supabase.from("lojas").select("name").eq("id", prof.loja_id).single();
    setLojaName(loja?.name || "");

    // só os colaboradores da PRÓPRIA equipe (gerente_id = este gerente) — a loja pode ter outros
    // gerentes com outras equipes. 2026-09-03: não filtra active=true aqui — soldLoja/ranking/
    // atividades do mês não podem sumir com o dado de quem foi desativado depois daquele mês.
    // `pendingToday` usa `activeEmpIds` à parte (só time atual, "hoje" não existe pra quem já saiu).
    const { data: emps } = await supabase
      .from("profiles")
      .select("id, full_name, avatar_url, active")
      .eq("gerente_id", prof.id)
      .eq("role", "colaborador");
    const empIds = (emps || []).map((e) => e.id);
    const activeEmpIds = (emps || []).filter((e) => e.active).map((e) => e.id);
    // `teamEmps` alimenta a lista de "Equipe" e o modal de atividades pendentes de HOJE — esse sim
    // só time atual (quem já saiu não tem pendência de hoje nem aparece na lista de equipe).
    setTeamEmps((emps || []).filter((e) => e.active));

    const nextMonth = new Date(monthArg + "T00:00:00");
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const nextMonthStr = nextMonth.toISOString().slice(0, 10);

    let pendingToday = 0;
    if (monthArg === firstDayOfMonth(todayStr()) && activeEmpIds.length) {
      const { data: activeTasks } = await supabase
        .from("tasks")
        .select("id, recurrence_type, weekday, once_date, start_date")
        .in("employee_id", activeEmpIds)
        .eq("active", true);
      // só conta como pendente quem realmente vale hoje — diária sempre, semanal só no seu dia,
      // única só na sua data.
      const dueToday = (activeTasks || []).filter((t) => isTaskDueOn(t, todayStr()));
      const taskIds = dueToday.map((t) => t.id);
      if (taskIds.length) {
        const { data: todayRows } = await supabase
          .from("task_completions")
          .select("task_id, completed")
          .in("task_id", taskIds)
          .eq("completion_date", todayStr());
        const doneTaskIds = new Set((todayRows || []).filter((r) => r.completed).map((r) => r.task_id));
        pendingToday = taskIds.filter((id) => !doneTaskIds.has(id)).length;
      }
    }

    // Atividades por colaborador: quantas tarefas cada um DEVIA ter feito no mês selecionado
    // (dias em que a tarefa realmente valia, pela recorrência) e quantas já concluiu, com um
    // indicador de status — vermelho se tem alguma atrasada (dia passado sem marcar), amarelo se
    // tem pendente hoje (nenhuma atrasada), verde se está 100% em dia.
    // Importante: o "esperado" NÃO vem de contar linhas de task_completions já existentes — essas
    // só nascem quando alguém abre o checklist daquele dia ("semeadura preguiçosa"), então um
    // colaborador com tarefa cadastrada mas cujo checklist ninguém abriu ainda apareceria zerado
    // por engano. Em vez disso, calculamos os dias em que cada tarefa ATIVA valia (isTaskDueOn,
    // do início do mês até hoje — ou até o fim do mês, se for mês fechado) e só then cruzamos com
    // as completions que já existem pra saber o que foi feito. Só entram tarefas com active=true:
    // uma tarefa excluída não pode inflar o total com completions históricas de quando existia.
    let teamActivityData = [];
    if (empIds.length) {
      const { data: allTeamTasks } = await supabase
        .from("tasks")
        .select("id, employee_id, recurrence_type, weekday, once_date, start_date")
        .in("employee_id", empIds)
        .eq("active", true);
      const allTaskIds = (allTeamTasks || []).map((t) => t.id);

      let actCompletions = [];
      if (allTaskIds.length) {
        const { data } = await supabase
          .from("task_completions")
          .select("task_id, completed, completion_date")
          .in("task_id", allTaskIds)
          .gte("completion_date", monthArg)
          .lt("completion_date", nextMonthStr);
        actCompletions = data || [];
      }
      const completionMap = {};
      actCompletions.forEach((c) => { completionMap[`${c.task_id}|${c.completion_date}`] = c.completed; });

      const todayNow = todayStr();
      const daysRange = daysElapsedInMonth(monthArg, todayNow);

      // status vermelho/amarelo/verde de atividades é sobre o time ATUAL (quem já saiu não tem
      // pendência de hoje pra mostrar) — diferente do ranking/soldLoja acima, que precisam manter
      // o histórico de quem foi desativado.
      teamActivityData = (emps || []).filter((emp) => emp.active).map((emp) => {
        const empTasks = (allTeamTasks || []).filter((t) => t.employee_id === emp.id);
        let expected = 0, doneCount = 0, overdue = 0, pendingTodayCount = 0;
        empTasks.forEach((t) => {
          daysRange.forEach((ds) => {
            if (!isTaskDueOn(t, ds)) return;
            expected++;
            if (completionMap[`${t.id}|${ds}`]) doneCount++;
            else if (ds < todayNow) overdue++;
            else if (ds === todayNow) pendingTodayCount++;
          });
        });
        let status = "gray";
        if (overdue > 0) status = "red";
        else if (pendingTodayCount > 0) status = "yellow";
        else if (expected > 0 && doneCount === expected) status = "green";
        return { id: emp.id, name: emp.full_name, expected, completed: doneCount, overdue, pendingToday: pendingTodayCount, status };
      });
    }
    setTeamActivity(teamActivityData);

    const { data: goalRows } = await supabase
      .from("sales_goals")
      .select("id, name, store_total, commission_pct_colaborador, commission_pct_gerente, non_monetary_prize, pacing, prize_period_type, prize_period_start, prize_period_end")
      .eq("loja_id", prof.loja_id)
      .eq("month", monthArg)
      .order("store_total", { ascending: true });
    setGoalsList(goalRows || []);

    let entryRows = [];
    if (empIds.length) {
      const { data } = await supabase
        .from("sales_entries")
        .select("employee_id, daily_amount")
        .in("employee_id", empIds)
        .gte("entry_date", monthArg)
        .lt("entry_date", nextMonthStr);
      entryRows = data || [];
    }
    const soldLoja = entryRows.reduce((s, e) => s + Number(e.daily_amount || 0), 0);

    // quem está liderando as vendas da equipe até agora no mês — exibido no herocard ao lado de Premiações
    const soldByEmp = {};
    entryRows.forEach((e) => {
      soldByEmp[e.employee_id] = (soldByEmp[e.employee_id] || 0) + Number(e.daily_amount || 0);
    });
    let leaderName = null;
    let leaderSold = 0;
    (emps || []).forEach((emp) => {
      const sold = soldByEmp[emp.id] || 0;
      if (sold > leaderSold) { leaderSold = sold; leaderName = emp.full_name; }
    });

    // ranking de vendas da própria equipe do gerente — mesmos dados já carregados acima
    // (soldByEmp), sem precisar de RPC nem de outra query. Ativo hoje OU vendeu algo no mês
    // visualizado — senão todo ex-colaborador da equipe (mesmo sem venda naquele mês) entraria
    // no ranking com R$0.
    const ranking = (emps || [])
      .filter((emp) => emp.active || (soldByEmp[emp.id] || 0) > 0)
      .map((emp) => ({ id: emp.id, name: emp.full_name, avatar_url: emp.avatar_url, sold: soldByEmp[emp.id] || 0 }))
      .sort((a, b) => b.sold - a.sold);
    setStoreRanking(ranking);

    // metas são níveis (Meta, Super Meta, Hiper Meta…) — não somam. O alvo "em jogo" é sempre o
    // próximo nível ainda não batido; se todos já foram batidos, fica valendo o último deles.
    const metaLoja = currentGoalTarget((goalRows || []).map((g) => g.store_total), soldLoja);
    const activeGoal = (goalRows || []).find((g) => soldLoja < Number(g.store_total)) || (goalRows && goalRows.length ? goalRows[goalRows.length - 1] : null);
    setActiveGoal(activeGoal || null);

    // distribuição da meta atualmente em jogo entre os colaboradores da equipe — só leitura pro gerente
    if (activeGoal && empIds.length) {
      const { data: allocRows } = await supabase
        .from("sales_goal_allocations")
        .select("*")
        .eq("goal_id", activeGoal.id)
        .in("employee_id", empIds);
      setActiveGoalAllocs(allocRows || []);
    } else {
      setActiveGoalAllocs([]);
    }

    const { data: commissionRow } = await supabase
      .from("commission_settings")
      .select("*")
      .eq("loja_id", prof.loja_id)
      .eq("month", monthArg)
      .maybeSingle();

    let achievedTier = null;
    (goalRows || []).forEach((g) => {
      if (soldLoja >= Number(g.store_total || 0)) achievedTier = g;
    });
    const commissionPct = achievedTier
      ? Number(achievedTier.commission_pct_gerente) || 0
      : Number(commissionRow?.non_achievement_gerente_pct) || 0;
    const commissionTierLabel = achievedTier ? achievedTier.name : "não atingimento";
    const commissionSoFar = soldLoja * (commissionPct / 100);

    let prizesSoFar = 0;
    if (empIds.length) {
      const { data: prizeRows } = await supabase
        .from("employee_prizes")
        .select("amount")
        .in("employee_id", empIds)
        .eq("month", monthArg);
      prizesSoFar = (prizeRows || []).reduce((s, p) => s + Number(p.amount || 0), 0);
    }

    setHero({ metaLoja, soldLoja, pendingToday, commissionSoFar, prizesSoFar, commissionPct, commissionTierLabel, leaderName });
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const initialMonth = firstDayOfMonth(todayStr());
      await Promise.all([loadStats(profile, initialMonth), loadPersonal(profile, initialMonth)]);
      if (!active) return;
      didInit.current = true;
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  useEffect(() => {
    if (!didInit.current || !selectedMonth) return;
    loadStats(profile, selectedMonth);
    loadPersonal(profile, selectedMonth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth]);

  // Modal de "a loja bateu a meta": um pop-up por nível batido (Meta, Super Meta, Hiper Meta…) do
  // mês que ACABOU de fechar, uma única vez por gerente/mês/nível, no primeiro acesso após a virada
  // (ver closedMonthStoreGoalCelebrations em goalCelebrations.js — 2026-09-30, antes disparava no
  // meio do mês e com dado misturado entre meses). Fetch próprio, independente do mês selecionado;
  // vendido = mesma soma da equipe usada no herocard. Nunca em "ver como".
  useEffect(() => {
    if (viewedBySupervisor) return;
    let active = true;
    (async () => {
      const newly = await closedMonthStoreGoalCelebrations({
        profileId: profile.id,
        loadGoals: async (m) => {
          const { data } = await supabase.from("sales_goals").select("id, name, store_total, non_monetary_prize").eq("loja_id", profile.loja_id).eq("month", m).order("store_total", { ascending: true });
          return data || [];
        },
        loadSold: async (m) => {
          const { data: emps } = await supabase.from("profiles").select("id").eq("gerente_id", profile.id).eq("role", "colaborador");
          const ids = (emps || []).map((e) => e.id);
          if (!ids.length) return 0;
          const { data } = await supabase.from("sales_entries").select("daily_amount").in("employee_id", ids).gte("entry_date", m).lt("entry_date", nextMonth(m));
          return (data || []).reduce((s, e) => s + Number(e.daily_amount || 0), 0);
        },
      });
      if (active && newly.length) setStoreGoalCelebrations((q) => [...q, ...newly]);
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id, viewedBySupervisor]);

  const activePacing = activeGoal?.pacing || "dia";
  const tierPick = useTierPick(goalsList.map((g) => ({ name: g.name, total: Number(g.store_total) })), hero.soldLoja, `${profile.loja_id}|${month}`);
  const remaining = isCurrentMonth ? remainingPeriodsInMonth(month, today, activePacing) : 0;
  const restoDaMeta = Math.max(0, hero.metaLoja - hero.soldLoja);
  // 2026-12: o "falta" é sempre pra próxima camada ainda não batida — o rótulo diz qual (antes dizia "meta do mês" mesmo quando era a Super Meta).
  const nextTierName = ([...goalsList].sort((a, b) => Number(a.store_total) - Number(b.store_total)).find((g) => hero.soldLoja < Number(g.store_total)) || {}).name;
  // com a chave ligada, o período atual recebe a fatia do "falta" proporcional ao peso dos seus
  // dias da semana em vez de 1/remaining; sem peso utilizável, cai no linear de sempre.
  const weightedShare = weekdayWeights.active && isCurrentMonth ? weightedPeriodShare(month, today, activePacing, weekdayWeights.weights) : null;
  // 2026-12-26: camada escolhida no TierPicker (padrão = camada em jogo) define a meta de hoje e a dos próximos dias.
  const restoSel = tierPick.tier ? tierPick.resto : restoDaMeta;
  const dailyGoal = isCurrentMonth && remaining > 0 ? (weightedShare != null ? restoSel * weightedShare : restoSel / remaining) : 0;
  const personalTasksToday = personalTasks.filter((t) => isTaskDueOn(t, today));

  // Prêmio extra: mostra fixo o mês inteiro assim que QUALQUER meta da loja tiver uma premiação
  // extra cadastrada, não só a que está "em jogo" no momento — senão o aviso some assim que a loja
  // ultrapassa a meta que carrega o prêmio (pedido do Felipe, achado num caso real na ArmyBR). Com
  // 2+ metas premiadas: mostra a de menor valor ainda não batida; se TODAS já foram batidas, cai
  // pra de MAIOR valor entre elas (a conquista mais recente/relevante), não a primeira da lista.
  const prizeGoalsAll = goalsList.filter((g) => g.non_monetary_prize && isPrizePeriodActive(g));
  const extraPrizeGoal = prizeGoalsAll.find((g) => hero.soldLoja < Number(g.store_total)) || prizeGoalsAll[prizeGoalsAll.length - 1] || null;

  async function handleDownloadReport(options) {
    if (reportLoading) return;
    setReportLoading(true);
    try {
      const { data: empresaRow } = await supabase.from("empresas").select("name").eq("id", profile.empresa_id).single();
      const reportData = await buildMonthlyReportData({
        lojaId: profile.loja_id,
        isConsorcio: false,
        lojaName,
        empresaName: empresaRow?.name || "",
        gerenteId: profile.id,
        gerenteName: profile.full_name,
        month,
      });
      await downloadMonthlyReportPdf(reportData, options);
      setReportModalOpen(false);
    } finally {
      setReportLoading(false);
    }
  }

  if (viewingEmployee) {
    return (
      <ColaboradorView
        key={viewingEmployee.id}
        profile={viewingEmployee}
        tab={tab}
        viewedByManager
        onBack={() => setViewingEmployee(null)}
      />
    );
  }

  return (
    <div className="space-y-6">
      {storeGoalCelebrations.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <Confetti />
          <div className="card max-w-sm w-full text-center animate-bounce-in border-purple/30">
            <div className="flex justify-center mb-3 animate-wiggle">
              <Trophy size={56} className="text-pink" />
            </div>
            <h2 className="text-xl font-extrabold gradient-text">Parabéns, {profile.full_name.split(" ")[0]}!</h2>
            <p className="text-sm text-muted mt-2 flex items-center justify-center gap-1.5 flex-wrap">
              A loja bateu a <span className="font-bold text-navy">{storeGoalCelebrations[0].name}</span> de {monthLabel(storeGoalCelebrations[0].month)}! <PartyPopper size={15} className="text-orange" />
            </p>
            {storeGoalCelebrations[0].non_monetary_prize && (
              <p className="text-xs font-bold text-navy bg-pink/10 rounded-lg py-2 px-3 mt-3 flex items-center justify-center gap-1.5">
                <PartyPopper size={13} /> Prêmio extra: {storeGoalCelebrations[0].non_monetary_prize}
              </p>
            )}
            <button className="btn-hype mt-5 w-full" onClick={() => setStoreGoalCelebrations((q) => q.slice(1))}>
              {storeGoalCelebrations.length > 1 ? "Bora pra próxima!" : "Show de bola!"}
            </button>
          </div>
        </div>
      )}
      {storeGoalCelebrations.length === 0 && closingWinners.length > 0 && (
        <MonthClosingCongratsModal
          winner={closingWinners[0]}
          role="gerente"
          firstName={profile.full_name.split(" ")[0]}
          monthLabelText={closingTargetMonthLabel()}
          onClose={async () => {
            await markClosingWinnerSeen(closingWinners[0].id);
            setClosingWinners((q) => q.slice(1));
          }}
        />
      )}
      {storeGoalCelebrations.length === 0 && closingWinners.length === 0 && (
        <MonthClosingAskModal
          open={showClosingAsk}
          role="gerente"
          monthLabel={closingTargetMonthLabel()}
          onConfirm={async () => {
            const { error } = await supabase.rpc("confirm_month_closing_gerente", { p_month: closingTargetMonth() });
            if (error) throw error;
            setShowClosingAsk(false);
          }}
          onDismiss={() => setShowClosingAsk(false)}
        />
      )}

      <PendingActivitiesModal
        open={pendingModalOpen}
        onClose={() => setPendingModalOpen(false)}
        empIds={teamEmps.map((e) => e.id)}
        employeeNameById={Object.fromEntries(teamEmps.map((e) => [e.id, e.full_name]))}
        onChanged={() => loadStats(profile, selectedMonth)}
      />

      <ReportOptionsModal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        onConfirm={handleDownloadReport}
        loading={reportLoading}
      />

      {/* 2026-12: faixa única de "ver como", na paleta (antes verde-água/dourada). Some quando o
          Master já mostra a faixa dele por cima (hideViewBanner) — não empilha duas faixas. */}
      {viewedBySupervisor && !hideViewBanner && (
        <div className="flex items-center justify-between gap-3 flex-wrap p-3 rounded-xl bg-gold/10 border border-gold/30">
          <span className="text-xs font-semibold text-navy flex items-center gap-1.5">
            <Eye size={14} className="text-goldtext" /> Visualizando como {profile.full_name} — mesma tela que ele(a) vê ao entrar
          </span>
          {onBack && (
            <button onClick={onBack} className="btn-outline !py-1.5 !text-xs whitespace-nowrap flex items-center gap-1">
              <ArrowLeft size={13} /> Voltar
            </button>
          )}
        </div>
      )}

      {tab === "atividades" && (
        <>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <h1 className="text-lg sm:text-xl font-bold text-navy flex items-center gap-2">
              <greet.Icon size={20} className="text-orange" /> {greet.word}, {profile.full_name.split(" ")[0]}!
            </h1>
            <div className="flex items-center gap-2 flex-wrap">
              {!viewedBySupervisor && (
                <MonthClosingButton
                  profileId={profile.id}
                  month={month}
                  rpcName="confirm_month_closing_gerente"
                  role="gerente"
                  onClosed={(m) => { if (m === closingTargetMonth()) setShowClosingAsk(false); }}
                />
              )}
              <button
                type="button"
                onClick={() => setReportModalOpen(true)}
                disabled={reportLoading}
                title="Relatório do mês (PDF)"
                aria-label="Relatório do mês (PDF)"
                className="btn-outline !py-1.5 !px-2.5 sm:!px-5 !text-xs flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60 shrink-0"
              >
                {reportLoading ? <Loader2 size={15} className="animate-spin" /> : <FileDown size={15} />}
                <span className="hidden sm:inline">Relatório do mês (PDF)</span>
              </button>
              <MonthNav month={month} onChange={setSelectedMonth} maxMonth={firstDayOfMonth(today)} />
            </div>
          </div>

          <div className="hero-card reveal-up">
            {goalsList.length === 0 && isCurrentMonth ? (
              <HeroNoGoals monthName={monthLabel(month).split(" de ")[0]} placeName={lojaName} sold={hero.soldLoja} canManage />
            ) : (<>
            <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-4 min-w-0 flex-1 basis-[320px]">
            <div className="min-w-0 flex-1">
            <div className="relative flex items-center gap-2 mb-3">
              <Store size={16} className="text-goldlight" />
              <span className="text-xs font-semibold text-white/70">{isCurrentMonth ? PACING_HERO_LABEL[activePacing] : `Vendido em ${monthLabel(month)}`} · {lojaName || "sua loja"}</span>
            </div>
            <AutoFitText className="relative text-4xl sm:text-5xl font-extrabold text-white leading-tight">{formatBRL(isCurrentMonth ? dailyGoal : hero.soldLoja)}</AutoFitText>
            <p className="relative text-xs font-semibold text-white/60 mt-1">
              {isCurrentMonth ? `pra bater a ${tierPick.tier ? tierPick.tier.name : "meta da loja"} em ${remaining} ${PACING_UNIT[activePacing]}${remaining !== 1 ? "s" : ""} restante${remaining !== 1 ? "s" : ""}` : "mês fechado"}
            </p>
            {goalsList.length === 0 && isCurrentMonth && (
              <p className="relative text-xs font-semibold text-white/60 mt-1">Vendido até hoje: {formatBRL(hero.soldLoja)}</p>
            )}
            {weightedShare != null && (
              <span className="relative inline-flex items-center mt-2.5 text-[10px] font-bold rounded-full px-2.5 py-1 bg-white/10 border border-white/15 text-goldlight">◆ Ajustado pelo dia da semana</span>
            )}
            </div>
            <GoalRing sold={hero.soldLoja} tiers={goalsList.map((g) => g.store_total)} />
            </div>
            {/* redesign v2 (2026-11-28): líder de vendas sobe pro herocard (saiu da fileira de KPIs
                pra não duplicar). Mesma fonte de antes: storeRanking[0] = maior venda do mês. */}
            {storeRanking.length > 0 && Number(storeRanking[0].sold) > 0 && (
              <div className="relative flex items-center gap-3 rounded-2xl bg-white/[0.06] border border-white/10 px-3.5 py-3 max-w-full animate-pop">
                <Avatar name={storeRanking[0].name} avatarUrl={storeRanking[0].avatar_url} size={42} className="ring-2 ring-goldlight/60" />
                <div className="min-w-0">
                  <p className="text-[10.5px] font-bold text-white/60 flex items-center gap-1"><Trophy size={11} className="text-goldlight" /> Líder de vendas</p>
                  <p className="text-sm font-extrabold text-white truncate max-w-[180px]">{storeRanking[0].name}</p>
                  <p className="text-xs font-bold text-goldlight whitespace-nowrap">{formatBRL(storeRanking[0].sold)}</p>
                </div>
              </div>
            )}
            </div>
            {/* seletor de camada em linha cheia (embaixo do anel) — no celular a coluna da esquerda é estreita e quebrava os 3 botões em 2 linhas */}
            {isCurrentMonth && <TierPicker tp={tierPick} sold={hero.soldLoja} className="mt-4" />}
            <TierBar sold={hero.soldLoja} tiers={goalsList.map((g) => ({ name: g.name, total: Number(g.store_total) }))} />
            {activePacing === "dia" && isCurrentMonth && (
              <NextDaysGoals month={month} today={today} resto={restoSel} tierName={tierPick.tier?.name} weights={weightedShare != null ? weekdayWeights.weights : null} />
            )}
            </>)}
          </div>

          <div className="kpi-row reveal-up">
              <div className="kpi-tile">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-navy">{formatBRL(restoDaMeta)}</AutoFitText>
                <p className="text-[11px] font-semibold text-muted mt-0.5 flex items-center gap-1"><Rocket size={11} className="shrink-0" /> {nextTierName ? `Falta pra ${nextTierName}` : goalsList.length ? "Todas as metas batidas" : "Falta pra meta do mês"}</p>
              </div>
              <div className="kpi-tile">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-navy">{remaining}</AutoFitText>
                <p className="text-[11px] font-semibold text-muted mt-0.5 flex items-center gap-1"><CalendarClock size={11} className="shrink-0" /> Dias restantes no mês</p>
              </div>
              <button
                type="button"
                className="kpi-tile text-left cursor-pointer hover:border-gold transition-colors"
                onClick={() => setPendingModalOpen(true)}
              >
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-navy">{hero.pendingToday}</AutoFitText>
                <p className="text-[11px] font-semibold text-muted mt-0.5 flex items-center gap-1"><ListTodo size={11} className="shrink-0" /> Atividades pendentes</p>
              </button>
              <div className="kpi-tile">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-navy">{formatBRL(hero.commissionSoFar)}</AutoFitText>
                <p className="text-[11px] font-semibold text-muted mt-0.5 flex items-center gap-1"><Coins size={11} className="shrink-0" /> Comissão até agora</p>
                {hero.metaLoja > 0 && (
                  <p className="text-[10px] text-muted mt-0.5">{hero.commissionPct}% · {hero.commissionTierLabel}</p>
                )}
              </div>
          </div>

          {extraPrizeGoal && (
            <div className="rounded-xl py-2.5 px-4 bg-pink/10 flex items-center gap-2 reveal-up">
              <PartyPopper size={16} className="text-pink shrink-0" />
              <p className="text-xs font-bold text-navy">Prêmio extra ativo {prizeWindowLabel(extraPrizeGoal.prize_period_type)}: {extraPrizeGoal.non_monetary_prize} — vale se a loja bater a {extraPrizeGoal.name}</p>
            </div>
          )}
        </>
      )}

      {/* Metas/Online não têm herocard próprio (só a aba Início tem), mas ainda dependem do mês
          selecionado — sem esse seletor aqui, ficavam presas no mês corrente/último escolhido na
          aba Início, sem forma de trocar. maxMonth libera o mês seguinte de propósito (só aqui,
          Início continua travado no corrente) — pedido do Felipe pra dar pra planejar a meta
          antes do mês virar de verdade. */}
      {(tab === "metas" || tab === "online" || tab === "equipe") && (
        <div className="flex items-center justify-end">
          {/* Equipe (advertências/premiações do mês) fica travada no mês corrente, igual ao Início */}
          <MonthNav month={month} onChange={setSelectedMonth} maxMonth={tab === "equipe" ? firstDayOfMonth(today) : nextMonth(today)} />
        </div>
      )}

      {/* as abas Placar/Colaboradores/Tarefas/Advertências/Premiações (dentro do EmpresaDashboard)
          ficam logo abaixo do herocard, em todos os usuários — os cards de apoio (distribuição da
          meta, ranking, painel pessoal) vêm depois, não entre o herocard e as abas. */}
      <EmpresaDashboard
        lojaId={profile.loja_id}
        empresaId={profile.empresa_id}
        viewerRole="gerente"
        viewerId={profile.id}
        tab={tab}
        month={month}
        onOpenEmployee={setViewingEmployee}
        atSub={atSub}
        onAtSubChange={setAtSub}
      />

      {tab === "atividades" && atSub === "placar" && (
        <>
          {hero.metaLoja > 0 && (
            <div className="card animate-pop border-orange/20">
              <p className="label flex items-center gap-1.5"><Trophy size={14} /> Barra de vendas da equipe — {monthLabel(month)}</p>
              <ProgressBar pct={Math.min(100, (hero.soldLoja / hero.metaLoja) * 100)} />
              <p className="text-xs text-muted mt-2">{formatBRL(hero.soldLoja)} vendido de {formatBRL(hero.metaLoja)} de meta.</p>
            </div>
          )}

          {activeGoal && (
            <div className="card animate-pop border-orange/20">
              <p className="label mb-3 flex items-center gap-1.5"><Target size={14} /> Distribuição da meta em jogo — {activeGoal.name}</p>
              {teamEmps.length === 0 ? (
                <p className="text-sm text-muted">Nenhum colaborador na equipe ainda.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {teamEmps.map((emp) => {
                    const alloc = activeGoalAllocs.find((a) => a.employee_id === emp.id);
                    return (
                      <li key={emp.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                        <span className="text-navy font-medium truncate min-w-0">{emp.full_name}</span>
                        <span className="text-muted shrink-0 whitespace-nowrap">{alloc ? formatBRL(alloc.amount) : "sem distribuição"}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {storeRanking.length > 0 && (
            <div className="card-dark animate-pop">
              <p className="label-dark mb-3 flex items-center gap-1.5"><Trophy size={14} className="text-goldlight" /> Ranking de vendas — {monthLabel(month)}</p>
              <SalesRanking rows={storeRanking} />
            </div>
          )}

          {teamActivity.length > 0 && (
            <div className="card animate-pop">
              <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
                <p className="label mb-0 flex items-center gap-1.5"><CheckSquare size={14} /> Atividades por colaborador</p>
                <div className="flex items-center gap-3 text-[10px] text-muted font-medium">
                  <span className="flex items-center gap-1"><Led color="red" size={8} /> atrasada</span>
                  <span className="flex items-center gap-1"><Led color="yellow" size={8} /> pendente hoje</span>
                  <span className="flex items-center gap-1"><Led color="green" size={8} /> em dia</span>
                </div>
              </div>
              <ul className="divide-y divide-line">
                {teamActivity.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 py-2 text-xs sm:text-sm">
                    <span className="flex items-center gap-2 min-w-0">
                      <Led color={a.status} size={9} />
                      <span className="font-medium text-navy truncate">{a.name}</span>
                    </span>
                    <span className="text-muted shrink-0 whitespace-nowrap">{a.completed}/{a.expected} tarefas</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(personalTasksToday.length > 0 || personalWarnings.length > 0 || personalPrizes.length > 0) && (
            <div className="card border-teal/20">
              <p className="label mb-3 flex items-center gap-1.5"><CheckSquare size={14} /> Painel pessoal (definido pelo supervisor)</p>
              {personalTasksToday.length > 0 && (
                <div className="mb-3">
                  <p className="text-xs text-muted mb-2">Suas tarefas de hoje</p>
                  <ul className="divide-y divide-line">
                    {personalTasksToday.map((t) => {
                      const done = !!personalCompletions[t.id]?.completed;
                      return (
                        <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
                          <button
                            onClick={() => togglePersonalTask(t.id)}
                            className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 font-bold text-white transition-all ${done ? "" : "bg-line text-muted hover:bg-line/70"}`}
                            style={done ? { background: "linear-gradient(135deg, #84cc16, #0d9488)" } : undefined}
                          >
                            {done && <Check size={13} strokeWidth={3} />}
                          </button>
                          <span className={done ? "text-navy line-through" : "text-navy"}>{t.title}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              <div className="flex items-center gap-4 text-xs text-muted flex-wrap">
                {personalWarnings.length > 0 && (
                  <span className="flex items-center gap-1"><AlertTriangle size={13} className="text-warn" /> {personalWarnings.length} advertência(s) no mês</span>
                )}
                {personalPrizes.length > 0 && (
                  <span className="flex items-center gap-1"><Gift size={13} className="text-gold" /> {formatBRL(personalPrizes.reduce((s, p) => s + Number(p.amount || 0), 0))} em premiações no mês</span>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
