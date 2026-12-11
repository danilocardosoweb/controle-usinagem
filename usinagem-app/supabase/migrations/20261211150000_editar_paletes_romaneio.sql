create table public.expedicao_romaneio_edicoes (
  id bigint generated always as identity primary key,
  romaneio_id bigint not null,
  numero_romaneio text not null,
  usuario_id uuid not null,
  usuario_nome text not null,
  motivo text not null,
  itens_retirados jsonb not null,
  itens_incluidos jsonb not null,
  criado_em timestamptz not null default clock_timestamp()
);
alter table public.expedicao_romaneio_edicoes enable row level security;
revoke all on public.expedicao_romaneio_edicoes from public, anon, authenticated;

create function public.bloquear_palete_reservado_romaneio()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_rack text := public.chave_palete_usinagem(coalesce(nullif(btrim(new.rack_ou_pallet), ''), new.rack));
begin
  if v_rack !~ '^USI[0-9]+$' or coalesce(new.quantidade, 0) <= 0
    or lower(coalesce(new.status_item, 'pendente')) in ('nao_encontrado','divergencia','cancelado') then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('USI-' || substr(v_rack, 4), 0));
  if exists (
    select 1 from public.expedicao_romaneio_itens i
    join public.expedicao_romaneios r on r.id = i.romaneio_id
    where i.romaneio_id <> new.romaneio_id and coalesce(r.status, '') <> 'cancelado'
      and i.quantidade > 0 and lower(coalesce(i.status_item, 'pendente')) not in ('nao_encontrado','divergencia','cancelado')
      and public.chave_palete_usinagem(coalesce(nullif(btrim(i.rack_ou_pallet), ''), i.rack)) = v_rack
  ) then
    raise exception 'Palete % ja pertence a outro romaneio ativo.', 'USI-' || substr(v_rack, 4)
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.bloquear_palete_reservado_romaneio() from public, anon, authenticated;
create trigger trg_bloquear_palete_reservado_romaneio
before insert or update of rack_ou_pallet, rack, romaneio_id, quantidade, status_item
on public.expedicao_romaneio_itens for each row execute function public.bloquear_palete_reservado_romaneio();

create function public.editar_paletes_romaneio(
  p_romaneio bigint, p_itens_esperados bigint[], p_retirar text[], p_incluir text[],
  p_usuario uuid, p_senha text, p_motivo text
)
returns bigint
language plpgsql security definer
set search_path = ''
as $$
declare
  v_rom public.expedicao_romaneios%rowtype;
  v_usuario text;
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_retirar text[];
  v_incluir text[];
  v_rack text;
  v_item record;
  v_unidade text;
  v_pedido text;
  v_matriz text;
  v_medida integer;
  v_peso_linear numeric;
  v_atual bigint[];
  v_incluidos bigint[] := '{}'::bigint[];
  v_retirados jsonb;
  v_novos jsonb;
  v_novo_id bigint;
  v_edicao bigint;
