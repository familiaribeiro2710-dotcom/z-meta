// Relatório mensal em PDF (2026-08-31, pedido do Felipe) — faturamento da loja, faturamento e
// comissão por colaborador, comissão do gerente e premiações, num único PDF baixável direto do
// herocard de gerente/supervisor/sócio. Mockup aprovado antes de implementar
// (MOCKUP_RELATORIO_MENSAL_PDF.html).
//
// Duas etapas deliberadamente separadas:
//   1. `buildMonthlyReportData` — busca e normaliza os dados (agnóstico de vestuário/consórcio
//      depois de montado, só a ORIGEM da venda muda: sales_entries/sales_goals/commission_settings
//      em vestuário, crm_leads/consorcio_goals/consorcio_commission_settings em consórcio).
//   2. `downloadMonthlyReportPdf` — só desenha o PDF a partir dos dados já prontos (jsPDF +
//      jspdf-autotable, import dinâmico pra não pesar o bundle inicial, mesmo padrão já usado
//      pra `xlsx` em ConsorcioDashboard.js).
//
// warnings/employee_prizes são tabelas compartilhadas entre as duas categorias (sem coluna de
// categoria), então essa parte da busca é uma função só, reaproveitada nos dois caminhos.
import { supabase } from "./supabaseClient";
import { currentGoalTarget, formatBRL } from "./scoring";
import { monthLabel } from "./date";

async function fetchWarningsAndPrizes(empIds, month, nextMonthStr) {
  if (!empIds.length) return { warningsByEmp: {}, prizesByEmp: {}, prizeRows: [] };
  const [{ data: warnRows }, { data: prizeRows }] = await Promise.all([
    supabase.from("warnings").select("employee_id").in("employee_id", empIds).gte("warning_date", month).lt("warning_date", nextMonthStr),
    supabase.from("employee_prizes").select("employee_id, amount, description, created_at, created_by").in("employee_id", empIds).eq("month", month).order("created_at", { ascending: true }),
  ]);
  const warningsByEmp = {};
  (warnRows || []).forEach((w) => { warningsByEmp[w.employee_id] = (warningsByEmp[w.employee_id] || 0) + 1; });
  const prizesByEmp = {};
  (prizeRows || []).forEach((p) => { prizesByEmp[p.employee_id] = (prizesByEmp[p.employee_id] || 0) + Number(p.amount || 0); });
  return { warningsByEmp, prizesByEmp, prizeRows: prizeRows || [] };
}

// 2026-08-31, pedido do Felipe (redesenho): a premiação de um colaborador só entra no relatório se
// o gestor VALIDOU o "prêmio do mês" (barra de atividades) pra ele naquele mês/loja — existir linha
// em employee_prize_validations = validado. Validar/descartar não cria nem apaga premiação
// nenhuma, só decide se o que já está lançado em employee_prizes aparece aqui.
async function fetchValidatedEmployeeIds(lojaId, month) {
  const { data } = await supabase.from("employee_prize_validations").select("employee_id").eq("loja_id", lojaId).eq("month", month);
  return new Set((data || []).map((v) => v.employee_id));
}

// 2026-08-31, pedido do Felipe: premiação pra quem não tem cadastro no Z Meta (ex.: estoquista) —
// employee_prizes.employee_id null + recipient_name/recipient_role. Busca por loja/mês (não por
// empIds, já que não pertence a nenhum colaborador) e entra no relatório numa lista à parte, mas
// soma no total geral da loja.
async function fetchAvulsoPrizes(lojaId, month) {
  const { data } = await supabase
    .from("employee_prizes")
    .select("recipient_name, recipient_role, amount, description, created_at, created_by")
    .eq("loja_id", lojaId)
    .eq("month", month)
    .is("employee_id", null);
  return (data || []).map((p) => ({
    name: p.recipient_name,
    role: p.recipient_role,
    amount: Number(p.amount || 0),
    description: p.description,
    createdAt: p.created_at,
    createdBy: p.created_by,
  }));
}

