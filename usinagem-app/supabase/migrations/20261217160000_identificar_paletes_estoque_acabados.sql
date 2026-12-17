begin;

create table public.estoque_acabados_paletes (
  id uuid primary key default gen_random_uuid(),
  produto text not null,
  palete text not null unique check (palete ~ '^[A-Z0-9]{1,32}$'),
  quantidade integer not null check (quantidade > 0),
  revisao integer not null default 1
);

create index estoque_acabados_paletes_produto_idx on public.estoque_acabados_paletes (produto);

create table public.estoque_acabados_paletes_auditoria (
  id bigint generated always as identity primary key,
  palete_id uuid not null references public.estoque_acabados_paletes(id),
  usuario_id uuid not null,
  alterado_em timestamptz not null default clock_timestamp(),
  motivo text not null,
  antes jsonb,
  depois jsonb not null
);

alter table public.estoque_acabados_paletes enable row level security;
alter table public.estoque_acabados_paletes_auditoria enable row level security;
revoke all on public.estoque_acabados_paletes, public.estoque_acabados_paletes_auditoria from public, anon, authenticated;
grant select on public.estoque_acabados_paletes to anon, authenticated;
create policy estoque_acabados_paletes_leitura on public.estoque_acabados_paletes
  for select to anon, authenticated using (true);

create function public.salvar_palete_estoque_acabados(
  p_produto text, p_palete text, p_quantidade integer, p_motivo text,
  p_usuario uuid, p_senha text, p_id uuid, p_revisao integer
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_produto text := btrim(coalesce(p_produto, ''));
  v_palete text := regexp_replace(upper(btrim(coalesce(p_palete, ''))), '[ -]+', '', 'g');
  v_anterior public.estoque_acabados_paletes%rowtype;
  v_atual public.estoque_acabados_paletes%rowtype;
  v_saldo numeric;
  v_identificado numeric;
begin
  if not exists (
    select 1 from public.usuarios u
    where u.id = p_usuario and u.ativo is not false
      and lower(btrim(u.nivel_acesso)) in ('admin','administrador','administrator','superadmin')
      and ((select auth.uid()) = u.id or (
        (select auth.uid()) is null and char_length(p_senha) between 1 and 1024
        and p_senha <> 'managed_by_supabase_auth' and u.senha = p_senha
      ))
  ) then
    raise exception 'Confirme com a senha da sua conta de administrador.' using errcode = '42501';
  end if;

  if v_produto = '' or v_palete !~ '^[A-Z0-9]{1,32}$' or p_quantidade is null or p_quantidade <= 0
    or char_length(btrim(coalesce(p_motivo,''))) not between 5 and 500 then
    raise exception 'Informe um palete, uma quantidade inteira positiva e o motivo.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('estoque-acabados-paletes:' || v_produto, 0));
  if p_id is not null then
    select * into v_anterior from public.estoque_acabados_paletes where id = p_id and produto = v_produto;
    if not found or v_anterior.revisao is distinct from p_revisao then
      raise exception 'Este palete foi alterado. Reabra a tela antes de tentar novamente.';
    end if;
  end if;

  select coalesce((select sum(quantidade) from public.apontamentos
    where btrim(produto) = v_produto and lower(exp_unidade) = 'embalagem'), 0)
    - coalesce((select sum(quantidade_pc) from public.exp_estoque_baixas
    where btrim(produto) = v_produto and not coalesce(estornado, false)), 0)
    + coalesce((select sum(delta_pc) from public.estoque_acabados_inventarios
    where btrim(produto) = v_produto and nullif(btrim(observacao), '') is not null), 0)
    into v_saldo;

  select coalesce(sum(quantidade), 0) into v_identificado from public.estoque_acabados_paletes
    where produto = v_produto and id is distinct from p_id;

  if v_identificado + p_quantidade > v_saldo and
    (p_id is null or p_quantidade > v_anterior.quantidade) then
    raise exception 'A quantidade dos paletes supera o saldo atual do produto.';
  end if;

  if exists (
    select 1 from public.apontamentos a
    where regexp_replace(upper(btrim(a.rack_acabado)), '[ -]+', '', 'g') = v_palete
      and upper(btrim(coalesce(a.produto, ''))) <> upper(v_produto)
      and a.quantidade > 0
  ) then
    raise exception 'Este palete aparece no historico com outro produto. Confira a etiqueta.';
  end if;

  if p_id is null then
    insert into public.estoque_acabados_paletes (produto, palete, quantidade)
      values (v_produto, v_palete, p_quantidade) returning * into v_atual;
  else
    update public.estoque_acabados_paletes set palete = v_palete, quantidade = p_quantidade, revisao = revisao + 1
      where id = p_id returning * into v_atual;
  end if;

  insert into public.estoque_acabados_paletes_auditoria (palete_id, usuario_id, motivo, antes, depois)
    values (v_atual.id, p_usuario, btrim(p_motivo),
            case when p_id is not null then to_jsonb(v_anterior) end, to_jsonb(v_atual));
  return v_atual.id;
end;
$$;

revoke all on function public.salvar_palete_estoque_acabados(text,text,integer,text,uuid,text,uuid,integer) from public, anon, authenticated;
grant execute on function public.salvar_palete_estoque_acabados(text,text,integer,text,uuid,text,uuid,integer) to anon, authenticated;

commit;
