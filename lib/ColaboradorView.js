"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import {
  Target,
  Wallet,
  Trophy,
  Flame,
  PartyPopper,
  CheckSquare,
  Check,
  AlertTriangle,
  ThumbsUp,
  Rocket,
  FileText,
  CalendarClock,
  ListTodo,
  Coins,
  Gift,
  ArrowLeft,
  Eye,
  Medal,
  Globe,
  Receipt,
  CheckCircle2,
  Lock,
  Plus,
  X,
  Pencil,
  Trash2,
  PhoneCall,
} from "lucide-react";
import { supabase } from "./supabaseClient";
import ProgressBar from "./ProgressBar";
import Avatar from "./Avatar";
import CountUp from "./CountUp";
import MonthClosingCongratsModal from "./MonthClosingCongratsModal";
import { unseenClosingWinners, markClosingWinnerSeen, closingTargetMonthLabel } from "./monthClosing";
import { filterNewlyAchievedGoals, closedMonthStoreGoalCelebrations } from "./goalCelebrations";
import Confetti from "./Confetti";
import { CurrencyInput, PhoneInput } from "./MaskedInputs";
import DateNav from "./DateNav";
import MonthNav from "./MonthNav";
import AutoFitText from "./AutoFitText";
import TierBar from "./TierBar";
import GoalRing from "./GoalRing";
import HeroNoGoals from "./HeroNoGoals";
import { useTierPick, TierPicker } from "./NextDaysGoals";
import SalesRanking from "./SalesRanking";
import ConfirmModal from "./ConfirmModal";
import { useSavedNotice } from "./SavedNotice";
import { useShellFab } from "./AppShell";
import { createPortal } from "react-dom";
import { calcIndividualPct, formatBRL, formatPct, motivationalMessage, currentGoalTarget } from "./scoring";
import { todayStr, firstDayOfMonth, remainingPeriodsInMonth, PACING_HERO_LABEL, PACING_UNIT, monthLabel, greeting, isTaskDueOn, isPrizePeriodActive, prizeWindowLabel } from "./date";

// Mesmo padrão de medalha usada nos rankings de HierarchyHome.js (.rank-pos/.rank-pos-1/2/3/plain).
function rankPosClass(idx) {
  if (idx === 0) return "rank-pos-1";
  if (idx === 1) return "rank-pos-2";
  if (idx === 2) return "rank-pos-3";
  return "rank-pos-plain";
}

