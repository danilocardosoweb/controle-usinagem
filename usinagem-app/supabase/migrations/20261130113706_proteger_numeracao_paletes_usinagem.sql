create or replace function public.chave_palete_usinagem(p_valor text)
returns text
language sql immutable
set search_path = ''
as $$
  select regexp_replace(upper(coalesce(p_valor, '')), '[[:space:]-]+', '', 'g')
$$;

create or replace function public.obter_proximo_rack_usinagem()
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_numero bigint;
  v_minimo integer;
  v_maximo integer;
  v_prefixo text;
  v_palete text;
  v_chave text;
begin
  select proximo_numero, numero_minimo, numero_maximo, prefixo
    into strict v_numero, v_minimo, v_maximo, v_prefixo
  from public.rack_counter
  where tipo = 'usinagem'
  for update;

  -- Ambas as rotas usam a mesma linha travada; nunca reiniciar a faixa.
  v_numero := greatest(v_numero, v_minimo);
  while v_numero <= v_maximo and v_numero < 2147483647 loop
    v_palete := v_prefixo || '-' || lpad(v_numero::text, greatest(4, length(v_numero::text)), '0');
    v_chave := public.chave_palete_usinagem(v_palete);
    if not exists (
      select 1 from public.apontamentos a
      where v_chave in (public.chave_palete_usinagem(a.rack_acabado),
                        public.chave_palete_usinagem(a.rack_ou_pallet),
                        public.chave_palete_usinagem(a.separado))
      union all
      select 1 from public.rack_movimentacoes m
      where public.chave_palete_usinagem(m.rack) = v_chave
      union all
      select 1 from public.expedicao_romaneio_itens i
      where v_chave in (public.chave_palete_usinagem(i.rack_ou_pallet),
                        public.chave_palete_usinagem(i.rack))
    ) then
      update public.rack_counter
      set proximo_numero = (v_numero + 1)::integer, atualizado_em = now()
      where tipo = 'usinagem';
      return v_palete;
    end if;
    v_numero := v_numero + 1;
  end loop;
  raise exception 'Faixa de paletes da Usinagem esgotada; solicite a ampliacao da faixa.';
end;
$$;

create or replace function public.gerar_rack_acabado()
returns text
language sql
set search_path = ''
as $$
  select replace(public.obter_proximo_rack_usinagem(), '-', '')
$$;

create or replace function public.validar_palete_acabado_usinagem()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_chave text := public.chave_palete_usinagem(
    coalesce(nullif(btrim(new.rack_acabado), ''), new.rack_ou_pallet));
  v_cliente text := upper(btrim(coalesce(new.cliente, '')));
  v_pedido text := upper(btrim(coalesce(nullif(btrim(new.pedido_seq), ''), new.ordem_trabalho, '')));
  v_produto text := upper(btrim(coalesce(new.produto, '')));
  v_finalizado boolean;
begin
  if v_chave !~ '^USI[0-9]+$' or coalesce(new.quantidade, 0) <= 0 then
    return new;
  end if;
  if tg_op = 'UPDATE' and coalesce(old.quantidade, 0) > 0
    and v_chave = public.chave_palete_usinagem(coalesce(nullif(btrim(old.rack_acabado), ''), old.rack_ou_pallet))
    and v_cliente = upper(btrim(coalesce(old.cliente, '')))
    and v_pedido = upper(btrim(coalesce(nullif(btrim(old.pedido_seq), ''), old.ordem_trabalho, '')))
    and v_produto = upper(btrim(coalesce(old.produto, ''))) then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('USI-' || substr(v_chave, 4), 0));
  if exists (
    select 1 from public.vw_rack_saldos_detalhados a
    where public.chave_palete_usinagem(a.rack_saldo) = v_chave
      and a.id is distinct from new.id and a.saldo_quantidade > 0
      and (v_cliente = '' or v_pedido = '' or v_produto = ''
        or v_cliente <> upper(btrim(coalesce(a.cliente, '')))
        or v_pedido <> upper(btrim(coalesce(nullif(btrim(a.pedido_seq), ''), a.ordem_trabalho, '')))
        or v_produto <> upper(btrim(coalesce(a.produto, ''))))
  ) then
    raise exception 'Palete % ja vinculado a outro cliente, pedido ou produto. Use outro numero.', 'USI-' || substr(v_chave, 4)
      using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    select a.rack_finalizado into v_finalizado
    from public.apontamentos a
    where public.chave_palete_usinagem(coalesce(nullif(btrim(a.rack_acabado), ''), a.rack_ou_pallet)) = v_chave
      and a.quantidade > 0
    order by a.created_at desc nulls last, a.id desc
    limit 1;
    if v_finalizado is true then
      raise exception 'Palete % ja finalizado. Gere um novo numero.', 'USI-' || substr(v_chave, 4)
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.validar_palete_acabado_usinagem() from public, anon, authenticated;

create trigger trg_validar_palete_acabado_usinagem
before insert or update of rack_acabado, rack_ou_pallet, quantidade, cliente, pedido_seq, ordem_trabalho, produto
on public.apontamentos for each row execute function public.validar_palete_acabado_usinagem();

create or replace function public.validar_palete_romaneio_usinagem()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_chave text := public.chave_palete_usinagem(
    coalesce(nullif(btrim(new.rack_ou_pallet), ''), new.rack));
begin
  if v_chave !~ '^USI[0-9]+$' or coalesce(new.quantidade, 0) <= 0 then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('USI-' || substr(v_chave, 4), 0));

  if (
    select count(distinct upper(btrim(coalesce(a.cliente, '')))) > 1
    from public.vw_rack_saldos_detalhados a
    where public.chave_palete_usinagem(a.rack_saldo) = v_chave and a.saldo_quantidade > 0
  ) then
    raise exception 'Palete % tem saldo de clientes diferentes. Corrija os apontamentos antes de expedir.', 'USI-' || substr(v_chave, 4)
      using errcode = '23514';
  end if;
  if new.apontamento_id is not null and not exists (
    select 1 from public.vw_rack_saldos_detalhados a
    where a.id = new.apontamento_id and a.saldo_quantidade > 0
      and public.chave_palete_usinagem(a.rack_saldo) = v_chave
  ) then
    raise exception 'Palete % nao tem mais saldo para este apontamento. Atualize a lista antes de expedir.', 'USI-' || substr(v_chave, 4)
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.validar_palete_romaneio_usinagem() from public, anon, authenticated;

create trigger trg_validar_palete_romaneio_usinagem
before insert or update of rack_ou_pallet, rack, quantidade
on public.expedicao_romaneio_itens for each row execute function public.validar_palete_romaneio_usinagem();
