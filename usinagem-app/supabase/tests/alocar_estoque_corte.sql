-- Executar somente em banco descartável, depois da migration e do fixture de teste.
insert into public.usuarios values ('11111111-1111-1111-1111-111111111111','operador',true,'senha-fixture',null);
insert into public.pedidos (id,pedido_seq,produto,cliente,status,unidade,qtd_pedido,nro_op) values
  ('22222222-2222-2222-2222-222222222222','100/10','TP0192152250NCNT','CLIENTE A','pendente','PC',150,'OP-10'),
  ('33333333-3333-3333-3333-333333333333','100/20','TP0192152250NCNT','CLIENTE A','pendente','KG',150,'OP-20'),
  ('44444444-4444-4444-4444-444444444444','100/30','TP0192152250NCNT','CLIENTE A','pendente','PC',100,'OP-30');

insert into public.apontamentos
  (id,ordem_trabalho,cliente,produto,comprimento_acabado_mm,unidade,quantidade,rack_acabado,rack_finalizado,lote_externo)
values ('55555555-5555-5555-5555-555555555555','ESTOQUE/01','ESTOQUE DE CORTE','TP0192152250NCNT',2250,'PC',136,'USI-9998',true,'LOTE-ORIGINAL'),
  ('66666666-6666-6666-6666-666666666666','100/10','CLIENTE A','TP0192152250NCNT',2250,'PC',10,'USI-9999',true,'OUTRO-LOTE');

set role anon;
do $$
begin
  begin
    update public.apontamentos set ordem_trabalho='100/10' where rack_acabado='USI-9998';
    raise exception 'Falhou: cliente conseguiu contornar a alocação via atualização direta';
  exception when check_violation then null; end;
end;
$$;
reset role;

do $$
begin
  begin
    insert into public.expedicao_romaneio_itens (rack_ou_pallet,quantidade) values ('USI-9998',136);
    raise exception 'Falhou: liberou romaneio sem pedido';
  exception when check_violation then null; end;

  begin
    perform public.alocar_palete_estoque_corte('USI-9998','55555555-5555-5555-5555-555555555555',
      '22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','senha-errada','Teste de alocação');
    raise exception 'Falhou: aceitou senha incorreta';
  exception when insufficient_privilege then null; end;

  begin
    perform public.alocar_palete_estoque_corte('USI-9998','55555555-5555-5555-5555-555555555555',
      '33333333-3333-3333-3333-333333333333','11111111-1111-1111-1111-111111111111','senha-fixture','Teste de alocação');
    raise exception 'Falhou: aceitou unidade diferente';
  exception when check_violation then null; end;

  begin
    perform public.alocar_palete_estoque_corte('USI-9998','55555555-5555-5555-5555-555555555555',
      '44444444-4444-4444-4444-444444444444','11111111-1111-1111-1111-111111111111','senha-fixture','Teste de alocação');
    raise exception 'Falhou: aceitou saldo insuficiente';
  exception when check_violation then null; end;

  perform public.alocar_palete_estoque_corte('USI-9998','55555555-5555-5555-5555-555555555555',
    '22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','senha-fixture','Teste de alocação');

  if not exists (select 1 from public.apontamentos where id = '55555555-5555-5555-5555-555555555555'
    and ordem_trabalho='100/10' and cliente='CLIENTE A' and quantidade=136 and rack_acabado='USI-9998' and lote_externo='LOTE-ORIGINAL')
    or (select count(*) from public.apontamentos) <> 2
    or (select count(*) from public.apontamentos_correcoes where valor_anterior->>'ordem_trabalho'='ESTOQUE/01'
      and valor_novo->>'ordem_trabalho'='100/10') <> 1 then
    raise exception 'Falhou: alocação alterou a produção original ou não gerou auditoria';
  end if;

  begin
    perform public.alocar_palete_estoque_corte('USI-9998','55555555-5555-5555-5555-555555555555',
      '22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','senha-fixture','Teste de alocação');
    raise exception 'Falhou: aceitou alocação duplicada';
  exception when check_violation then null; end;

  insert into public.expedicao_romaneio_itens (rack_ou_pallet,quantidade) values ('USI-9998',136);
end;
$$;