// Reaproveita exatamente a mesma experiência do colaborador (herocard, metas, tarefas do dia,
// advertências, lançamento de venda) — usado tanto pela própria página do colaborador quanto pelo
// gerente, quando ele clica em um colaborador na aba "Colaboradores" pra ver/agir como se tivesse
// entrado com o id daquela pessoa. Monte com key={profile.id} pra garantir estado limpo por pessoa.
export default function ColaboradorView({ profile, tab, viewedByManager = false, hideViewBanner = false, onBack }) {
  const notifySaved = useSavedNotice();
  const [tasks, setTasks] = useState([]);
  const [todayCompletions, setTodayCompletions] = useState({});
  const [viewDate, setViewDate] = useState(todayStr());
  const [dayCompletions, setDayCompletions] = useState({});
  const [individualPct, setIndividualPct] = useState(0);
  const [warnings, setWarnings] = useState([]);
  const [settings, setSettings] = useState({ warning_penalty_points: 10, team_threshold_pct: 95, monthly_prize: 1000 });
  const [showCongrats, setShowCongrats] = useState(false);
  const [goalCelebrations, setGoalCelebrations] = useState([]); // fila de níveis de meta batidos, um modal por vez
  const [ativacaoCelebration, setAtivacaoCelebration] = useState(false); // meta diária de contatos batida — só 1 por dia, sem fila (não é em camadas)
  const [closingWinners, setClosingWinners] = useState([]); // ritual de fechamento de mês — 1º/2º lugar da equipe
  const [prizeCelebrations, setPrizeCelebrations] = useState([]); // premiação em dinheiro lançada pelo gestor (employee_prizes) — fila de linhas ainda não vistas (seen_at is null)

  const [selectedMonth, setSelectedMonth] = useState(firstDayOfMonth(todayStr()));
  const didInit = useRef(false);

  const [goals, setGoals] = useState([]);
  const [storeGoalsList, setStoreGoalsList] = useState([]); // metas raw da loja, pra barra "geral"
  const [storeGoalCelebrations, setStoreGoalCelebrations] = useState([]); // "a loja bateu a meta" — fila de níveis, mesmo padrão de GerenteView.js/ColaboradorViewConsorcio.js
  const [commissionSettings, setCommissionSettings] = useState({ non_achievement_colaborador_pct: 0 });
  const [prizes, setPrizes] = useState([]);
  const [entries, setEntries] = useState([]);
  const [entryDate, setEntryDate] = useState(todayStr());
  const [entryValue, setEntryValue] = useState("");
  const [savingEntry, setSavingEntry] = useState(false);
  const [entryMsg, setEntryMsg] = useState("");
  const [storeRanking, setStoreRanking] = useState([]);
  const [showFolgaModal, setShowFolgaModal] = useState(false);
  const [saleSheetOpen, setSaleSheetOpen] = useState(false); // 2026-11-28: folha de baixo do "Lançar venda de hoje"
  const [confirmDeleteEntry, setConfirmDeleteEntry] = useState(null);

  // Módulo "Online" (2026-07-27) — totalmente independente do resto desta tela (tabelas próprias
  // online_goals/online_sales, nenhuma leitura/escrita em sales_goals/sales_entries aqui).
  const [onlineGoals, setOnlineGoals] = useState([]);
  const [onlineSales, setOnlineSales] = useState([]);
  const [onlineCelebrations, setOnlineCelebrations] = useState([]);
  const [onlineFormOpen, setOnlineFormOpen] = useState(false);
  const [oDate, setODate] = useState(todayStr());
  const [oClientName, setOClientName] = useState("");
  const [oClientCode, setOClientCode] = useState("");
  const [oAmount, setOAmount] = useState("");
  const [oNf, setONf] = useState("");
  const [oSaving, setOSaving] = useState(false);
  const [oMsg, setOMsg] = useState("");
  const [oEditModal, setOEditModal] = useState(null);
  const [oeClientName, setOeClientName] = useState("");
  const [oeClientCode, setOeClientCode] = useState("");
  const [oeAmount, setOeAmount] = useState("");
  const [oeNf, setOeNf] = useState("");
  const [oeDate, setOeDate] = useState("");
  const [oeSaving, setOeSaving] = useState(false);
  const [oConfirmDelete, setOConfirmDelete] = useState(null);

  // 2026-07-29: Ativação Online — a tarefa (toggle + meta) é criada/controlada só pelo gerente
  // (lib/EmpresaDashboard.js OnlineTab). Aqui é só leitura da tarefa ativa + lançamento dos
  // contatos individuais. actTask = null quando a loja nunca ativou a campanha ainda — nesse
  // caso a UI toda fica escondida (sem card vazio confundindo o colaborador).
  const [actTask, setActTask] = useState(null);
  const [actFormOpen, setActFormOpen] = useState(false);
  const [actName, setActName] = useState("");
  const [actPhone, setActPhone] = useState("");
  const [actCode, setActCode] = useState("");
  const [actSaving, setActSaving] = useState(false);
  const [actMsg, setActMsg] = useState("");
  const [todayContacts, setTodayContacts] = useState([]);
  const [actDashDate, setActDashDate] = useState(todayStr());
  const [otherDayContacts, setOtherDayContacts] = useState([]);
  const [actEditModal, setActEditModal] = useState(null);
  const [aeName, setAeName] = useState("");
  const [aePhone, setAePhone] = useState("");
  const [aeCode, setAeCode] = useState("");
  const [aeSaving, setAeSaving] = useState(false);
  const [aeMsg, setAeMsg] = useState("");
  const [actConfirmDelete, setActConfirmDelete] = useState(null);

  const today = todayStr();
  const month = selectedMonth || firstDayOfMonth(today);
  const isCurrentMonth = month === firstDayOfMonth(today);
  // 2026-11-28: botão flutuante "+" (celular, AppShell) abre a folha de "Lançar venda de hoje"
  useShellFab(tab === "atividades" && isCurrentMonth ? {
    key: "lancar-venda",
    label: "Lançar venda de hoje",
    onClick: () => { setEntryDate(todayStr()); setEntryValue(""); setEntryMsg(""); setSaleSheetOpen(true); },
  } : null);
  const greet = greeting();
  // só as tarefas que valem hoje (diária sempre, semanal só no seu dia, única só na sua data) —
  // é o conjunto usado no checklist "de hoje", na barra do dia e no aviso de 100% concluído.
  const todayTasksList = tasks.filter((t) => isTaskDueOn(t, today));
  // idem, mas pro dia sendo navegado no checklist (DateNav) — pode ser um dia anterior.
  const viewTasksList = tasks.filter((t) => isTaskDueOn(t, viewDate || today));

  const loadAll = useCallback(async (uid, lojaId, monthArg) => {
    const { data: settingsRow } = await supabase.from("app_settings").select("*").eq("loja_id", lojaId).single();
    if (settingsRow) setSettings(settingsRow);
    const penalty = settingsRow?.warning_penalty_points ?? 10;

    const nextMonth = new Date(monthArg + "T00:00:00");
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const nextMonthStr = nextMonth.toISOString().slice(0, 10);

    const { data: myTasks } = await supabase
      .from("tasks")
      .select("*")
      .eq("employee_id", uid)
      .eq("active", true)
      .order("created_at");
    setTasks(myTasks || []);

    // só semeia (e conta como "pendente hoje") a tarefa no dia em que ela realmente vale — diária
    // sempre, semanal só no seu dia da semana, única só na sua data. O total do mês (expected/
    // completed) continua olhando TODAS as tarefas ativas, porque uma semanal/única também soma
    // completions em dias que não são hoje.
    const todayTasks = (myTasks || []).filter((t) => isTaskDueOn(t, today));

    if (todayTasks.length) {
      const rows = todayTasks.map((t) => ({ task_id: t.id, completion_date: today }));
      await supabase.from("task_completions").upsert(rows, { onConflict: "task_id,completion_date", ignoreDuplicates: true });
    }

    const todayTaskIds = todayTasks.map((t) => t.id);
    const taskIds = (myTasks || []).map((t) => t.id);
    if (taskIds.length) {
      const { data: todayRows } = todayTaskIds.length
        ? await supabase
            .from("task_completions")
            .select("*")
            .in("task_id", todayTaskIds)
            .eq("completion_date", today)
        : { data: [] };
      const map = {};
      (todayRows || []).forEach((r) => (map[r.task_id] = r));
      setTodayCompletions(map);

      const { data: monthRows } = await supabase
        .from("task_completions")
        .select("completed, completion_date")
        .in("task_id", taskIds)
        .gte("completion_date", monthArg)
        .lt("completion_date", nextMonthStr);
      const expected = (monthRows || []).length;
      const completed = (monthRows || []).filter((r) => r.completed).length;

      const { data: monthWarnings } = await supabase
        .from("warnings")
        .select("*")
        .eq("employee_id", uid)
        .gte("warning_date", monthArg)
        .lt("warning_date", nextMonthStr)
        .order("warning_date", { ascending: false });
      setWarnings(monthWarnings || []);

      setIndividualPct(
        calcIndividualPct({ completed, expected, warningsCount: (monthWarnings || []).length, penaltyPerWarning: penalty })
      );
    } else {
      const { data: monthWarnings } = await supabase
        .from("warnings")
        .select("*")
        .eq("employee_id", uid)
        .gte("warning_date", monthArg)
        .lt("warning_date", nextMonthStr)
        .order("warning_date", { ascending: false });
      setWarnings(monthWarnings || []);
      setIndividualPct(calcIndividualPct({ completed: 0, expected: 0, warningsCount: (monthWarnings || []).length, penaltyPerWarning: penalty }));
    }

    const { data: goalRows } = await supabase.from("sales_goals").select("*").eq("month", monthArg).order("store_total");
    const { data: allocRows } = await supabase.from("sales_goal_allocations").select("*").eq("employee_id", uid);
    const combined = (goalRows || [])
      .map((g) => ({ goal: g, allocation: (allocRows || []).find((a) => a.goal_id === g.id) }))
      .filter((x) => x.allocation);
    setGoals(combined);
    // Metas RAW da loja (todas, não só as que têm alocação pra este colaborador) — usadas pra
    // calcular a barra "geral da loja" (mesmo padrão de ColaboradorViewConsorcio.js/storeSoldLoja),
    // já que a meta geral compara o total vendido pela loja inteira, não a alocação individual.
    setStoreGoalsList(goalRows || []);

    const { data: commissionRow } = await supabase
      .from("commission_settings")
      .select("*")
      .eq("loja_id", lojaId)
      .eq("month", monthArg)
      .maybeSingle();
    setCommissionSettings(commissionRow || { non_achievement_colaborador_pct: 0 });

    const { data: entryRows } = await supabase
      .from("sales_entries")
      .select("*")
      .eq("employee_id", uid)
      .gte("entry_date", monthArg)
      .lt("entry_date", nextMonthStr)
      .order("entry_date", { ascending: false });
    setEntries(entryRows || []);

    const { data: prizeRows } = await supabase.from("employee_prizes").select("*").eq("employee_id", uid).eq("month", monthArg);
    setPrizes(prizeRows || []);

    // ranking de vendas entre os colaboradores da mesma loja, no mês selecionado — usado no
    // card "Ranking de vendas" e na posição exibida no herocard. Vem de uma function no banco
    // (get_store_sales_ranking) porque a RLS de "profiles" não deixa um colaborador comum
    // enxergar os perfis de outros colegas — só quem tem can_view_loja (gerente/sócio/supervisor/
    // master). A function roda com SECURITY DEFINER e confere a permissão internamente.
    const { data: rankingRows } = await supabase.rpc("get_store_sales_ranking", { p_month: monthArg, p_loja: lojaId });
    setStoreRanking((rankingRows || []).map((r) => ({ id: r.employee_id, name: r.full_name, avatar_url: r.avatar_url, sold: Number(r.sold) || 0 })));
  }, [today]);

  // Módulo "Online" — carregamento próprio, separado de loadAll de propósito (independência
  // total: nada aqui toca sales_goals/sales_entries nem é tocado por eles).
  const loadOnline = useCallback(async (uid, lojaId, monthArg) => {
    const nextMonth = new Date(monthArg + "T00:00:00");
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const nextMonthStr = nextMonth.toISOString().slice(0, 10);

    const { data: goalRows } = await supabase
      .from("online_goals")
      .select("*")
      .eq("loja_id", lojaId)
      .eq("month", monthArg)
      .order("target_amount", { ascending: true });
    setOnlineGoals(goalRows || []);

    const { data: saleRows } = await supabase
      .from("online_sales")
      .select("*")
      .eq("employee_id", uid)
      .gte("sale_date", monthArg)
      .lt("sale_date", nextMonthStr)
      .order("sale_date", { ascending: false });
    setOnlineSales(saleRows || []);
  }, []);

  // Módulo "Ativação Online" — carregamento próprio, separado de loadOnline de propósito: meta/
  // venda Online são mensais (dependem do MonthNav), ativação é diária e nunca olha pro mês
  // selecionado.
  const loadActivation = useCallback(async (uid, lojaId) => {
    const { data: taskRow } = await supabase
      .from("tasks")
      .select("*")
      .eq("employee_id", uid)
      .eq("loja_id", lojaId)
      .eq("title", "Ativação Online")
      .eq("task_type", "ativacao_online")
      .eq("active", true)
      // 2026-12-03 (bug real, Bárbara/ArmyBR Anália Franco): com 2 tarefas ativas duplicadas o
      // .maybeSingle() dava erro e a seção inteira de lançar ativação sumia da aba Online.
      // Pega a mais recente em vez de quebrar.
      .order("created_at", { ascending: false })
      .limit(1);
    setActTask((taskRow && taskRow[0]) || null);

    const { data: todayRows } = await supabase
      .from("online_activations")
      .select("*")
      .eq("employee_id", uid)
      .eq("contact_date", todayStr())
      .order("created_at", { ascending: false });
    setTodayContacts(todayRows || []);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const initialMonth = firstDayOfMonth(todayStr());
      await Promise.all([
        loadAll(profile.id, profile.loja_id, initialMonth),
        loadOnline(profile.id, profile.loja_id, initialMonth),
        loadActivation(profile.id, profile.loja_id),
      ]);
      if (!active) return;
      didInit.current = true;
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  // Premiação em dinheiro lançada pelo gestor: além do push (já existia), o colaborador vê um
  // modal de "você ganhou uma premiação de R$X" na próxima vez que abrir o app — qualquer linha de
  // employee_prizes ainda não vista (seen_at is null), de qualquer mês, não só o selecionado.
  // Nunca roda em "ver como" (gerente vendo a tela do colaborador não deve marcar como visto).
  useEffect(() => {
    if (viewedByManager) return;
    let active = true;
    (async () => {
      const { data } = await supabase
        .from("employee_prizes")
        .select("*")
        .eq("employee_id", profile.id)
        .is("seen_at", null)
        .order("created_at", { ascending: true });
      if (active) setPrizeCelebrations(data || []);
    })();
    return () => { active = false; };
  }, [profile.id, viewedByManager]);

  async function dismissPrizeCelebration(prizeId) {
    setPrizeCelebrations((q) => q.slice(1));
    await supabase.from("employee_prizes").update({ seen_at: new Date().toISOString() }).eq("id", prizeId);
  }

  useEffect(() => {
    if (!didInit.current || !selectedMonth) return;
    loadAll(profile.id, profile.loja_id, selectedMonth);
    loadOnline(profile.id, profile.loja_id, selectedMonth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth]);

  // Ritual de fechamento de mês — parabéns pro 1º/2º lugar da equipe quando o gerente confirma o
  // fechamento. Só na sessão real do colaborador (nunca em "ver como", onde o auth.uid() de
  // verdade é do gerente — a linha em monthly_closing_winners nem pertenceria a ele). Reavalia
  // toda vez que a aba Início é reaberta, já que o componente não desmonta ao trocar de aba.
  useEffect(() => {
    if (tab !== "atividades" || viewedByManager) return;
    let active = true;
    (async () => {
      const winners = await unseenClosingWinners(profile.id, "colaborador");
      if (active) setClosingWinners(winners);
    })();
    return () => { active = false; };
  }, [tab, profile.id, viewedByManager]);

  async function toggleTask(taskId) {
    // Ativação Online nunca pode ser marcada por aqui (clique direto no checklist) — as 3 formas
    // válidas de dar check são: contagem real de contatos batendo a meta
    // (check_online_activation_completion, no banco), check manual do gerente (via Tarefas do
    // painel dele) ou folga confirmada num dia passado (doSaveEntry, R$0 num dia diferente de
    // hoje). Mesmo padrão de defesa em profundidade usado em lib/ColaboradorViewConsorcio.js pro
    // task_type "contatos".
    const task = tasks.find((t) => t.id === taskId);
    if (task?.task_type === "ativacao_online") return;
    const current = todayCompletions[taskId];
    const newVal = !current?.completed;
    await supabase
      .from("task_completions")
      .update({ completed: newVal, completed_at: newVal ? new Date().toISOString() : null })
      .eq("task_id", taskId)
      .eq("completion_date", today);
    await loadAll(profile.id, profile.loja_id, month);

    if (newVal && !viewedByManager) {
      const willAllBeDone = todayTasksList.length > 0 && todayTasksList.every((t) => (t.id === taskId ? true : todayCompletions[t.id]?.completed));
      if (willAllBeDone) {
        const flagKey = `zmeta_congrats_${profile.id}_${today}`;
        if (typeof window !== "undefined" && !window.localStorage.getItem(flagKey)) {
          window.localStorage.setItem(flagKey, "1");
          setShowCongrats(true);
          // avisa gerente/supervisor/sócio (respeitando hierarquia e preferência de cada um) —
          // RPC tem guarda própria no banco (só reporta a própria conclusão) e é idempotente
          // por dia, então é seguro chamar aqui mesmo sem esperar a resposta.
          supabase.rpc("notify_tarefas_completas", { p_employee_id: profile.id }).then(() => {});
        }
      }
    }
  }

  useEffect(() => {
    if (!viewDate || !viewTasksList.length) { setDayCompletions(viewDate === today ? todayCompletions : {}); return; }
    if (viewDate === today) { setDayCompletions(todayCompletions); return; }
    let active = true;
    (async () => {
      const taskIds = viewTasksList.map((t) => t.id);
      const { data } = await supabase.from("task_completions").select("*").in("task_id", taskIds).eq("completion_date", viewDate);
      if (!active) return;
      const map = {};
      (data || []).forEach((r) => { map[r.task_id] = r; });
      setDayCompletions(map);
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewDate, tasks, today, todayCompletions]);

  async function saveEntry(e) {
    e.preventDefault();
    if (entryValue === "" || entryValue === null || entryValue === undefined || Number(entryValue) < 0) return;
    // venda R$0,00 pode significar que o colaborador não trabalhou naquele dia (folga) — em vez de
    // salvar direto, confirma com o usuário pra, se for o caso, já marcar as tarefas daquele dia
    // como concluídas automaticamente (não faz sentido cobrar tarefas de um dia de folga). 2026-08-18
    // (pedido do Felipe): pergunta também quando a data é hoje — antes só perguntava pra dias
    // passados, e R$0 hoje salvava direto sem avisar.
    if (Number(entryValue) === 0) {
      setShowFolgaModal(true);
      return;
    }
    await doSaveEntry(false);
  }

  async function doSaveEntry(isFolga) {
    setSavingEntry(true);
    setEntryMsg("");
    const { data: { session } } = await supabase.auth.getSession();
    const { error } = await supabase.from("sales_entries").upsert(
      {
        employee_id: profile.id,
        entry_date: entryDate,
        daily_amount: Number(entryValue),
        edited_by_manager: viewedByManager,
        created_by: session.user.id,
        updated_by: session.user.id,
        updated_at: new Date().toISOString(),
        empresa_id: profile.empresa_id,
        loja_id: profile.loja_id,
      },
      { onConflict: "employee_id,entry_date" }
    );

    if (!error && isFolga) {
      // Ativação Online tem 3 formas de dar check (confirmado com o Felipe, 2026-08-04): (1) a
      // contagem real de contatos batendo a meta, (2) check manual do gerente/superior, (3) folga
      // — venda R$0 confirmada aqui (2026-08-18: inclusive no dia de hoje). Por isso ela entra
      // igual às outras tarefas na lista de tarefas marcadas automaticamente quando confirma que
      // foi folga.
      const dueTasks = tasks.filter((t) => isTaskDueOn(t, entryDate));
      if (dueTasks.length) {
        const rows = dueTasks.map((t) => ({
          task_id: t.id,
          completion_date: entryDate,
          completed: true,
          completed_at: new Date().toISOString(),
        }));
        await supabase.from("task_completions").upsert(rows, { onConflict: "task_id,completion_date" });
      }
    }

    setSavingEntry(false);
    setShowFolgaModal(false);
    if (error) {
      setEntryMsg("Erro ao salvar: " + error.message);
    } else {
      setEntryMsg(isFolga ? "Lançamento salvo e tarefas do dia marcadas como concluídas (folga)." : "Lançamento salvo.");
      setEntryValue("");
      if (saleSheetOpen) {
        setSaleSheetOpen(false);
        notifySaved(isFolga ? "Lançamento salvo e tarefas do dia marcadas (folga)." : "Lançamento salvo.");
      }
      await loadAll(profile.id, profile.loja_id, month);
    }
  }

  async function deleteEntry(id) {
    await supabase.from("sales_entries").delete().eq("id", id);
    notifySaved("Lançamento excluído com sucesso.");
    await loadAll(profile.id, profile.loja_id, month);
  }

  const doneCount = todayTasksList.filter((t) => todayCompletions[t.id]?.completed).length;
  const pendingCount = isCurrentMonth ? todayTasksList.length - doneCount : 0;
  const todayPct = todayTasksList.length ? Math.round((doneCount / todayTasksList.length) * 100) : 0;
  const willRelease = individualPct >= Number(settings.team_threshold_pct);

  const soldSoFar = entries.reduce((s, en) => s + Number(en.daily_amount || 0), 0);
  const latestEntry = entries[0];

  // metas são níveis (Meta, Super Meta, Hiper Meta…) — não somam. O alvo "em jogo" é sempre o
  // próximo nível ainda não batido; se todos já foram batidos, fica valendo o último deles.
  const metaDoMes = currentGoalTarget(goals.map(({ allocation }) => allocation.amount), soldSoFar);
  const activeGoalItem = goals.find(({ allocation }) => soldSoFar < Number(allocation.amount)) || (goals.length ? goals[goals.length - 1] : null);
  const restoDaMeta = Math.max(0, metaDoMes - soldSoFar);
  const nextTierName = ([...goals].sort((a, b) => Number(a.allocation.amount) - Number(b.allocation.amount)).find(({ allocation }) => soldSoFar < Number(allocation.amount)) || {}).goal?.name;
  // Ritmo da meta ativa (dia/semana/quinzena/estágio, 2026-08-05) — generaliza o "falta pra meta de
  // hoje" pra qualquer régua escolhida na meta: remaining vira quantos períodos daquela régua ainda
  // restam (não só dias), e o que faltou num período já batido soma automaticamente no próximo
  // (remainingPeriodsInMonth cuida disso sozinho, olhando só quanto falta de hoje em diante).
  const activePacing = activeGoalItem?.goal?.pacing || "dia";
  const remaining = isCurrentMonth ? remainingPeriodsInMonth(month, today, activePacing) : 0;
  // 2026-12-26: colaborador também escolhe a camada (Meta/Super/Hiper) da meta de hoje — divisão linear, sem peso de dia da semana (só a meta da loja usa peso).
  const tierPick = useTierPick(goals.map(({ goal, allocation }) => ({ name: goal.name, total: Number(allocation.amount) })), soldSoFar, `${profile.id}|${month}`);
  const restoSel = tierPick.tier ? tierPick.resto : restoDaMeta;
  // todas as camadas batidas: em vez de "meta de hoje R$ 0,00" o herocard mostra o vendido do mês
  const allTiersHit = goals.length > 0 && !tierPick.tier;
  const dailyGoal = remaining > 0 ? restoSel / remaining : 0;

  // Meta geral da loja (todos os colaboradores, não só a alocação individual) — storeRanking já
  // vem de get_store_sales_ranking com TODOS os colaboradores ativos da loja, então somar dá o
  // total da loja no mês, mesma base de sales_goals.store_total (mesmo padrão de
  // ColaboradorViewConsorcio.js/storeSoldLoja, mas ali via query direta em crm_leads).
  const storeSoldLoja = storeRanking.reduce((s, r) => s + Number(r.sold || 0), 0);
  const metaLojaGeral = currentGoalTarget(storeGoalsList.map((g) => g.store_total), storeSoldLoja);
  // Meta geral em jogo (o item, não só o número) — o prêmio não-monetário é da loja inteira, então
  // tem que vir da camada da meta GERAL, não da individual (mesmo achado do Felipe já corrigido em
  // ColaboradorViewConsorcio.js: as duas podem divergir).
  const activeGoalGeralItem = storeGoalsList.find((g) => storeSoldLoja < Number(g.store_total)) || (storeGoalsList.length ? storeGoalsList[storeGoalsList.length - 1] : null);
  // Prêmio extra: fixo o mês inteiro assim que QUALQUER meta da loja tiver premiação extra
  // cadastrada, não só a que está "em jogo" — senão o aviso some assim que a loja ultrapassa a
  // meta que carrega o prêmio (pedido do Felipe, achado num caso real na ArmyBR). Com 2+ metas
  // premiadas: mostra a de menor valor ainda não batida (mais próxima); se TODAS já foram batidas,
  // cai pra de MAIOR valor entre elas (a conquista mais recente/relevante), não a primeira da lista.
  const prizeGoalsAll = storeGoalsList.filter((g) => g.non_monetary_prize && isPrizePeriodActive(g));
  const extraPrizeGoal = prizeGoalsAll.find((g) => storeSoldLoja < Number(g.store_total)) || prizeGoalsAll[prizeGoalsAll.length - 1] || null;

  let achievedTier = null;
  goals.forEach((g) => {
    if (soldSoFar >= Number(g.allocation.amount || 0)) achievedTier = g;
  });
  const activeCommissionPct = achievedTier
    ? Number(achievedTier.goal.commission_pct_colaborador) || 0
    : Number(commissionSettings.non_achievement_colaborador_pct) || 0;
  const activeTierLabel = achievedTier ? achievedTier.goal.name : "não atingimento";
  const commissionSoFar = soldSoFar * (activeCommissionPct / 100);

  // redesign v2 (2026-11-28): anel "meta de hoje" no herocard + prévia de impacto no "Lançar valor
  // vendido". Nenhuma regra nova — só as mesmas fórmulas de cima reaplicadas: meta de hoje =
  // (camada em jogo − vendido) ÷ períodos restantes; comissão = vendido × % da maior camada batida
  // (ou não atingimento). O anel compara a venda de HOJE contra a meta de hoje como ela estava no
  // começo do dia (sem a venda de hoje), senão a meta encolheria enquanto o anel enche.
  const todayEntryAmount = Number((entries.find((en) => en.entry_date === today) || {}).daily_amount || 0);
  const soldBeforeToday = soldSoFar - todayEntryAmount;
  // 2026-12-26: se o colaborador escolheu outra camada no TierPicker, o "falta hoje" acompanha a escolha.
  const targetAtDayStart = tierPick.picked && tierPick.tier ? Number(tierPick.tier.total) : currentGoalTarget(goals.map(({ allocation }) => allocation.amount), soldBeforeToday);
  const dayGoalAtStart = remaining > 0 ? Math.max(0, targetAtDayStart - soldBeforeToday) / remaining : 0;
  const showDayRing = isCurrentMonth && activePacing === "dia" && goals.length > 0 && dayGoalAtStart > 0;
  const dayRingPct = showDayRing ? Math.min(1, todayEntryAmount / dayGoalAtStart) : 0;

  const previewActive = isCurrentMonth && goals.length > 0 && entryValue !== "" && entryValue != null && !Number.isNaN(Number(entryValue));
  const existingForEntryDate = Number((entries.find((en) => en.entry_date === entryDate) || {}).daily_amount || 0);
  const previewSold = soldSoFar - existingForEntryDate + Number(entryValue || 0); // upsert: substitui o valor do dia
  let previewTier = null;
  goals.forEach((g) => {
    if (previewSold >= Number(g.allocation.amount || 0)) previewTier = g;
  });
  const previewPct = previewTier
    ? Number(previewTier.goal.commission_pct_colaborador) || 0
    : Number(commissionSettings.non_achievement_colaborador_pct) || 0;
  const previewCommission = previewSold * (previewPct / 100);
  const previewNext = goals.find(({ allocation }) => previewSold < Number(allocation.amount));
  const previewNewTier = !!previewTier && previewTier !== achievedTier && previewSold > soldSoFar;
  const yesterdayStr = (() => { const d = new Date(today + "T12:00:00"); d.setDate(d.getDate() - 1); const y = d.toISOString().slice(0, 10); return y.slice(0, 7) === today.slice(0, 7) ? y : null; })();
  // mesmo bloco de prévia no card "Lançar valor vendido" e na folha de baixo
  const previewBox = previewActive ? (
    <div className="mt-4 rounded-2xl border border-line bg-paper/60 p-4 flex flex-col gap-1.5 animate-fadeUp">
                  <div className="flex justify-between gap-3 text-xs">
                    <span className="text-muted font-semibold">Vendido no mês com esse lançamento</span>
                    <b className="text-navy whitespace-nowrap">{formatBRL(previewSold)}</b>
                  </div>
                  <p className="text-sm font-bold text-navy">
                    {previewNewTier
                      ? `Com esse valor você bate a ${previewTier.goal.name}!`
                      : previewNext
                        ? `Depois disso faltam ${formatBRL(Number(previewNext.allocation.amount) - previewSold)} pra ${previewNext.goal.name}`
                        : "Você segue acima de todas as camadas"}
                  </p>
                  <p className="text-xs text-muted">
                    Comissão até agora passa a <b className="text-goldtext">{formatBRL(previewCommission)}</b> ({previewPct}% · {previewTier ? previewTier.goal.name : "não atingimento"})
                  </p>
                </div>
  ) : null;
  const prizesSoFar = prizes.reduce((s, p) => s + Number(p.amount || 0), 0);

  const myRankIndex = storeRanking.findIndex((r) => r.id === profile.id);
  const myRank = myRankIndex >= 0 ? myRankIndex + 1 : null;

  const historyAsc = [...entries].sort((a, b) => (a.entry_date < b.entry_date ? -1 : 1));
  let running = 0;
  const historyWithRunning = historyAsc.map((en) => {
    running += Number(en.daily_amount || 0);
    return { ...en, running };
  });
  historyWithRunning.reverse();

  // Modal de "bateu a meta": dispara um pop-up por nível de meta batido (Meta, Super Meta,
  // Hiper Meta…), na ordem em que existem, cada um uma única vez por colaborador/mês/nível
  // (marcado em goal_celebration_seen, no banco — pra não repetir em NENHUM aparelho, não só o
  // que já viu antes). Só roda pra quem está de fato logado como o colaborador (não quando o
  // gerente está "vendo como") e só pro mês corrente — bater uma meta de um mês fechado não deve
  // gerar pop-up.
  useEffect(() => {
    if (viewedByManager) return;
    if (!isCurrentMonth) return;
    if (!goals.length) return;
    let active = true;
    (async () => {
      const achieved = goals.filter(({ allocation }) => soldSoFar >= Number(allocation.amount || 0)).map(({ goal }) => goal);
      if (!achieved.length) return;
      const newly = await filterNewlyAchievedGoals({ profileId: profile.id, month, kind: "individual", achievedGoals: achieved });
      if (active && newly.length) setGoalCelebrations((q) => [...q, ...newly]);
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goals, soldSoFar, month, isCurrentMonth, viewedByManager]);

  // Modal de "a loja bateu a meta" — mesmo padrão acima, só que pela camada GERAL da loja
  // (storeSoldLoja vs storeGoalsList), não a alocação individual. Todo colaborador da loja vê
  // (pedido do Felipe: não só o gerente); flag em goal_celebration_seen é por profile_id, então
  // não colide entre pessoas diferentes vendo a mesma meta batida.
  // 2026-09-30: só depois que o mês fecha, 1x por colaborador/mês/nível, fetch próprio (ver
  // closedMonthStoreGoalCelebrations). Vendido = mesma soma do ranking da loja (get_store_sales_ranking).
  useEffect(() => {
    if (viewedByManager) return;
    let active = true;
    (async () => {
      const newly = await closedMonthStoreGoalCelebrations({
        profileId: profile.id,
        loadGoals: async (m) => {
          const { data } = await supabase.from("sales_goals").select("id, name, store_total, non_monetary_prize").eq("loja_id", profile.loja_id).eq("month", m).order("store_total", { ascending: true });
          return data || [];
        },
        loadSold: async (m) => {
          const { data } = await supabase.rpc("get_store_sales_ranking", { p_month: m, p_loja: profile.loja_id });
          return (data || []).reduce((s, r) => s + Number(r.sold || 0), 0);
        },
      });
      if (active && newly.length) setStoreGoalCelebrations((q) => [...q, ...newly]);
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id, viewedByManager]);

  // Módulo "Online" — totais e camada em jogo, mesma lógica currentGoalTarget usada no resto do
  // app (camadas não somam, vale a próxima ainda não batida), só que aqui o alvo é o MESMO pra
  // qualquer colaborador da loja (não uma alocação individual dentro de uma meta de loja).
  const onlineSoldSoFar = onlineSales.reduce((s, o) => s + Number(o.amount || 0), 0);
  const onlineTargetInPlay = currentGoalTarget(onlineGoals.map((g) => g.target_amount), onlineSoldSoFar);
  const onlineTierInPlay = onlineGoals.find((g) => Number(g.target_amount) === onlineTargetInPlay) || null;
  let onlineAchievedTier = null;
  onlineGoals.forEach((g) => { if (onlineSoldSoFar >= Number(g.target_amount || 0)) onlineAchievedTier = g; });
  const onlinePrizeGuaranteed = onlineAchievedTier ? Number(onlineAchievedTier.prize_amount) : 0;
  const onlinePrizeInPlay = onlineTierInPlay ? Number(onlineTierInPlay.prize_amount) : 0;
  const onlineRestante = Math.max(0, onlineTargetInPlay - onlineSoldSoFar);
  const onlineProgressPct = onlineTargetInPlay > 0 ? Math.min(100, (onlineSoldSoFar / onlineTargetInPlay) * 100) : 0;

  // Mesmo padrão do modal de "bateu a meta" acima, espelhado pro módulo Online — fila própria,
  // kind própria em goal_celebration_seen (não reaproveita a mesma linha, são conquistas diferentes).
  useEffect(() => {
    if (viewedByManager) return;
    if (!isCurrentMonth) return;
    if (!onlineGoals.length) return;
    let active = true;
    (async () => {
      const achieved = onlineGoals.filter((g) => onlineSoldSoFar >= Number(g.target_amount || 0));
      if (!achieved.length) return;
      const newly = await filterNewlyAchievedGoals({ profileId: profile.id, month, kind: "online", achievedGoals: achieved });
      if (active && newly.length) setOnlineCelebrations((q) => [...q, ...newly]);
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlineGoals, onlineSoldSoFar, month, isCurrentMonth, viewedByManager]);

  async function submitOnlineSale(e) {
    e.preventDefault();
    if (!oClientName || oAmount === "" || Number(oAmount) <= 0 || !oNf || !oDate) return;
    setOSaving(true);
    setOMsg("");
    const { data: { session } } = await supabase.auth.getSession();
    const { error } = await supabase.from("online_sales").insert({
      employee_id: profile.id,
      loja_id: profile.loja_id,
      empresa_id: profile.empresa_id,
      sale_date: oDate,
      client_name: oClientName,
      client_code: oClientCode || null,
      amount: Number(oAmount),
      nf: oNf,
      created_by: session.user.id,
    });
    setOSaving(false);
    if (error) {
      setOMsg("Não foi possível registrar a venda — tenta de novo.");
      return;
    }
    setOClientName("");
    setOClientCode("");
    setOAmount("");
    setONf("");
    setODate(todayStr());
    setOnlineFormOpen(false);
    await loadOnline(profile.id, profile.loja_id, month);
  }

  function openOnlineEdit(sale) {
    setOEditModal(sale);
    setOeClientName(sale.client_name);
    setOeClientCode(sale.client_code || "");
    setOeAmount(String(sale.amount));
    setOeNf(sale.nf);
    setOeDate(sale.sale_date);
  }

  async function saveOnlineEdit() {
    if (!oEditModal) return;
    setOeSaving(true);
    await supabase
      .from("online_sales")
      .update({ client_name: oeClientName, client_code: oeClientCode || null, amount: Number(oeAmount), nf: oeNf, sale_date: oeDate })
      .eq("id", oEditModal.id);
    setOeSaving(false);
    setOEditModal(null);
    notifySaved();
    await loadOnline(profile.id, profile.loja_id, month);
  }

  async function deleteOnlineSale(id) {
    await supabase.from("online_sales").delete().eq("id", id);
    await loadOnline(profile.id, profile.loja_id, month);
  }

  // Cada contato lançado conta pra bater a meta do dia (o próprio banco marca a tarefa como
  // concluída via trigger quando a contagem bate contacts_target — ver check_online_activation_completion).
  // Código de cliente duplicado no mesmo dia/loja é bloqueado no banco (constraint unique), não só
  // na tela — o erro 23505 é tratado abaixo com uma mensagem específica.
  async function submitActivation(e) {
    e.preventDefault();
    if (!actName.trim() || !actPhone.trim() || !actCode.trim()) return;
    setActSaving(true);
    setActMsg("");
    const { data: { session } } = await supabase.auth.getSession();
    const { error } = await supabase.from("online_activations").insert({
      employee_id: profile.id,
      loja_id: profile.loja_id,
      empresa_id: profile.empresa_id,
      contact_date: todayStr(),
      client_name: actName.trim(),
      client_phone: actPhone,
      client_code: actCode.trim(),
      created_by: session.user.id,
    });
    setActSaving(false);
    if (error) {
      setActMsg(
        error.code === "23505"
          ? "Esse código de cliente já foi lançado hoje nesta loja."
          : "Não foi possível registrar o contato — tenta de novo."
      );
      return;
    }
    setActName("");
    setActPhone("");
    setActCode("");
    setActFormOpen(false);
    notifySaved();
    await loadActivation(profile.id, profile.loja_id);
  }

  // Editar/excluir só valem pra contatos de hoje (mesma regra do checklist de tarefas: dia
  // fechado não mexe mais) — os botões só aparecem quando actDashDate === hoje.
  function openActEdit(c) {
    setActEditModal(c);
    setAeName(c.client_name);
    setAePhone(c.client_phone);
    setAeCode(c.client_code);
    setAeMsg("");
  }

  async function saveActEdit() {
    if (!actEditModal) return;
    if (!aeName.trim() || !aePhone.trim() || !aeCode.trim()) return;
    setAeSaving(true);
    setAeMsg("");
    const { error } = await supabase
      .from("online_activations")
      .update({ client_name: aeName.trim(), client_phone: aePhone, client_code: aeCode.trim() })
      .eq("id", actEditModal.id);
    setAeSaving(false);
    if (error) {
      setAeMsg(error.code === "23505" ? "Esse código de cliente já foi lançado hoje nesta loja." : "Não foi possível salvar — tenta de novo.");
      return;
    }
    setActEditModal(null);
    notifySaved();
    await loadActivation(profile.id, profile.loja_id);
  }

  async function deleteActContact(id) {
    // A exclusão dispara o trigger sync_online_activation_completion no banco, que recalcula a
    // contagem do dia e desmarca a tarefa se ela cair abaixo da meta — não precisa de lógica extra
    // aqui além de recarregar o estado local.
    await supabase.from("online_activations").delete().eq("id", id);
    await loadActivation(profile.id, profile.loja_id);
  }

  // Navegação livre por setinhas (mesmo componente DateNav do checklist de Tarefas) em vez de só
  // Hoje/Ontem — carrega sob demanda quando o dia navegado não é hoje (hoje já vem de todayContacts,
  // carregado em loadActivation, sem precisar de round-trip extra).
  useEffect(() => {
    if (actDashDate === todayStr()) return;
    let active = true;
    (async () => {
      const { data } = await supabase
        .from("online_activations")
        .select("*")
        .eq("employee_id", profile.id)
        .eq("contact_date", actDashDate)
        .order("created_at", { ascending: false });
      if (active) setOtherDayContacts(data || []);
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actDashDate, profile.id]);

  const actDashContacts = actDashDate === todayStr() ? todayContacts : otherDayContacts;
  const actTodayCount = todayContacts.length;
  const actTarget = Number(actTask?.contacts_target || 0);
  const actDone = actTarget > 0 && actTodayCount >= actTarget;

  // Modal de "bateu a meta de contatos hoje" — mesmo padrão das outras comemorações (flag no
  // localStorage pra não repetir), mas por DIA em vez de por mês, já que essa meta reseta todo dia.
  // Só pro colaborador de verdade (nunca quando o gerente está "vendo como").
  // Se a contagem cair abaixo da meta (colaborador excluiu um contato, por exemplo — a tarefa
  // volta a ficar pendente), a flag é limpa: assim, ao bater a meta de novo, o parabéns dispara
  // outra vez, espelhando a tarefa que voltou a ficar pendente e foi concluída de novo.
  useEffect(() => {
    if (viewedByManager || actTarget <= 0 || typeof window === "undefined") return;
    const flagKey = `zmeta_ativacaogoalhit_${profile.id}_${todayStr()}`;
    if (actTodayCount < actTarget) {
      window.localStorage.removeItem(flagKey);
      return;
    }
    if (!window.localStorage.getItem(flagKey)) {
      window.localStorage.setItem(flagKey, "1");
      setAtivacaoCelebration(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actTodayCount, actTarget, viewedByManager]);

  return (
    <div className="space-y-6">
      {/* 2026-12: faixa única de "ver como", na paleta (antes verde-água/dourada). Some quando o
          Master já mostra a faixa dele por cima (hideViewBanner) — não empilha duas faixas. */}
      {viewedByManager && !hideViewBanner && (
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

      {prizeCelebrations.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <Confetti />
          <div className="card max-w-sm w-full text-center animate-bounce-in border-purple/30">
            <div className="flex justify-center mb-3 animate-wiggle">
              <Gift size={56} className="text-pink" />
            </div>
            <h2 className="text-xl font-extrabold gradient-text">Parabéns, {profile.full_name.split(" ")[0]}!</h2>
            <p className="text-sm text-muted mt-2 flex items-center justify-center gap-1.5 flex-wrap">
              Você ganhou uma premiação de <span className="font-bold text-navy">{formatBRL(Number(prizeCelebrations[0].amount))}</span>!
              {prizeCelebrations[0].description && <> {prizeCelebrations[0].description}</>}
              <PartyPopper size={15} className="text-orange" />
            </p>
            <button className="btn-hype mt-5 w-full" onClick={() => dismissPrizeCelebration(prizeCelebrations[0].id)}>
              {prizeCelebrations.length > 1 ? "Bora pra próxima!" : "Show de bola!"}
            </button>
          </div>
        </div>
      )}

      {prizeCelebrations.length === 0 && showCongrats && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <Confetti />
          <div className="card max-w-sm w-full text-center animate-bounce-in border-purple/30">
            <div className="flex justify-center mb-3 animate-wiggle">
              <PartyPopper size={56} className="text-pink" />
            </div>
            <h2 className="text-xl font-extrabold gradient-text">Parabéns, {profile.full_name.split(" ")[0]}!</h2>
            <p className="text-sm text-muted mt-2 flex items-center justify-center gap-1.5 flex-wrap">
              Você concluiu <span className="font-bold text-navy">100%</span> das suas tarefas de hoje. Continue assim pra manter a barra da equipe lá em cima! <Flame size={15} className="text-orange" />
            </p>
            <button className="btn-hype mt-5 w-full" onClick={() => setShowCongrats(false)}>Show de bola!</button>
          </div>
        </div>
      )}

      {prizeCelebrations.length === 0 && !showCongrats && goalCelebrations.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <Confetti />
          <div className="card max-w-sm w-full text-center animate-bounce-in border-purple/30">
            <div className="flex justify-center mb-3 animate-wiggle">
              <Trophy size={56} className="text-pink" />
            </div>
            <h2 className="text-xl font-extrabold gradient-text">Parabéns, {profile.full_name.split(" ")[0]}!</h2>
            <p className="text-sm text-muted mt-2 flex items-center justify-center gap-1.5 flex-wrap">
              Você bateu a <span className="font-bold text-navy">{goalCelebrations[0].name}</span> de {monthLabel(month)}! Continue faturando! <PartyPopper size={15} className="text-orange" />
            </p>
            <button className="btn-hype mt-5 w-full" onClick={() => setGoalCelebrations((q) => q.slice(1))}>
              {goalCelebrations.length > 1 ? "Bora pra próxima!" : "Show de bola!"}
            </button>
          </div>
        </div>
      )}

      {prizeCelebrations.length === 0 && !showCongrats && goalCelebrations.length === 0 && onlineCelebrations.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <Confetti />
          <div className="card max-w-sm w-full text-center animate-bounce-in border-purple/30">
            <div className="flex justify-center mb-3 animate-wiggle">
              <Trophy size={56} className="text-pink" />
            </div>
            <h2 className="text-xl font-extrabold gradient-text">Parabéns, {profile.full_name.split(" ")[0]}!</h2>
            <p className="text-sm text-muted mt-2 flex items-center justify-center gap-1.5 flex-wrap">
              Você bateu a <span className="font-bold text-navy">{onlineCelebrations[0].name}</span> Online de {monthLabel(month)} — prêmio de{" "}
              <span className="font-bold text-navy">{formatBRL(Number(onlineCelebrations[0].prize_amount))}</span>! <PartyPopper size={15} className="text-orange" />
            </p>
            <button className="btn-hype mt-5 w-full" onClick={() => setOnlineCelebrations((q) => q.slice(1))}>
              {onlineCelebrations.length > 1 ? "Bora pra próxima!" : "Show de bola!"}
            </button>
          </div>
        </div>
      )}

      {prizeCelebrations.length === 0 && !showCongrats && goalCelebrations.length === 0 && onlineCelebrations.length === 0 && ativacaoCelebration && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <Confetti />
          <div className="card max-w-sm w-full text-center animate-bounce-in border-purple/30">
            <div className="flex justify-center mb-3 animate-wiggle">
              <PhoneCall size={56} className="text-pink" />
            </div>
            <h2 className="text-xl font-extrabold gradient-text">Parabéns, {profile.full_name.split(" ")[0]}!</h2>
            <p className="text-sm text-muted mt-2 flex items-center justify-center gap-1.5 flex-wrap">
              Você bateu a meta de hoje: <span className="font-bold text-navy">{actTodayCount} de {actTarget} contatos</span> realizados na Ativação Online! <PartyPopper size={15} className="text-orange" />
            </p>
            <button className="btn-hype mt-5 w-full" onClick={() => setAtivacaoCelebration(false)}>Show de bola!</button>
          </div>
        </div>
      )}

      {prizeCelebrations.length === 0 && !showCongrats && goalCelebrations.length === 0 && onlineCelebrations.length === 0 && !ativacaoCelebration && storeGoalCelebrations.length > 0 && (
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

      {prizeCelebrations.length === 0 && !showCongrats && goalCelebrations.length === 0 && onlineCelebrations.length === 0 && !ativacaoCelebration && storeGoalCelebrations.length === 0 && closingWinners.length > 0 && (
        <MonthClosingCongratsModal
          winner={closingWinners[0]}
          role="colaborador"
          firstName={profile.full_name.split(" ")[0]}
          monthLabelText={closingTargetMonthLabel()}
          onClose={async () => {
            await markClosingWinnerSeen(closingWinners[0].id);
            setClosingWinners((q) => q.slice(1));
          }}
        />
      )}

      {saleSheetOpen && isCurrentMonth && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-40 flex items-end md:items-center justify-center md:p-6">
          <button type="button" aria-label="Fechar" className="absolute inset-0 bg-navyfixed/50 backdrop-blur-sm animate-fade cursor-default" onClick={() => !savingEntry && setSaleSheetOpen(false)} />
          <form
            onSubmit={saveEntry}
            role="dialog"
            aria-modal="true"
            aria-label="Lançar venda"
            className="sheet-panel relative w-full md:max-w-md max-h-[92vh] overflow-y-auto bg-surface text-navy rounded-t-[28px] md:rounded-3xl px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] md:p-6 shadow-navycard"
          >
            <div className="md:hidden flex justify-center mb-3"><span className="w-10 h-1.5 rounded-full bg-line" /></div>
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-lg font-extrabold">Lançar venda</h2>
              <button type="button" aria-label="Fechar" className="w-9 h-9 rounded-xl border border-line flex items-center justify-center text-muted hover:text-navy" onClick={() => setSaleSheetOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <label className="label">Dia da venda</label>
            <div className="flex gap-2 flex-wrap mb-2">
              {[{ d: today, l: "Hoje" }, ...(yesterdayStr ? [{ d: yesterdayStr, l: "Ontem" }] : [])].map(({ d, l }) => (
                <button key={d} type="button" onClick={() => setEntryDate(d)} className={`rounded-full px-4 py-2 text-xs font-bold border transition-colors ${entryDate === d ? "bg-navyfixed text-white border-navyfixed" : "border-line text-navy hover:border-gold"}`}>
                  {l} · {d.slice(8, 10)}/{d.slice(5, 7)}
                </button>
              ))}
            </div>
            <input type="date" className="input date-input mb-4" value={entryDate} max={today} min={firstDayOfMonth(today)} onChange={(e) => setEntryDate(e.target.value)} required aria-label="Outro dia" />
            <label className="label">Valor vendido nesse dia</label>
            <CurrencyInput value={entryValue} onChange={setEntryValue} required autoFocus className="input !text-2xl !font-extrabold !py-4" />
            <p className="text-xs text-muted mt-1.5">É o total do dia. Já lançado nessa data: <b className="text-navy">{formatBRL(existingForEntryDate)}</b></p>
            <div className="flex gap-2 flex-wrap mt-3">
              {[100, 250, 500, 1000].map((c) => (
                <button key={c} type="button" className="rounded-full px-3.5 py-2 text-xs font-bold border border-line hover:border-gold transition-colors" onClick={() => setEntryValue(Math.round((Number(entryValue || 0) + c) * 100) / 100)}>
                  + {formatBRL(c).replace(",00", "")}
                </button>
              ))}
            </div>
            {previewBox}
            <button type="submit" className="btn w-full !py-3.5 mt-5" disabled={savingEntry}>
              {savingEntry ? "Salvando…" : "Salvar"}
            </button>
            {entryMsg && entryMsg.startsWith("Erro") && <p className="text-xs text-danger mt-2">{entryMsg}</p>}
          </form>
        </div>,
        document.body
      )}

      {showFolgaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <div className="card max-w-sm w-full text-center animate-bounce-in border-gold/30">
            <h2 className="text-lg font-extrabold text-navy">Foi um dia de folga?</h2>
            <p className="text-sm text-muted mt-2">
              Você lançou <span className="font-bold text-navy">R$ 0,00</span> em {entryDate.split("-").reverse().join("/")}. Se foi folga, podemos marcar automaticamente todas as tarefas desse dia como concluídas.
            </p>
            <div className="flex flex-col sm:flex-row gap-2 mt-5">
              <button className="btn-outline flex-1" disabled={savingEntry} onClick={() => doSaveEntry(false)}>
                Não foi folga
              </button>
              <button className="btn flex-1" disabled={savingEntry} onClick={() => doSaveEntry(true)}>
                {savingEntry ? "Salvando…" : "Sim, foi folga"}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!confirmDeleteEntry}
        title="Excluir esse lançamento?"
        message={confirmDeleteEntry ? `${confirmDeleteEntry.entry_date} · ${formatBRL(confirmDeleteEntry.daily_amount)} — essa ação não pode ser desfeita.` : ""}
        confirmLabel="Excluir"
        danger
        onConfirm={async () => { await deleteEntry(confirmDeleteEntry.id); setConfirmDeleteEntry(null); }}
        onCancel={() => setConfirmDeleteEntry(null)}
      />

      {tab === "atividades" && (
        <div className="space-y-6">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-navy flex items-center gap-2">
                <greet.Icon size={22} className="text-orange" /> {greet.word}, {profile.full_name.split(" ")[0]}!
              </h1>
            </div>
            <MonthNav month={month} onChange={setSelectedMonth} maxMonth={firstDayOfMonth(today)} />
          </div>

          <div className="hero-card reveal-up">
            {goals.length === 0 && isCurrentMonth ? (
              <HeroNoGoals monthName={monthLabel(month).split(" de ")[0]} sold={soldSoFar} colaborador />
            ) : (<>
            <div className="flex items-center gap-5">
            <div className="min-w-0 flex-1">
            <div className="relative flex items-center gap-2 mb-3">
              <Target size={16} className="text-goldlight" />
              <span className="text-xs font-semibold text-white/70">{!isCurrentMonth ? `Vendido em ${monthLabel(month)}` : allTiersHit ? "Todas as metas do mês batidas" : PACING_HERO_LABEL[activePacing]}</span>
            </div>
            <AutoFitText className="relative text-4xl sm:text-5xl font-extrabold text-white leading-tight">{formatBRL(isCurrentMonth && !allTiersHit ? dailyGoal : soldSoFar)}</AutoFitText>
            <p className="relative text-xs font-semibold text-white/60 mt-1">
              {isCurrentMonth && allTiersHit ? "vendido no mês — continue vendendo, tudo conta pro ranking!" : isCurrentMonth ? `pra bater a ${tierPick.tier ? tierPick.tier.name : "meta do mês"} em ${remaining} ${PACING_UNIT[activePacing]}${remaining !== 1 ? "s" : ""} restante${remaining !== 1 ? "s" : ""}` : "mês fechado"}
            </p>
            {goals.length === 0 && isCurrentMonth && (
              <p className="relative text-xs font-semibold text-white/60 mt-1">Vendido até hoje: {formatBRL(soldSoFar)}</p>
            )}
            {showDayRing && (
              <p className="relative text-xs font-semibold text-white/60 mt-2">
                Vendido hoje <b className="text-goldlight">{formatBRL(todayEntryAmount)}</b>
                {dayRingPct >= 1 ? " · meta de hoje batida" : ` · falta ${formatBRL(Math.max(0, dayGoalAtStart - todayEntryAmount))} hoje`}
              </p>
            )}
            </div>
            <GoalRing sold={soldSoFar} tiers={goals.map(({ allocation }) => allocation.amount)} />
            </div>
            {/* seletor de camada em linha cheia (embaixo do anel) — no celular a coluna da esquerda é estreita e quebrava os 3 botões em 2 linhas */}
            {isCurrentMonth && <TierPicker tp={tierPick} sold={soldSoFar} className="mt-4" />}
            <TierBar sold={soldSoFar} tiers={goals.map(({ goal, allocation }) => ({ name: goal.name, total: Number(allocation.amount) }))} />
            </>)}
          </div>

          <div className="kpi-row reveal-up">
              <div className="kpi-tile">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-navy">{formatBRL(restoDaMeta)}</AutoFitText>
                <p className="text-[11px] font-semibold text-muted mt-0.5 flex items-center gap-1"><Rocket size={11} className="shrink-0" /> {nextTierName ? `Falta pra ${nextTierName}` : goals.length ? "Todas as metas batidas" : "Falta pra meta do mês"}</p>
              </div>
              <div className="kpi-tile">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-navy">{remaining}</AutoFitText>
                <p className="text-[11px] font-semibold text-muted mt-0.5 flex items-center gap-1"><CalendarClock size={11} className="shrink-0" /> Dias restantes no mês</p>
              </div>
              <div className="kpi-tile">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-navy">{pendingCount}</AutoFitText>
                <p className="text-[11px] font-semibold text-muted mt-0.5 flex items-center gap-1"><ListTodo size={11} className="shrink-0" /> Atividades pendentes</p>
              </div>
              <div className="kpi-tile">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-navy">{formatBRL(commissionSoFar)}</AutoFitText>
                <p className="text-[11px] font-semibold text-muted mt-0.5 flex items-center gap-1"><Coins size={11} className="shrink-0" /> Comissão até agora</p>
                {goals.length > 0 && (
                  <p className="text-[10px] text-muted mt-0.5">{activeCommissionPct}% · {activeTierLabel}</p>
                )}
              </div>
              <div className="kpi-tile">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-navy">{formatBRL(prizesSoFar)}</AutoFitText>
                <p className="text-[11px] font-semibold text-muted mt-0.5 flex items-center gap-1"><Gift size={11} className="shrink-0" /> Premiações</p>
              </div>
              <div className="kpi-tile">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-navy">
                  {myRank ? `${myRank}º` : "—"}
                  {storeRanking.length > 0 ? ` /${storeRanking.length}` : ""}
                </AutoFitText>
                <p className="text-[11px] font-semibold text-muted mt-0.5 flex items-center gap-1"><Medal size={11} className="shrink-0" /> Posição no ranking</p>
              </div>
          </div>

          {/* 2026-10-12 redesign: lançar a venda do dia vira a ação principal do Início — leva até o
              formulário (que continua mais abaixo) e já foca o campo de valor. */}
          {isCurrentMonth && (
            <button
              type="button"
              className="btn w-full !py-3.5 reveal-up"
              onClick={() => {
                // 2026-11-28: abre a folha de baixo (mesmo formulário/estado do card "Lançar valor
                // vendido" — entryDate/entryValue/saveEntry), em vez de rolar a página até ele.
                setEntryDate(today);
                setEntryValue("");
                setEntryMsg("");
                setSaleSheetOpen(true);
              }}
            >
              <Plus size={16} /> Lançar venda de hoje
            </button>
          )}

          {extraPrizeGoal && (
            <div className="rounded-xl py-2.5 px-4 bg-pink/10 flex items-center gap-2 reveal-up">
              <PartyPopper size={16} className="text-pink shrink-0" />
              <p className="text-xs font-bold text-navy">Prêmio extra ativo {prizeWindowLabel(extraPrizeGoal.prize_period_type)}: {extraPrizeGoal.non_monetary_prize} — vale se a loja bater a {extraPrizeGoal.name}</p>
            </div>
          )}

          <div className="card animate-pop border-gold/20">
            <p className="label flex items-center gap-1.5"><Target size={14} /> Barra Individual</p>
            <ProgressBar pct={individualPct} threshold={settings.team_threshold_pct} />
            <p className="text-xs text-muted mt-2 flex items-center gap-1.5">
              {(() => { const m = motivationalMessage(todayPct); return (<><m.Icon size={13} /> {m.text}</>); })()}
            </p>
            <p className={`text-[12px] mt-2 font-bold flex items-center gap-1.5 ${willRelease ? "text-teal" : "text-muted"}`}>
              {willRelease ? <PartyPopper size={14} /> : <Wallet size={14} />}
              {willRelease ? `Prêmio garantido se seguir assim!` : `Prêmio do mês liberado com ${settings.team_threshold_pct}%+ no fim do mês.`}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="card animate-pop border-teal/20">
              <p className="label flex items-center gap-1.5"><Target size={14} /> Minha meta de vendas</p>
              <p className="text-xs font-semibold text-navy mt-1">Meta: {formatBRL(metaDoMes)}</p>
              <ProgressBar pct={metaDoMes > 0 ? Math.min(100, (soldSoFar / metaDoMes) * 100) : 0} />
              <p className="text-xs text-muted mt-2">Vendido: {formatBRL(soldSoFar)}</p>
            </div>
            <div className="card animate-pop border-orange/20">
              <p className="label flex items-center gap-1.5"><Trophy size={14} /> Meta geral da loja</p>
              <p className="text-xs font-semibold text-navy mt-1">Meta: {formatBRL(metaLojaGeral)}</p>
              <ProgressBar pct={metaLojaGeral > 0 ? Math.min(100, (storeSoldLoja / metaLojaGeral) * 100) : 0} />
              <p className="text-xs text-muted mt-2">Vendido: {formatBRL(storeSoldLoja)}</p>
            </div>
          </div>

          {goals.length > 0 && (
            <div className="card animate-pop border-teal/20">
              <p className="label mb-3 flex items-center gap-1.5"><Target size={14} /> Minhas metas — {monthLabel(month)}</p>
              <p className="text-[11px] text-muted mb-2">Vale a meta real até ela ser batida, depois passa a valer a próxima, e assim sucessivamente.</p>
              <ul className="divide-y divide-line">
                {goals.map(({ goal, allocation }) => {
                  const target = Number(allocation.amount);
                  const goalPct = target > 0 ? Math.min(100, (soldSoFar / target) * 100) : 0;
                  return (
                    <li key={goal.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                        <span className="font-medium text-navy flex items-center gap-1.5 min-w-0">
                          <span className="truncate">{goal.name}</span>
                          {activeGoalItem?.goal.id === goal.id && <span className="badge bg-gold/15 text-gold shrink-0">em jogo</span>}
                        </span>
                        <span className="text-muted shrink-0 whitespace-nowrap">{formatBRL(target)}</span>
                      </div>
                      <div className="mt-1.5"><ProgressBar pct={goalPct} height="h-2" /></div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {storeRanking.length > 0 && (
            <div className="card-dark animate-pop">
              <p className="label-dark mb-3 flex items-center gap-1.5"><Trophy size={14} className="text-goldlight" /> Ranking de vendas — {monthLabel(month)}</p>
              <SalesRanking rows={storeRanking} meId={profile.id} />
            </div>
          )}

          <div className="card">
            <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
              <p className="label mb-0 flex items-center gap-1.5"><CheckSquare size={14} /> Tarefas {viewDate === today ? "de hoje" : ""}</p>
              <div className="flex items-center gap-3">
                <DateNav date={viewDate || today} onChange={setViewDate} maxDate={today} />
                {viewTasksList.length > 0 && <span className="text-xs text-muted">{viewTasksList.filter((t) => dayCompletions[t.id]?.completed).length}/{viewTasksList.length}</span>}
              </div>
            </div>
            {viewTasksList.length === 0 && <p className="text-sm text-muted">Nenhuma tarefa valendo nesse dia.</p>}
            {viewDate !== today && <p className="text-[11px] text-muted mb-2">Visualização de um dia anterior — só é possível marcar tarefas no dia de hoje.</p>}
            <ul className="divide-y divide-line">
              {viewTasksList.map((t) => {
                const done = !!dayCompletions[t.id]?.completed;
                const editable = viewDate === today;
                // Ativação Online nunca tem check manual do colaborador — só gerente ou a contagem
                // real de contatos lançados batendo a meta (mesmo padrão de ColaboradorViewConsorcio.js
                // pro task_type "contatos", que também é só-leitura aqui).
                const isAtivacaoOnline = t.task_type === "ativacao_online";
                return (
                  <li className="flex items-center gap-3 py-3" key={t.id}>
                    {isAtivacaoOnline ? (
                      <span
                        title="Marcado automaticamente pelo sistema"
                        className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 font-bold text-white ${done ? "animate-bounce-in" : "bg-orange/15 text-orange"}`}
                        style={done ? { background: "linear-gradient(135deg, #84cc16, #0d9488)" } : undefined}
                      >
                        {done ? <Check size={16} strokeWidth={3} /> : <PhoneCall size={14} />}
                      </span>
                    ) : (
                      <button
                        onClick={() => editable && toggleTask(t.id)}
                        disabled={!editable}
                        className={`w-7 h-7 rounded-xl border-2 flex items-center justify-center shrink-0 transition-all font-bold text-white ${
                          done ? "border-transparent animate-bounce-in" : "border-line bg-surface hover:border-gold"
                        } ${!editable ? "pointer-events-none opacity-80" : ""}`}
                        style={done ? { background: "linear-gradient(135deg, #84cc16, #0d9488)" } : undefined}
                      >
                        {done && <Check size={16} strokeWidth={3} />}
                      </button>
                    )}
                    <span className={`text-sm font-medium ${done ? "line-through text-muted" : "text-navy"}`}>
                      {t.title}
                      {isAtivacaoOnline && viewDate === today && (
                        <span className="text-[11px] text-muted font-normal"> · {actTodayCount}/{actTarget} contatos</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="card">
            <p className="label mb-2 flex items-center gap-1.5"><AlertTriangle size={14} /> Advertências no mês ({warnings.length})</p>
            {warnings.length === 0 ? (
              <p className="text-sm text-muted flex items-center gap-1.5"><ThumbsUp size={14} className="text-success" /> Nenhuma advertência este mês. Continue assim!</p>
            ) : (
              <ul className="space-y-2">
                {warnings.map((w) => (
                  <li key={w.id} className="text-sm flex items-start justify-between gap-2 border-b border-line pb-2">
                    <span className="flex-1 min-w-0 break-words">{w.reason}</span>
                    {/* 2026-08-29, pedido do Felipe: colaborador não vê mais o desconto em % de
                        cada advertência (só data) — o impacto real na nota/comissão continua
                        sendo calculado normalmente por trás (app_settings.warning_penalty_points),
                        só deixou de aparecer nessa lista. */}
                    <span className="text-muted text-xs shrink-0 whitespace-nowrap">{w.warning_date}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {tab === "metas" && (
        <div className="space-y-6">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-navy flex items-center gap-2"><Wallet size={20} className="text-gold" /> Metas — {monthLabel(month)}</h1>
              <p className="text-xs text-muted mt-1">
                Vendido no mês até {latestEntry ? latestEntry.entry_date : "—"}: {formatBRL(soldSoFar)}
                {!isCurrentMonth ? " · mês fechado" : ""}
              </p>
            </div>
            <MonthNav month={month} onChange={setSelectedMonth} maxMonth={firstDayOfMonth(today)} />
          </div>

          {goals.length === 0 ? (
            <div className="card"><p className="text-sm text-muted">Nenhuma meta cadastrada para este mês ainda.</p></div>
          ) : (
            <div className={`grid gap-4 ${goals.length > 1 ? "sm:grid-cols-2" : ""}`}>
              {goals.map(({ goal, allocation }, i) => {
                const target = Number(allocation.amount);
                const rest = Math.max(0, target - soldSoFar);
                const goalPacing = goal.pacing || "dia";
                const goalRemaining = isCurrentMonth ? remainingPeriodsInMonth(month, today, goalPacing) : 0;
                const goalDailyGoal = goalRemaining > 0 ? rest / goalRemaining : 0;
                const progressPct = target > 0 ? Math.min(100, (soldSoFar / target) * 100) : 0;
                const icons = [Target, Rocket, Trophy];
                const IconCmp = icons[i % icons.length];
                const borders = ["border-purple/25", "border-orange/25", "border-teal/25"];
                return (
                  <div key={goal.id} className={`card animate-pop ${borders[i % borders.length]}`}>
                    <p className="font-bold text-xs sm:text-sm text-navy flex items-center gap-1.5"><IconCmp size={15} /> {goal.name}</p>
                    <p className="text-xs text-muted mt-0.5">
                      meta individual: {formatBRL(target)}
                      {Number(goal.commission_pct_colaborador) > 0 && ` · ${Number(goal.commission_pct_colaborador)}% de comissão ao bater essa meta`}
                    </p>
                    <div className="mt-3"><ProgressBar pct={progressPct} showLabel={false} /></div>
                    <p className="text-xs text-muted mt-1">{formatPct(progressPct)} da meta</p>
                    <div className="mt-3 pt-3 border-t border-line grid grid-cols-2 gap-2 sm:gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] text-muted uppercase tracking-wider font-bold">{PACING_HERO_LABEL[goalPacing]}</p>
                        <AutoFitText className="text-lg sm:text-xl font-extrabold text-goldtext mt-0.5">{formatBRL(goalDailyGoal)}</AutoFitText>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] text-muted uppercase tracking-wider font-bold">Falta pra bater</p>
                        <AutoFitText className="text-lg sm:text-xl font-extrabold text-navy mt-0.5">{formatBRL(rest)}</AutoFitText>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {isCurrentMonth ? (
            <div className="card scroll-mt-24" id="lancar-venda">
              <p className="label mb-3 flex items-center gap-1.5"><FileText size={14} /> Lançar valor vendido</p>
              <form onSubmit={saveEntry} className="flex flex-col sm:flex-row gap-3 items-end">
                <div className="flex-1 w-full">
                  <label className="label">Dia da venda</label>
                  <input
                    type="date"
                    className="input date-input"
                    value={entryDate}
                    max={today}
                    onChange={(e) => setEntryDate(e.target.value)}
                    required
                  />
                </div>
                <div className="flex-1 w-full">
                  <label className="label">Valor vendido nesse dia</label>
                  <CurrencyInput id="lancar-venda-valor" value={entryValue} onChange={setEntryValue} required />
                </div>
                <button type="submit" className="btn whitespace-nowrap w-full sm:w-auto" disabled={savingEntry}>
                  {savingEntry ? "Salvando…" : "Salvar"}
                </button>
              </form>
              {previewBox}
              {entryMsg && <p className="text-xs text-muted mt-2">{entryMsg}</p>}
            </div>
          ) : (
            <div className="card">
              <p className="text-sm text-muted">Visualização de um mês anterior — lançamentos só podem ser feitos no mês atual.</p>
            </div>
          )}

          <div className="card-dark overflow-x-auto">
            <p className="label-dark mb-3">Registros do mês</p>
            {historyWithRunning.length === 0 ? (
              <p className="text-sm text-white/50">Nenhum lançamento este mês ainda.</p>
            ) : (
              <table className="w-full text-xs sm:text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-white/50 border-b border-white/10">
                    <th className="pb-2">Data</th>
                    <th className="pb-2">Vendido no dia</th>
                    <th className="pb-2">Acumulado no mês</th>
                    {isCurrentMonth && <th className="pb-2"></th>}
                  </tr>
                </thead>
                <tbody>
                  {historyWithRunning.map((en) => (
                    <tr key={en.id} className="border-b border-white/10 last:border-0">
                      <td className="py-2 text-white/70">{en.entry_date}{en.edited_by_manager ? " (corrigido pelo gerente)" : ""}</td>
                      <td className="py-2 text-goldlight font-medium">{formatBRL(en.daily_amount)}</td>
                      <td className="py-2 text-white/50">{formatBRL(en.running)}</td>
                      {isCurrentMonth && (
                        <td className="py-2 text-right">
                          <button type="button" title="Excluir" aria-label="Excluir" className="p-1.5 rounded-lg text-white/50 hover:text-danger hover:bg-surface/10 transition-colors" onClick={() => setConfirmDeleteEntry(en)}>
                            <Trash2 size={13} />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {tab === "online" && (
        <div className="space-y-6">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-navy flex items-center gap-2"><Globe size={20} className="text-orange" /> Online — {monthLabel(month)}</h1>
              <p className="text-xs text-muted mt-1">Vendido no mês: {formatBRL(onlineSoldSoFar)}</p>
            </div>
            <MonthNav month={month} onChange={setSelectedMonth} maxMonth={firstDayOfMonth(today)} />
          </div>

          <div
            className="hero-card reveal-up"
          >
            <div className="relative flex items-center gap-2 mb-3">
              <Globe size={16} className="text-goldlight" />
              <span className="text-xs font-semibold text-white/70">Online · {monthLabel(month)}</span>
            </div>
            <AutoFitText className="relative text-4xl sm:text-5xl font-extrabold text-white leading-tight">{formatBRL(onlineSoldSoFar)}</AutoFitText>
            <p className="relative text-xs font-semibold text-white/60 mt-1">
              {onlineTierInPlay
                ? `faltam ${formatBRL(onlineRestante)} pra ${onlineTierInPlay.name}`
                : onlineGoals.length
                  ? "todas as metas Online batidas"
                  : "nenhuma meta Online cadastrada ainda"}
            </p>

            <div className="relative grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-5 sm:gap-4 mt-6 pt-5 border-t border-white/10">
              <div className="min-w-0">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-white">{onlineSales.length}</AutoFitText>
                <p className="text-[11px] font-semibold text-white/60 mt-0.5 flex items-center gap-1"><Receipt size={11} className="shrink-0" /> Vendas lançadas</p>
              </div>
              <div className="min-w-0">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-white">{formatBRL(onlinePrizeInPlay)}</AutoFitText>
                <p className="text-[11px] font-semibold text-white/60 mt-0.5 flex items-center gap-1"><Gift size={11} className="shrink-0" /> Prêmio em jogo</p>
              </div>
              <div className="min-w-0">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-white">{formatBRL(onlinePrizeGuaranteed)}</AutoFitText>
                <p className="text-[11px] font-semibold text-white/60 mt-0.5 flex items-center gap-1"><CheckCircle2 size={11} className="shrink-0" /> Prêmio garantido</p>
              </div>
              <div className="min-w-0">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-white">{formatPct(onlineProgressPct)}</AutoFitText>
                <p className="text-[11px] font-semibold text-white/60 mt-0.5 flex items-center gap-1"><Trophy size={11} className="shrink-0" /> {onlineTierInPlay ? onlineTierInPlay.name : "meta"}</p>
              </div>
            </div>
          </div>

          {actTask && (
            <div className="card">
              <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
                <p className="label mb-0 flex items-center gap-1.5"><PhoneCall size={14} /> Ativação Online</p>
                <button type="button" className="btn !py-2 !px-4 !text-xs" onClick={() => setActFormOpen((v) => !v)}>
                  <Plus size={14} /> Lançar Ativação
                </button>
              </div>
              <p className="text-xs text-muted mt-1 mb-3">
                {actDone
                  ? `Meta batida hoje — ${actTodayCount} de ${actTarget} contatos.`
                  : `${actTodayCount} de ${actTarget} contatos hoje.`}
              </p>
              {!actDone && (
                <div className="mb-1">
                  <ProgressBar pct={actTarget > 0 ? Math.min(100, (actTodayCount / actTarget) * 100) : 0} showLabel={false} height="h-2" />
                </div>
              )}

              {actFormOpen && (
                <form onSubmit={submitActivation} className="grid sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-line items-end">
                  <div>
                    <label className="label">Nome do cliente</label>
                    <input className="input" value={actName} onChange={(e) => setActName(e.target.value)} maxLength={80} required />
                  </div>
                  <div>
                    <label className="label">Telefone</label>
                    <PhoneInput value={actPhone} onChange={setActPhone} required />
                  </div>
                  <div>
                    <label className="label">Código do cliente</label>
                    <input className="input" value={actCode} onChange={(e) => setActCode(e.target.value)} maxLength={40} required />
                  </div>
                  <div className="sm:col-span-3 flex items-center gap-3">
                    <button type="submit" className="btn" disabled={actSaving}>{actSaving ? "Salvando…" : "Salvar contato"}</button>
                    {actMsg && <p className="text-xs text-danger">{actMsg}</p>}
                  </div>
                </form>
              )}

              <div className="mt-5 pt-4 border-t border-line">
                <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
                  <p className="text-xs font-bold text-navy">Meus contatos</p>
                  <DateNav date={actDashDate} onChange={setActDashDate} maxDate={today} todayDate={today} />
                </div>
                {actDashContacts.length === 0 ? (
                  <p className="text-sm text-muted">Nenhum contato lançado nesse dia.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {actDashContacts.map((c) => (
                      <li key={c.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-navy truncate">{c.client_name}</p>
                          <p className="text-[11px] text-muted truncate">{c.client_phone} · cód. {c.client_code}</p>
                        </div>
                        {actDashDate === todayStr() && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button type="button" title="Editar" aria-label="Editar" className="p-1.5 rounded-lg text-muted hover:text-navy hover:bg-line/60 transition-colors" onClick={() => openActEdit(c)}>
                              <Pencil size={13} />
                            </button>
                            <button type="button" title="Excluir" aria-label="Excluir" className="p-1.5 rounded-lg text-muted hover:text-danger hover:bg-line/60 transition-colors" onClick={() => setActConfirmDelete(c)}>
                              <Trash2 size={13} />
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {onlineGoals.length > 0 && (
            <div className="card">
              <p className="label mb-3 flex items-center gap-1.5"><Target size={14} /> Minhas metas Online — {monthLabel(month)}</p>
              <ul className="divide-y divide-line">
                {onlineGoals.map((g) => {
                  const target = Number(g.target_amount);
                  const achieved = onlineSoldSoFar >= target;
                  const isInPlay = onlineTierInPlay?.id === g.id;
                  const pct = target > 0 ? Math.min(100, (onlineSoldSoFar / target) * 100) : 0;
                  return (
                    <li key={g.id} className="py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-navy flex items-center gap-1.5 min-w-0">
                          {achieved ? (
                            <CheckCircle2 size={15} className="text-success shrink-0" />
                          ) : isInPlay ? (
                            <Target size={15} className="text-gold shrink-0" />
                          ) : (
                            <Lock size={15} className="text-muted shrink-0" />
                          )}
                          <span className="truncate">{g.name}</span>
                          {achieved && <span className="badge bg-success/15 text-success shrink-0">conquistada</span>}
                          {!achieved && isInPlay && <span className="badge bg-gold/15 text-gold shrink-0">em jogo</span>}
                        </span>
                        <span className="text-sm font-bold text-navy shrink-0 whitespace-nowrap">{formatBRL(target)}</span>
                      </div>
                      <p className="text-[11px] text-muted mt-1">prêmio {formatBRL(Number(g.prize_amount))}</p>
                      {!achieved && <div className="mt-2"><ProgressBar pct={pct} showLabel={false} height="h-2" /></div>}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="card">
            <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
              <p className="label mb-0 flex items-center gap-1.5"><Receipt size={14} /> Minhas vendas Online</p>
              <button type="button" className="btn !py-2 !px-4 !text-xs" onClick={() => setOnlineFormOpen((v) => !v)}>
                <Plus size={14} /> Lançar venda
              </button>
            </div>
            {onlineFormOpen && (
              <form onSubmit={submitOnlineSale} className="grid sm:grid-cols-2 gap-3 mt-4 pt-4 border-t border-line">
                <div>
                  <label className="label">Data da venda</label>
                  <input type="date" className="input date-input" value={oDate} max={today} onChange={(e) => setODate(e.target.value)} required />
                </div>
                <div>
                  <label className="label">Nome do cliente</label>
                  <input className="input" value={oClientName} onChange={(e) => setOClientName(e.target.value)} maxLength={80} required />
                </div>
                <div>
                  <label className="label">Código do cliente <span className="normal-case font-normal">(opcional)</span></label>
                  <input className="input" value={oClientCode} onChange={(e) => setOClientCode(e.target.value)} maxLength={40} />
                </div>
                <div>
                  <label className="label">Valor da venda</label>
                  <CurrencyInput value={oAmount} onChange={setOAmount} required />
                </div>
                <div className="sm:col-span-2">
                  <label className="label">NF</label>
                  <input className="input" value={oNf} onChange={(e) => setONf(e.target.value)} maxLength={40} required />
                </div>
                <div className="sm:col-span-2">
                  <button type="submit" className="btn w-full" disabled={oSaving}>{oSaving ? "Salvando…" : "Registrar venda"}</button>
                </div>
                {oMsg && <p className="sm:col-span-2 text-xs text-danger">{oMsg}</p>}
              </form>
            )}
          </div>

          <div className="card-dark overflow-x-auto">
            <p className="label-dark mb-3">Vendas do mês</p>
            {onlineSales.length === 0 ? (
              <p className="text-sm text-white/50">Nenhuma venda Online lançada este mês ainda.</p>
            ) : (
              <table className="w-full text-xs sm:text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-white/50 border-b border-white/10">
                    <th className="pb-2">Data</th>
                    <th className="pb-2">Cliente</th>
                    <th className="pb-2">Código</th>
                    <th className="pb-2">NF</th>
                    <th className="pb-2 text-right">Valor</th>
                    <th className="pb-2" />
                  </tr>
                </thead>
                <tbody>
                  {onlineSales.map((s) => (
                    <tr key={s.id} className="border-b border-white/10 last:border-0">
                      <td className="py-2 text-white/70">{s.sale_date}{s.edited_by ? " (corrigido)" : ""}</td>
                      <td className="py-2 text-white/90">{s.client_name}</td>
                      <td className="py-2 text-white/50">{s.client_code || "—"}</td>
                      <td className="py-2 text-white/50">{s.nf}</td>
                      <td className="py-2 text-goldlight font-medium text-right">{formatBRL(s.amount)}</td>
                      <td className="py-2 text-right whitespace-nowrap">
                        <button type="button" title="Editar" aria-label="Editar" className="p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-surface/10 transition-colors" onClick={() => openOnlineEdit(s)}>
                          <Pencil size={13} />
                        </button>
                        <button type="button" title="Excluir" aria-label="Excluir" className="p-1.5 rounded-lg text-white/50 hover:text-danger hover:bg-surface/10 transition-colors" onClick={() => setOConfirmDelete(s)}>
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {oEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <div className="card max-w-sm w-full animate-bounce-in">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-lg font-extrabold text-navy">Editar venda Online</h2>
              <button type="button" className="p-1.5 rounded-lg text-muted hover:text-navy hover:bg-line/60 transition-colors" onClick={() => setOEditModal(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3 mt-3">
              <div>
                <label className="label">Data da venda</label>
                <input type="date" className="input date-input" value={oeDate} max={today} onChange={(e) => setOeDate(e.target.value)} />
              </div>
              <div>
                <label className="label">Nome do cliente</label>
                <input className="input" value={oeClientName} onChange={(e) => setOeClientName(e.target.value)} maxLength={80} />
              </div>
              <div>
                <label className="label">Código do cliente</label>
                <input className="input" value={oeClientCode} onChange={(e) => setOeClientCode(e.target.value)} maxLength={40} />
              </div>
              <div>
                <label className="label">Valor da venda</label>
                <CurrencyInput value={oeAmount} onChange={setOeAmount} />
              </div>
              <div>
                <label className="label">NF</label>
                <input className="input" value={oeNf} onChange={(e) => setOeNf(e.target.value)} maxLength={40} />
              </div>
            </div>
            <div className="flex gap-2 mt-5">
              <button type="button" className="btn-outline flex-1" onClick={() => setOEditModal(null)}>Cancelar</button>
              <button type="button" className="btn flex-1" disabled={oeSaving} onClick={saveOnlineEdit}>{oeSaving ? "Salvando…" : "Salvar"}</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!oConfirmDelete}
        title="Excluir essa venda Online?"
        message="Não dá pra desfazer."
        confirmLabel="Excluir"
        danger
        onConfirm={async () => { await deleteOnlineSale(oConfirmDelete.id); setOConfirmDelete(null); }}
        onCancel={() => setOConfirmDelete(null)}
      />

      {actEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <div className="card max-w-sm w-full animate-bounce-in">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-lg font-extrabold text-navy">Editar contato</h2>
              <button type="button" className="p-1.5 rounded-lg text-muted hover:text-navy hover:bg-line/60 transition-colors" onClick={() => setActEditModal(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3 mt-3">
              <div>
                <label className="label">Nome do cliente</label>
                <input className="input" value={aeName} onChange={(e) => setAeName(e.target.value)} maxLength={80} />
              </div>
              <div>
                <label className="label">Telefone</label>
                <PhoneInput value={aePhone} onChange={setAePhone} />
              </div>
              <div>
                <label className="label">Código do cliente</label>
                <input className="input" value={aeCode} onChange={(e) => setAeCode(e.target.value)} maxLength={40} />
              </div>
              {aeMsg && <p className="text-xs text-danger">{aeMsg}</p>}
            </div>
            <div className="flex gap-2 mt-5">
              <button type="button" className="btn-outline flex-1" onClick={() => setActEditModal(null)}>Cancelar</button>
              <button type="button" className="btn flex-1" disabled={aeSaving} onClick={saveActEdit}>{aeSaving ? "Salvando…" : "Salvar"}</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!actConfirmDelete}
        title="Excluir esse contato?"
        message="Não dá pra desfazer. Se a contagem cair abaixo da meta, a tarefa de hoje volta a ficar pendente."
        confirmLabel="Excluir"
        danger
        onConfirm={async () => { await deleteActContact(actConfirmDelete.id); setActConfirmDelete(null); }}
        onCancel={() => setActConfirmDelete(null)}
      />
    </div>
  );
}
