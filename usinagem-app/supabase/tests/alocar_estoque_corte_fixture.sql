-- Fixture para PostgreSQL descartável. Rodar nesta ordem: fixture, migration, teste.
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create function public.chave_palete_usinagem(text) returns text language sql immutable
as $$ select regexp_replace(upper(btrim(coalesce($1,''))), '[[:space:]-]+', '', 'g') $$;

create table public.usuarios (id uuid primary key, nivel_acesso text, ativo boolean, senha text, senha_hash text);
create table public.pedidos (
  id uuid primary key, pedido_seq text, produto text, cliente text, status text,
  unidade text, qtd_pedido numeric, pedido_cliente text, nro_op text
);
create table public.apontamentos (
  id uuid primary key, ordem_trabalho text, pedido_seq text, pedido_id uuid, pedido_cliente text,
  produto text, cliente text, comprimento_acabado_mm numeric, unidade text, quantidade numeric,
  rack_acabado text, rack_ou_pallet text, rack_finalizado boolean, romaneio_numero text, exp_unidade text,
  nro_op text, qtd_pedido numeric, codigo_produto_cliente text, lote_externo text
);
create view public.vw_rack_saldos_detalhados as
  select id, rack_acabado as rack_saldo, quantidade as saldo_quantidade,
    0 as quantidade_transferida_entrada, 0 as quantidade_transferida_saida, 0 as quantidade_sucateada_rack
  from public.apontamentos;
create table public.expedicao_romaneios (id bigint primary key, status text);
create table public.expedicao_romaneio_itens (
  id bigint generated always as identity primary key, romaneio_id bigint,
  rack_ou_pallet text, rack text, quantidade numeric, apontamento_id uuid
);
create table public.apontamentos_correcoes (
  apontamento_id uuid, valor_anterior jsonb, valor_novo jsonb,
  campos_alterados text[], corrigido_por uuid, motivo_correcao text
);
grant select, update on public.apontamentos to anon;