// Camada em jogo/comissão contra um total de vendido — mesma regra usada em todo o resto do app
// (scoring.js/currentGoalTarget): a comissão vale pela maior camada REALMENTE atingida, nunca soma
// camadas; sem nenhuma batida, cai pro % de "não atingimento". Usado só pra métricas de LOJA/EQUIPE
// (faturamento da loja, comissão do gerente) — nunca pra comissão de colaborador, ver
// `employeeTierFor` abaixo (bug real corrigido em 2026-08-31, ver changelog).
function tierFor(soldAmount, goalRows, commissionRow) {
  let achievedTier = null;
  (goalRows || []).forEach((g) => { if (soldAmount >= Number(g.store_total || 0)) achievedTier = g; });
  const colaboradorPct = achievedTier ? Number(achievedTier.commission_pct_colaborador) || 0 : Number(commissionRow?.non_achievement_colaborador_pct) || 0;
  const gerentePct = achievedTier ? Number(achievedTier.commission_pct_gerente) || 0 : Number(commissionRow?.non_achievement_gerente_pct) || 0;
  const tierLabel = achievedTier ? achievedTier.name : "Não atingimento";
  return { colaboradorPct, gerentePct, tierLabel };
}

// 2026-08-31 — BUG REAL corrigido (Felipe pegou na ArmyBR Anália Franco: colaboradores que bateram
// camadas de até 4% apareciam no PDF com só 1,5%, o % de "não atingimento"). A comissão do
// COLABORADOR nunca foi contra o total da loja/equipe — é contra a PRÓPRIA cota individual
// (sales_goal_allocations/consorcio_goal_allocations.amount, que costuma ser o store_total dividido
// entre a equipe, mas cada um é avaliado pelo que ELE PRÓPRIO vendeu, não pela soma do time). Essa é
// a mesma regra que ColaboradorView.js/ColaboradorViewConsorcio.js e os rankings de
// HierarchyHome.js (loadRankings/loadRankingsConsorcio) já usavam corretamente — só o relatório em
// PDF (`buildMonthlyReportData`, introduzido em 2026-08-31) tinha essa conta errada, comparando o
// total da LOJA/EQUIPE contra `store_total` e aplicando o mesmo % pra todo mundo.
function employeeTierFor(sold, allocByGoalId, goalRows, commissionRow) {
  let achievedTier = null;
  (goalRows || []).forEach((g) => {
    const alloc = allocByGoalId[g.id];
    if (alloc !== undefined && sold >= Number(alloc)) achievedTier = g;
  });
  const colaboradorPct = achievedTier ? Number(achievedTier.commission_pct_colaborador) || 0 : Number(commissionRow?.non_achievement_colaborador_pct) || 0;
  const tierLabel = achievedTier ? achievedTier.name : "Não atingimento";
  return { colaboradorPct, tierLabel };
}

