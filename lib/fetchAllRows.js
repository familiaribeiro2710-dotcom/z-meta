// Supabase/PostgREST devolve no máximo 1000 linhas por consulta (max_rows do projeto). Qualquer
// leitura "traz tudo" de crm_leads de uma loja/equipe passa disso rápido (Canaã: 2.589 leads em
// dez/2026) e o resto some calado — soma de vendido, líder de vendas, funil etc. ficavam errados.
// Use assim: const { data } = await fetchAllRows(() => supabase.from("x").select(...).eq(...));
// O builder é chamado de novo a cada página; "id" entra como desempate pra paginação ficar estável.
export async function fetchAllRows(build, pageSize = 1000) {
  const out = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await build().order("id", { ascending: true }).range(from, from + pageSize - 1);
    if (error) return { data: out.length ? out : null, error };
    out.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return { data: out, error: null };
}
