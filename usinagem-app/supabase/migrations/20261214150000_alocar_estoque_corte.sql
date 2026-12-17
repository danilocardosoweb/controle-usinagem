create function public.unidade_estoque_corte(p_valor text)
returns text language sql immutable strict set search_path = ''
as $$
  select case
    when upper(btrim(p_valor)) in ('PC','PCS','PÇ','PÇS','PECA','PECAS','PEÇA','PEÇAS') then 'PC'
    when upper(btrim(p_valor)) in ('KG','KGS','QUILO','QUILOS') then 'KG'
    else null
  end
$$;

create function public.validar_apontamento_estoque_corte()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_estoque boolean := upper(btrim(coalesce(new.ordem_trabalho,''))) = 'ESTOQUE/01';
  v_unidade text := public.unidade_estoque_corte(new.unidade);
begin
  if tg_op = 'UPDATE' and upper(btrim(coalesce(old.ordem_trabalho,''))) = 'ESTOQUE/01'
    and current_user in ('anon','authenticated')
    and (not v_estoque or new.pedido_seq is distinct from old.pedido_seq or new.pedido_id is distinct from old.pedido_id
      or new.cliente is distinct from old.cliente or new.romaneio_numero is distinct from old.romaneio_numero) then
    raise exception 'Use a alocação de estoque de corte para vincular o palete.' using errcode = '23514';
  end if;
  if v_estoque and (
    upper(btrim(coalesce(new.cliente,''))) <> 'ESTOQUE DE CORTE'
    or new.pedido_id is not null
    or coalesce(nullif(btrim(new.pedido_seq),''),'ESTOQUE/01') <> 'ESTOQUE/01'
    or nullif(btrim(new.romaneio_numero),'') is not null
    or lower(coalesce(new.exp_unidade,'')) = 'embalagem'
    or new.rack_finalizado is not true
    or coalesce(public.chave_palete_usinagem(new.rack_acabado),'') !~ '^USI[0-9]{1,12}$'
    or v_unidade is null or coalesce(new.quantidade,-1) < 0 or (tg_op = 'INSERT' and new.quantidade <= 0)
    or (v_unidade = 'PC' and new.quantidade <> trunc(new.quantidade))
    or upper(btrim(coalesce(new.produto,''))) !~ '^[A-Z0-9-]+$'
    or coalesce(new.comprimento_acabado_mm,0) <= 0
    or new.comprimento_acabado_mm is distinct from substring(upper(btrim(new.produto)) from '([0-9]{3,4})[A-Z]{2,4}$')::numeric
  ) then
    raise exception 'Estoque de corte exige palete fechado, produto completo, comprimento e unidade válidos.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger trg_validar_apontamento_estoque_corte
before insert or update of ordem_trabalho, pedido_seq, pedido_id, cliente, romaneio_numero, exp_unidade,
  rack_acabado, rack_finalizado, produto, comprimento_acabado_mm, unidade, quantidade
on public.apontamentos for each row execute function public.validar_apontamento_estoque_corte();

create function public.bloquear_estoque_corte_em_romaneio()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_rack text := public.chave_palete_usinagem(coalesce(nullif(btrim(new.rack_ou_pallet), ''), new.rack));
begin
  if v_rack !~ '^USI[0-9]+$' or coalesce(new.quantidade, 0) <= 0 then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('USI-' || substr(v_rack, 4), 0));
  if exists (
    select 1 from public.apontamentos a
    where upper(btrim(coalesce(nullif(a.ordem_trabalho, ''), a.pedido_seq, ''))) = 'ESTOQUE/01'
      and a.quantidade > 0 and (a.id = new.apontamento_id or
        public.chave_palete_usinagem(coalesce(nullif(btrim(a.rack_acabado), ''), a.rack_ou_pallet)) = v_rack)
  ) then
    raise exception 'Palete em estoque de corte. Aloque a um pedido antes de expedir.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.bloquear_estoque_corte_em_romaneio() from public, anon, authenticated;