begin
  select u.nome into v_usuario
  from public.usuarios u
  where u.id = p_usuario and u.ativo is not false
    and lower(btrim(u.nivel_acesso)) in ('admin','administrador','administrator','superadmin','supervisor')
    and ((select auth.uid()) = u.id or (
      (select auth.uid()) is null and char_length(p_senha) between 1 and 1024
      and p_senha <> 'managed_by_supabase_auth' and p_senha = coalesce(nullif(u.senha, ''), u.senha_hash)
    ));
  if v_usuario is null then
    raise exception 'Confirme a senha de um administrador ou supervisor.' using errcode = '42501';
  end if;
  if char_length(v_motivo) not between 5 and 500 or
    cardinality(coalesce(p_retirar, '{}')) + cardinality(coalesce(p_incluir, '{}')) not between 1 and 200 then
    raise exception 'Selecione ate 200 paletes e informe um motivo de 5 a 500 caracteres.' using errcode = '22023';
  end if;

  select coalesce(array_agg(distinct public.chave_palete_usinagem(x)), '{}') into v_retirar from unnest(p_retirar) x;
  select coalesce(array_agg(distinct public.chave_palete_usinagem(x)), '{}') into v_incluir from unnest(p_incluir) x;
  if v_retirar && v_incluir or exists (
    select 1 from unnest(v_retirar || v_incluir) x where x is null or x !~ '^USI[0-9]+$'
  ) then
    raise exception 'Selecao de paletes invalida.' using errcode = '22023';
  end if;
  select * into v_rom from public.expedicao_romaneios where id = p_romaneio for update;
  if not found or v_rom.status is distinct from 'pendente' or v_rom.tipo is distinct from 'racks' then
    raise exception 'Somente romaneios de racks pendentes podem ser editados.' using errcode = '22023';
  end if;

  for v_rack in select distinct x from unnest(v_retirar || v_incluir) x order by x loop
    perform pg_advisory_xact_lock(hashtextextended('USI-' || substr(v_rack, 4), 0));
  end loop;
  perform 1 from public.expedicao_romaneio_itens where romaneio_id = p_romaneio order by id for update;
  select coalesce(array_agg(id order by id), '{}') into v_atual
  from public.expedicao_romaneio_itens where romaneio_id = p_romaneio;
  if v_atual is distinct from array(select distinct x from unnest(p_itens_esperados) x order by x)
    or exists (select 1 from public.expedicao_romaneio_itens where romaneio_id = p_romaneio
      and coalesce(status_item, 'pendente') <> 'pendente') then
    raise exception 'O romaneio mudou ou ja tem conferencia. Feche e reabra a edicao.' using errcode = '40001';
  end if;
  if exists (select 1 from unnest(v_retirar) x where not exists (
    select 1 from public.expedicao_romaneio_itens i where i.romaneio_id = p_romaneio
      and public.chave_palete_usinagem(i.rack_ou_pallet) = x and i.quantidade > 0
  )) then
    raise exception 'Um dos paletes selecionados nao pertence ao romaneio.' using errcode = '22023';
  end if;
  if exists (select 1 from public.expedicao_romaneio_itens i where i.romaneio_id = p_romaneio
    and public.chave_palete_usinagem(i.rack_ou_pallet) = any(v_incluir)) then
    raise exception 'Um dos paletes selecionados ja faz parte do romaneio.' using errcode = '22023';
  end if;

  for v_rack in select x from unnest(v_incluir) x order by x loop
    if not exists (select 1 from public.vw_rack_saldos_detalhados s
      where public.chave_palete_usinagem(s.rack_saldo) = v_rack and s.saldo_quantidade > 0) then
      raise exception 'Palete % sem saldo disponivel.', v_rack using errcode = '23514';
    end if;
    for v_item in select s.* from public.vw_rack_saldos_detalhados s
      where public.chave_palete_usinagem(s.rack_saldo) = v_rack and s.saldo_quantidade > 0 order by s.id
    loop
      if btrim(coalesce(v_item.cliente, '')) = '' or upper(btrim(v_item.cliente)) <> upper(btrim(coalesce(v_rom.cliente, '')))
        or btrim(coalesce(v_item.produto, '')) = '' or
        (nullif(btrim(v_item.romaneio_numero), '') is not null and btrim(v_item.romaneio_numero) <> v_rom.numero_romaneio) then
        raise exception 'Palete % tem outro cliente, produto ausente ou reserva em outro romaneio.', v_rack using errcode = '23514';
      end if;
      v_pedido := coalesce(nullif(btrim(v_item.pedido_seq), ''), nullif(btrim(v_item.ordem_trabalho), ''));
      v_unidade := nullif(upper(btrim(v_item.unidade)), '');
      if v_unidade is null then
        select case when count(distinct upper(btrim(p.unidade))) = 1 then min(upper(btrim(p.unidade))) end
        into v_unidade from public.pedidos p where p.pedido_seq = v_pedido
          and upper(btrim(p.cliente)) = upper(btrim(v_item.cliente))
          and upper(btrim(p.produto)) = upper(btrim(v_item.produto)) and nullif(btrim(p.unidade), '') is not null;
      end if;
      v_unidade := case when v_unidade in ('PC','PCS','PÇ','PÇS','PECA','PECAS','PEÇA','PEÇAS') then 'PC'
        when v_unidade in ('KG','KGS','QUILO','QUILOS') then 'KG' end;
      if v_unidade is null or (v_unidade = 'PC' and v_item.saldo_quantidade <> trunc(v_item.saldo_quantidade)) then
        raise exception 'Palete % tem quantidade ou unidade nao confirmada.', v_rack using errcode = '23514';
      end if;
      v_matriz := substring(upper(btrim(v_item.produto)) from '^(EXP[0-9]{3}|[A-Z]{2}[0-9]{4})');
      v_medida := v_item.comprimento_acabado_mm;
      if coalesce(v_medida, 0) <= 0 and substring(v_item.produto, 9, 4) ~ '^[0-9]{4}$' then
        v_medida := nullif(substring(v_item.produto, 9, 4)::integer, 0);
      end if;
      select case when count(distinct f.peso_linear) filter (where f.comprimento_mm = v_medida) = 1
          then min(f.peso_linear) filter (where f.comprimento_mm = v_medida)
        when count(distinct f.peso_linear) = 1 then min(f.peso_linear) end
      into v_peso_linear from public.ferramentas_cfg f
      where regexp_replace(upper(f.ferramenta), '[[:space:]-]+', '', 'g') = v_matriz and f.peso_linear > 0;
      insert into public.expedicao_romaneio_itens (romaneio_id, apontamento_id, rack_ou_pallet, produto, cliente,
        pedido_seq, pedido_cliente, lote, lote_externo, ferramenta, comprimento_acabado_mm, quantidade,
        unidade, peso_estimado_kg, status_item)
      values (p_romaneio, v_item.id, 'USI-' || substr(v_rack, 4), v_item.produto, v_item.cliente, v_pedido,
        v_item.pedido_cliente, v_item.lote, v_item.lote_externo, regexp_replace(v_matriz, '^([A-Z]+)', '\1-'),
        v_medida, v_item.saldo_quantidade, v_unidade,
        case when v_unidade = 'KG' then v_item.saldo_quantidade else round(v_item.saldo_quantidade * v_medida * v_peso_linear / 1000, 3) end,
        'pendente') returning id into v_novo_id;
      v_incluidos := array_append(v_incluidos, v_novo_id);
      update public.apontamentos set romaneio_numero = v_rom.numero_romaneio where id = v_item.id;
    end loop;
  end loop;

  with retirados as (
    delete from public.expedicao_romaneio_itens i where i.romaneio_id = p_romaneio
      and public.chave_palete_usinagem(i.rack_ou_pallet) = any(v_retirar) returning i.*
  ) select coalesce(jsonb_agg(to_jsonb(d) order by d.id), '[]') into v_retirados from retirados d;
  if not exists (select 1 from public.expedicao_romaneio_itens where romaneio_id = p_romaneio and quantidade > 0) then
    raise exception 'O romaneio precisa manter um palete; inclua outro ou use Cancelar.' using errcode = '23514';
  end if;
  if exists (select 1 from public.expedicao_romaneio_itens i where i.romaneio_id = p_romaneio and i.quantidade > 0
    and (i.unidade not in ('PC','KG') or (i.unidade = 'PC' and i.quantidade <> trunc(i.quantidade)))) then
    raise exception 'Revise a unidade e a quantidade dos itens restantes antes de editar.' using errcode = '23514';
  end if;
  update public.apontamentos a set romaneio_numero = null where a.romaneio_numero = v_rom.numero_romaneio
    and a.id in (select (j->>'apontamento_id')::uuid from jsonb_array_elements(v_retirados) j)
    and not exists (select 1 from public.expedicao_romaneio_itens i where i.romaneio_id = p_romaneio and i.apontamento_id = a.id and i.quantidade > 0);

  update public.expedicao_romaneios r set
    total_racks = t.racks, total_pecas = t.pecas, peso_total_estimado_kg = t.peso, updated_at = clock_timestamp()
  from (select count(distinct public.chave_palete_usinagem(i.rack_ou_pallet))::integer racks,
    coalesce(sum(i.quantidade) filter (where i.unidade = 'PC'), 0) pecas,
    sum(case when i.unidade = 'KG' then i.quantidade else i.peso_estimado_kg end) peso
    from public.expedicao_romaneio_itens i where i.romaneio_id = p_romaneio and i.quantidade > 0) t
  where r.id = p_romaneio;

  select coalesce(jsonb_agg(to_jsonb(i) order by i.id), '[]') into v_novos
  from public.expedicao_romaneio_itens i where i.id = any(v_incluidos);
  insert into public.expedicao_romaneio_edicoes (romaneio_id, numero_romaneio, usuario_id, usuario_nome, motivo, itens_retirados, itens_incluidos)
  values (p_romaneio, v_rom.numero_romaneio, p_usuario, v_usuario, v_motivo, v_retirados, v_novos) returning id into v_edicao;
  return v_edicao;
end;
$$;
revoke all on function public.editar_paletes_romaneio(bigint,bigint[],text[],text[],uuid,text,text) from public, anon, authenticated;
grant execute on function public.editar_paletes_romaneio(bigint,bigint[],text[],text[],uuid,text,text) to anon, authenticated;