// `gerenteId` presente = relatório exportado pelo PRÓPRIO gerente (GerenteView.js/
// GerenteViewConsorcio.js) — escopado só à equipe dele (mesma regra que o herocard dele já usa:
// "soldLoja" ali é na real o total da PRÓPRIA equipe, comparado contra os patamares da loja).
// `gerenteId` ausente = exportado por sócio/supervisor (HierarchyHome.js) — escopo é a LOJA
// inteira, podendo ter mais de um gerente/equipe. Nesse caso cada gerente e cada colaborador tem
// sua comissão calculada contra o patamar que a PRÓPRIA equipe bateu (não um % único borrado pra
// todo mundo) — exatamente o que cada gerente veria na própria tela, só que reunido num PDF só.
export async function buildMonthlyReportData({ lojaId, isConsorcio, lojaName, empresaName, month, gerenteId = null, gerenteName = null }) {
  const nextMonth = new Date(month + "T00:00:00");
  nextMonth.setMonth(nextMonth.getMonth() + 1);
  const nextMonthStr = nextMonth.toISOString().slice(0, 10);

  // 2026-09-03: NÃO filtra active=true aqui — um relatório de mês fechado não pode sumir com o
  // faturamento/comissão/premiação de quem foi desativado depois daquele mês (bug real, ver
  // `hadActivityInMonth` mais abaixo: só entra no relatório quem está ativo hoje OU teve algum
  // dado real registrado no mês sendo exportado).
  let empQuery = supabase.from("profiles").select("id, full_name, gerente_id, active, avatar_url").eq("role", "colaborador");
  empQuery = gerenteId ? empQuery.eq("gerente_id", gerenteId) : empQuery.eq("loja_id", lojaId);
  const { data: emps } = await empQuery;
  const empIds = (emps || []).map((e) => e.id);

  const soldByEmp = {};
  if (empIds.length) {
    if (isConsorcio) {
      const { data: leadRows } = await supabase
        .from("crm_leads")
        .select("employee_id, valor, vendido_at")
        .in("employee_id", empIds)
        .eq("status", "vendido")
        .gte("vendido_at", month)
        .lt("vendido_at", nextMonthStr);
      (leadRows || []).forEach((l) => { soldByEmp[l.employee_id] = (soldByEmp[l.employee_id] || 0) + Number(l.valor || 0); });
    } else {
      const { data: entryRows } = await supabase
        .from("sales_entries")
        .select("employee_id, daily_amount")
        .in("employee_id", empIds)
        .gte("entry_date", month)
        .lt("entry_date", nextMonthStr);
      (entryRows || []).forEach((e) => { soldByEmp[e.employee_id] = (soldByEmp[e.employee_id] || 0) + Number(e.daily_amount || 0); });
    }
  }
  const soldLoja = Object.values(soldByEmp).reduce((s, v) => s + v, 0);

  const goalsTable = isConsorcio ? "consorcio_goals" : "sales_goals";
  const commissionTable = isConsorcio ? "consorcio_commission_settings" : "commission_settings";
  const allocTable = isConsorcio ? "consorcio_goal_allocations" : "sales_goal_allocations";

  const [{ data: goalRows }, { data: commissionRow }] = await Promise.all([
    supabase.from(goalsTable).select("id, name, store_total, commission_pct_colaborador, commission_pct_gerente").eq("loja_id", lojaId).eq("month", month).order("store_total", { ascending: true }),
    supabase.from(commissionTable).select("non_achievement_colaborador_pct, non_achievement_gerente_pct").eq("loja_id", lojaId).eq("month", month).maybeSingle(),
  ]);

  // Cota individual de cada colaborador por meta (mesma fonte que ColaboradorView.js já usa pra
  // saber a PRÓPRIA meta em jogo) — indispensável pra calcular a comissão de cada um corretamente,
  // ver `employeeTierFor` acima.
  let allocByEmpGoal = {};
  if (empIds.length) {
    const { data: allocRows } = await supabase.from(allocTable).select("goal_id, employee_id, amount").in("employee_id", empIds);
    (allocRows || []).forEach((a) => {
      if (!allocByEmpGoal[a.employee_id]) allocByEmpGoal[a.employee_id] = {};
      allocByEmpGoal[a.employee_id][a.goal_id] = a.amount;
    });
  }

  const metaLoja = currentGoalTarget((goalRows || []).map((g) => g.store_total), soldLoja);
  const storeTier = tierFor(soldLoja, goalRows, commissionRow);
  const atingimentoPct = metaLoja > 0 ? (soldLoja / metaLoja) * 100 : 0;

  const { warningsByEmp, prizesByEmp, prizeRows } = await fetchWarningsAndPrizes(empIds, month, nextMonthStr);
  const avulsoPrizes = await fetchAvulsoPrizes(lojaId, month);
  const validatedEmployeeIds = await fetchValidatedEmployeeIds(lojaId, month);

  // Ativo hoje OU teve QUALQUER dado real no mês exportado (vendeu, tem premiação lançada —
  // validada ou não — ou advertência) — quem está inativo e não tem nada nesse mês simplesmente
  // nunca vendeu/participou dele, então continua de fora, igual sempre foi.
  const hadActivityInMonth = (e) =>
    e.active || (soldByEmp[e.id] || 0) > 0 || (prizesByEmp[e.id] || 0) > 0 || (warningsByEmp[e.id] || 0) > 0;

  let gerentes;
  let employees;

  if (gerenteId) {
    // relatório do próprio gerente: uma equipe só. Comissão do GERENTE continua contra o total da
    // equipe (storeTier, correto); comissão de cada COLABORADOR é individual, contra a própria cota
    // (employeeTierFor) — nunca contra o total da equipe.
    employees = (emps || [])
      .filter(hadActivityInMonth)
      .map((e) => {
        const sold = soldByEmp[e.id] || 0;
        const tier = employeeTierFor(sold, allocByEmpGoal[e.id] || {}, goalRows, commissionRow);
        return { id: e.id, name: e.full_name, avatarUrl: e.avatar_url || null, desligado: !e.active, sold, tierLabel: tier.tierLabel, commissionPct: tier.colaboradorPct, commission: sold * (tier.colaboradorPct / 100), prizes: validatedEmployeeIds.has(e.id) ? (prizesByEmp[e.id] || 0) : 0, warningsCount: warningsByEmp[e.id] || 0 };
      })
      .sort((a, b) => b.sold - a.sold);
    gerentes = [{ name: gerenteName, sold: soldLoja, pct: storeTier.gerentePct, amount: soldLoja * (storeTier.gerentePct / 100), tierLabel: storeTier.tierLabel }];
  } else {
    // relatório do sócio/supervisor: loja pode ter mais de uma equipe. Comissão do(s) GERENTE(S)
    // continua contra o total da PRÓPRIA equipe (tierByGerente, correto); comissão de cada
    // COLABORADOR é individual, contra a própria cota (employeeTierFor) — nunca contra o total da
    // equipe nem da loja.
    const { data: gerRows } = await supabase.from("profiles").select("id, full_name, active").eq("loja_id", lojaId).eq("role", "gerente");
    const soldByGerente = {};
    (emps || []).forEach((e) => { if (e.gerente_id) soldByGerente[e.gerente_id] = (soldByGerente[e.gerente_id] || 0) + (soldByEmp[e.id] || 0); });
    const tierByGerente = {};
    (gerRows || []).forEach((g) => { tierByGerente[g.id] = tierFor(soldByGerente[g.id] || 0, goalRows, commissionRow); });

    employees = (emps || [])
      .filter(hadActivityInMonth)
      .map((e) => {
        const sold = soldByEmp[e.id] || 0;
        const tier = employeeTierFor(sold, allocByEmpGoal[e.id] || {}, goalRows, commissionRow);
        return { id: e.id, name: e.full_name, avatarUrl: e.avatar_url || null, desligado: !e.active, sold, tierLabel: tier.tierLabel, commissionPct: tier.colaboradorPct, commission: sold * (tier.colaboradorPct / 100), prizes: validatedEmployeeIds.has(e.id) ? (prizesByEmp[e.id] || 0) : 0, warningsCount: warningsByEmp[e.id] || 0 };
      })
      .sort((a, b) => b.sold - a.sold);
    // gerente ativo hoje OU com venda de equipe > 0 no mês exportado — mesma regra dos colaboradores.
    gerentes = (gerRows || [])
      .filter((g) => g.active || (soldByGerente[g.id] || 0) > 0)
      .map((g) => {
        const teamSold = soldByGerente[g.id] || 0;
        const t = tierByGerente[g.id];
        return { name: g.full_name, sold: teamSold, pct: t.gerentePct, amount: teamSold * (t.gerentePct / 100), tierLabel: t.tierLabel };
      });
  }

  // 2026-11-30 (redesign do relatório): premiações DETALHADAS (motivo, quem lançou, data, valor).
  // Mesma regra de sempre: de colaborador só entra a de quem teve o prêmio do mês VALIDADO;
  // avulsas entram sempre. "Lançado por" = profiles.full_name de created_by.
  const empById = {};
  employees.forEach((e) => { empById[e.id] = e; });
  const creatorIds = [...new Set([...(prizeRows || []).map((p) => p.created_by), ...avulsoPrizes.map((p) => p.createdBy)].filter(Boolean))];
  const creatorName = {};
  if (creatorIds.length) {
    const { data: creators } = await supabase.from("profiles").select("id, full_name").in("id", creatorIds);
    (creators || []).forEach((c) => { creatorName[c.id] = c.full_name; });
  }
  const rankOf = {};
  employees.forEach((e, i) => { rankOf[e.id] = i; });
  const prizeItems = [
    ...(prizeRows || [])
      .filter((p) => empById[p.employee_id] && validatedEmployeeIds.has(p.employee_id) && Number(p.amount || 0) !== 0)
      .sort((a, b) => (rankOf[a.employee_id] - rankOf[b.employee_id]) || String(a.created_at).localeCompare(String(b.created_at)))
      .map((p) => ({
        kind: "colaborador",
        name: empById[p.employee_id].name,
        desligado: empById[p.employee_id].desligado,
        description: p.description,
        amount: Number(p.amount || 0),
        createdAt: p.created_at,
        createdByName: creatorName[p.created_by] || null,
      })),
    ...avulsoPrizes.map((p) => ({
      kind: "avulso",
      name: p.name,
      role: p.role,
      description: p.description,
      amount: p.amount,
      createdAt: p.createdAt,
      createdByName: creatorName[p.createdBy] || null,
    })),
  ];

  // 2026-12-31: premiação de colaborador que ainda NÃO teve o prêmio do mês validado fica fora do
  // relatório (regra acima), mas não pode sumir calada — vai numa linha de aviso com nome + valor.
  const pendingByEmp = {};
  (prizeRows || [])
    .filter((p) => empById[p.employee_id] && !validatedEmployeeIds.has(p.employee_id) && Number(p.amount || 0) !== 0)
    .forEach((p) => { pendingByEmp[p.employee_id] = (pendingByEmp[p.employee_id] || 0) + Number(p.amount || 0); });
  const pendingPrizes = Object.entries(pendingByEmp)
    .sort((a, b) => rankOf[a[0]] - rankOf[b[0]])
    .map(([id, amount]) => ({ name: empById[id].name, amount }));

  // Camadas da loja (barra do faturamento) e cotas individuais (nota da tabela de comissão) — a
  // cota só aparece quando é igual pra todo mundo; com cotas diferentes a nota fica genérica.
  const goalTiers = (goalRows || []).map((g) => ({ name: g.name, total: Number(g.store_total || 0) }));
  let cotaLabels = null;
  if (employees.length && goalRows?.length) {
    const parts = [];
    let uniform = true;
    goalRows.forEach((g) => {
      const vals = new Set(employees.map((e) => Number((allocByEmpGoal[e.id] || {})[g.id] ?? NaN)));
      if (vals.size !== 1 || Number.isNaN([...vals][0])) uniform = false;
      else parts.push(`${g.name} ${formatBRL([...vals][0])}`);
    });
    if (uniform) cotaLabels = parts.join(" · ");
  }

  const comissaoColaboradores = employees.reduce((s, e) => s + e.commission, 0);
  const premiacoes = employees.reduce((s, e) => s + e.prizes, 0);
  const advertencias = employees.reduce((s, e) => s + e.warningsCount, 0);
  const comissaoGerente = gerentes.reduce((s, g) => s + g.amount, 0);
  const premiacoesAvulsas = avulsoPrizes.reduce((s, p) => s + p.amount, 0);

  return {
    empresaName,
    lojaName,
    month,
    monthLabelText: monthLabel(month),
    soldLoja,
    metaLoja,
    tierLabel: storeTier.tierLabel,
    atingimentoPct,
    multiEquipe: gerentes.length > 1,
    employees,
    gerentes,
    avulsoPrizes,
    prizeItems,
    pendingPrizes,
    goalTiers,
    cotaLabels,
    totals: {
      comissaoColaboradores,
      comissaoGerente,
      premiacoes,
      premiacoesAvulsas,
      advertencias,
      geral: comissaoColaboradores + comissaoGerente + premiacoes + premiacoesAvulsas,
    },
  };
}

// Desenho do PDF: lib/monthlyReportPdf.js (redesign 2026-11-30). Re-exportado daqui pra não
// mudar os imports de GerenteView/GerenteViewConsorcio/HierarchyHome.
export { downloadMonthlyReportPdf } from "./monthlyReportPdf";