create trigger trg_bloquear_estoque_corte_em_romaneio
before insert or update of rack_ou_pallet, rack, quantidade, apontamento_id, romaneio_id
on public.expedicao_romaneio_itens for each row execute function public.bloquear_estoque_corte_em_romaneio();

create function public.alocar_palete_estoque_corte(
  p_rack text, p_apontamento uuid, p_pedido uuid, p_usuario uuid, p_senha text, p_motivo text
)
returns void language plpgsql security definer set search_path = '' set lock_timeout = '4s'
as $$
declare
  v_rack text := public.chave_palete_usinagem(p_rack);
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_origem public.apontamentos%rowtype;
  v_destino public.pedidos%rowtype;
  v_campos text[] := array['ordem_trabalho','pedido_seq','pedido_id','pedido_cliente','cliente','nro_op','qtd_pedido','codigo_produto_cliente'];
  v_novo jsonb;
  v_anterior jsonb;
  v_unidade text;
  v_comprimento numeric;
  v_producao numeric;
begin
  if not exists (
    select 1 from public.usuarios u
    where u.id = p_usuario and u.ativo is not false
      and lower(btrim(u.nivel_acesso)) in ('admin','administrador','administrator','superadmin','supervisor','operador')
      and ((select auth.uid()) = u.id or (
        (select auth.uid()) is null and char_length(p_senha) between 1 and 1024
        and p_senha <> 'managed_by_supabase_auth' and p_senha = coalesce(nullif(u.senha, ''), u.senha_hash)
      ))
  ) then
    raise exception 'Confirme a senha da sua conta para alocar o palete.' using errcode = '42501';
  end if;
  if v_rack is null or v_rack !~ '^USI[0-9]{1,12}$' or char_length(v_motivo) not between 5 and 500 then
    raise exception 'Informe um palete válido e um motivo de 5 a 500 caracteres.' using errcode = '22023';
  end if;

  -- Bloqueia a concorrência com apontamentos comuns ao validar o saldo do pedido.
  lock table public.apontamentos in share row exclusive mode;
  perform pg_advisory_xact_lock(hashtextextended('USI-' || substr(v_rack, 4), 0));
  select * into v_origem from public.apontamentos where id = p_apontamento for update;
  if not found or upper(btrim(coalesce(v_origem.ordem_trabalho, ''))) <> 'ESTOQUE/01'
    or public.chave_palete_usinagem(v_origem.rack_acabado) is distinct from v_rack
    or v_origem.quantidade is null or v_origem.quantidade <= 0 or v_origem.rack_finalizado is not true
    or nullif(btrim(v_origem.romaneio_numero), '') is not null then
    raise exception 'Palete não está no estoque de corte ou mudou desde a consulta.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.vw_rack_saldos_detalhados a
    where public.chave_palete_usinagem(a.rack_saldo) = v_rack and a.saldo_quantidade > 0 and a.id is distinct from v_origem.id
  ) or not exists (
    select 1 from public.vw_rack_saldos_detalhados a
    where a.id = v_origem.id and public.chave_palete_usinagem(a.rack_saldo) = v_rack
      and a.saldo_quantidade = v_origem.quantidade and coalesce(a.quantidade_transferida_entrada,0) = 0
      and coalesce(a.quantidade_transferida_saida,0) = 0 and coalesce(a.quantidade_sucateada_rack,0) = 0
  ) then
    raise exception 'A alocação exige um palete inteiro com um único apontamento e sem movimentações.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.expedicao_romaneio_itens i join public.expedicao_romaneios r on r.id = i.romaneio_id
    where lower(coalesce(r.status,'')) <> 'cancelado' and i.quantidade > 0
      and (i.apontamento_id = v_origem.id or public.chave_palete_usinagem(coalesce(nullif(btrim(i.rack_ou_pallet), ''), i.rack)) = v_rack)
  ) then
    raise exception 'O palete já tem um romaneio vinculado.' using errcode = '23514';
  end if;

  select * into v_destino from public.pedidos where id = p_pedido for update;
  if not found or nullif(btrim(v_destino.pedido_seq), '') is null or nullif(btrim(v_destino.cliente), '') is null
    or lower(coalesce(v_destino.status, '')) ~ 'cancel|finaliz|conclu|encerr|expedid|fechad'
    or coalesce(v_destino.qtd_pedido, 0) <= 0
    or exists (select 1 from public.pedidos p where p.id <> p_pedido and btrim(p.pedido_seq) = btrim(v_destino.pedido_seq)) then
    raise exception 'Pedido não está aberto ou não tem uma sequência única na carteira.' using errcode = '23514';
  end if;
  v_unidade := public.unidade_estoque_corte(v_origem.unidade);
  v_comprimento := substring(upper(btrim(v_destino.produto)) from '([0-9]{3,4})[A-Z]{2,4}$')::numeric;
  if v_unidade is null or v_unidade is distinct from public.unidade_estoque_corte(v_destino.unidade)
    or (v_unidade = 'PC' and v_origem.quantidade <> trunc(v_origem.quantidade))
    or v_comprimento is null or v_comprimento <= 0
    or v_origem.comprimento_acabado_mm is distinct from v_comprimento
    or upper(btrim(v_origem.produto)) is distinct from upper(btrim(v_destino.produto)) then
    raise exception 'Produto, comprimento e unidade precisam ser iguais aos do pedido.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.apontamentos a
    where btrim(coalesce(nullif(a.ordem_trabalho, ''), a.pedido_seq, '')) = btrim(v_destino.pedido_seq)
      and lower(coalesce(a.exp_unidade,'')) <> 'embalagem' and coalesce(a.quantidade,0) > 0
      and (case when nullif(btrim(a.unidade),'') is null then
        v_unidade <> 'PC' or a.quantidade <> trunc(a.quantidade)
        else public.unidade_estoque_corte(a.unidade) is distinct from v_unidade end)
  ) then
    raise exception 'O pedido tem apontamentos com unidade incompatível ou não confirmada.' using errcode = '23514';
  end if;
  select coalesce(sum(a.quantidade), 0) into v_producao from public.apontamentos a
  where btrim(coalesce(nullif(a.ordem_trabalho, ''), a.pedido_seq, '')) = btrim(v_destino.pedido_seq)
    and lower(coalesce(a.exp_unidade,'')) <> 'embalagem' and a.quantidade > 0;
  if v_destino.qtd_pedido - v_producao < v_origem.quantidade then
    raise exception 'O saldo do pedido não comporta a quantidade deste palete inteiro.' using errcode = '23514';
  end if;

  update public.apontamentos a set
    ordem_trabalho = v_destino.pedido_seq, pedido_seq = v_destino.pedido_seq, pedido_id = v_destino.id,
    pedido_cliente = v_destino.pedido_cliente, cliente = v_destino.cliente, nro_op = v_destino.nro_op,
    qtd_pedido = v_destino.qtd_pedido, codigo_produto_cliente = null
  where a.id = v_origem.id returning to_jsonb(a) into v_novo;

  select jsonb_object_agg(c, to_jsonb(v_origem)->c) into v_anterior from unnest(v_campos) c;
  select jsonb_object_agg(c, v_novo->c) into v_novo from unnest(v_campos) c;
  insert into public.apontamentos_correcoes
    (apontamento_id, valor_anterior, valor_novo, campos_alterados, corrigido_por, motivo_correcao)
  values (v_origem.id, v_anterior, v_novo, v_campos, p_usuario, 'Alocação de estoque de corte: ' || v_motivo);
end;
$$;

revoke all on function public.alocar_palete_estoque_corte(text,uuid,uuid,uuid,text,text) from public;
grant execute on function public.alocar_palete_estoque_corte(text,uuid,uuid,uuid,text,text) to anon, authenticated;
