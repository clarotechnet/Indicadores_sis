# Escalas no painel de Indicadores

## Fluxo e acesso

O sistema de Supervisores continua sendo a origem das escalas oficiais em `schedule_uploads`. O RH usa uma função de exportação própria. Este painel usa uma segunda conexão, `read-indicadores-schedules`, para receber o mesmo contrato publicado sem reutilizar ou trocar a chave do RH.

Na página `/escalas`, administradores aprovados filtram por cidade, frente, supervisor e pessoa, alternando entre calendário mensal e equipe. A cidade selecionada no painel é o filtro inicial; a opção Todas as cidades mostra a competência completa. O filtro de supervisor usa o cadastro ativo de Técnicos e supervisores no Indicadores, conferindo cidade e login vinculado. Registros sem vínculo confirmado continuam disponíveis em Sem supervisor. Atualizar escalas busca a publicação de Supervisores e grava uma cópia mensal no banco dos Indicadores. Técnicos aprovados apenas leem sua escala, pelo login vinculado ao perfil e ao cadastro ativo. Usuários Padrão não têm acesso.

O vínculo não usa correspondência aproximada de nomes. Se a origem compartilhar um login entre pessoas, somente um nome exato do cadastro administrativo pode resolver o vínculo individual. Os registros ambíguos permanecem visíveis para administradores, mas não são expostos para técnicos. Uma correção do cadastro exige nova atualização da competência.

O calendário de equipe mostra os totais diários de trabalho e folga. Ao abrir um dia, a janela lista as pessoas e suas marcações separadas por situação, de acordo com os filtros ativos. Uma pessoa com mais de uma frente é contada apenas uma vez no dia.

Os códigos, a folga fixa e o ciclo declarado são preservados. A exceção M.2 de MDU, Construção e Desconexão segue a regra usada no RH. Não são inferidos horários, folgas ou plantões a partir do dia da semana.

Cada atualização troca os registros do mês em uma transação. Conteúdo idêntico conserva a versão e a data. Fonte vazia, resposta inválida, consulta incompleta ou falha de conexão não apagam a cópia anterior. A consulta mensal usa uma única operação, protegida por RLS, sem retornar os registros de outros técnicos ao navegador.

## Ativação no banco dos Indicadores

Projeto: `nfamnqywhtyoficaoyme`.

Execute uma vez no SQL Editor desse projeto o arquivo:

`supabase/migrations/20261201165208_create_escalas_readonly.sql`

Ele depende das funções de perfil já usadas neste painel (`current_profile_role` e `current_profile_login_tecnico`). Cria apenas as tabelas e funções da nova integração, com leitura por perfil e escrita restrita ao backend.

## Publicar a conexão

Os blocos abaixo são para execução manual nos terminais autenticados nas respectivas contas. Não é preciso modificar `D:\sistemas\supervisores` nem `D:\sistemas\sistemaadm`: a função de leitura adicional está na pasta `integrations/supervisores` deste projeto. Nenhum bloco altera `RH_SCHEDULES_TOKEN` ou `read-rh-schedules`.

### 1. Conta de Supervisores

Confirme que a CLI tem acesso a `rwstmomeldwrjmczrmnp`. Se necessário, faça o login da CLI com a conta desse projeto antes de executar o bloco. O segredo abaixo não deve ser colocado no frontend, no Git ou em mensagens.

```powershell
& {
    $sourceWorkdir = 'C:\Users\Usuario\Desktop\Indicadores_sis\integrations\supervisores'
    $bridgeFile = Join-Path $env:TEMP 'indicadores-escalas-integracao.env'
    if (-not (Test-Path -LiteralPath $bridgeFile)) {
        $bytes = New-Object byte[] 32
        $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        $key = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
        Set-Content -LiteralPath $bridgeFile -Encoding ascii -Value "INDICADORES_SCHEDULES_TOKEN=$key"
    }
    if ((Get-Content -LiteralPath $bridgeFile -Raw).Trim() -cnotmatch '^INDICADORES_SCHEDULES_TOKEN=[a-f0-9]{64}$') {
        throw 'O arquivo temporario de integracao tem formato invalido.'
    }
    npx --yes supabase@3.4.0 secrets set --remote=rwstmomeldwrjmczrmnp --workdir $sourceWorkdir --env-file $bridgeFile --yes
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao configurar o segredo de Supervisores.' }
    npx --yes supabase@3.4.0 functions deploy read-indicadores-schedules --remote=rwstmomeldwrjmczrmnp --workdir $sourceWorkdir --no-verify-jwt --use-api --yes
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao publicar a leitura de Supervisores.' }
}
```

### 2. Conta dos Indicadores

Depois da etapa anterior e da migração SQL, use o terminal autenticado com acesso a `nfamnqywhtyoficaoyme`. Na mesma máquina Windows:

```powershell
& {
    $panelWorkdir = 'C:\Users\Usuario\Desktop\Indicadores_sis'
    $bridgeFile = Join-Path $env:TEMP 'indicadores-escalas-integracao.env'
    $tokenLine = (Get-Content -LiteralPath $bridgeFile -Raw -ErrorAction Stop).Trim()
    if ($tokenLine -cnotmatch '^INDICADORES_SCHEDULES_TOKEN=[a-f0-9]{64}$') {
        throw 'A chave temporaria e invalida. Confira a etapa de Supervisores.'
    }
    $panelEnv = New-TemporaryFile
    try {
        Set-Content -LiteralPath $panelEnv.FullName -Encoding ascii -Value @(
            $tokenLine
            'SUPERVISORES_SCHEDULES_URL=https://rwstmomeldwrjmczrmnp.supabase.co/functions/v1/read-indicadores-schedules'
        )
        npx --yes supabase@3.4.0 secrets set --remote=nfamnqywhtyoficaoyme --workdir $panelWorkdir --env-file $panelEnv.FullName --yes
        if ($LASTEXITCODE -ne 0) { throw 'Falha ao configurar os Indicadores.' }
        npx --yes supabase@3.4.0 functions deploy sync-escalas --remote=nfamnqywhtyoficaoyme --workdir $panelWorkdir --no-verify-jwt --use-api --yes
        if ($LASTEXITCODE -ne 0) { throw 'Falha ao publicar a atualizacao dos Indicadores.' }
        Remove-Item -LiteralPath $bridgeFile -ErrorAction Stop
    } finally {
        Remove-Item -LiteralPath $panelEnv.FullName -ErrorAction SilentlyContinue
    }
}
```

As duas funções usam `verify_jwt = false` na passagem do gateway por terem validação explícita: a exportação exige o segredo servidor-servidor; a atualização valida o JWT com `auth.getUser` e consulta o perfil aprovado no banco. Não existe endpoint de atualização aberto para técnicos ou visitantes.

Publique o frontend pelo fluxo habitual. Entre como administrador, abra Escalas, escolha a competência e use Atualizar escalas. Uma segunda atualização do mesmo conteúdo deve informar que já está atualizado. Depois confira com um perfil Técnico aprovado e com login cadastrado: ele deve ver apenas sua escala. Alterar parâmetros no navegador não amplia o acesso.

## Validação local

```powershell
npx tsc --noEmit -p tsconfig.app.json
npm test
npx --yes deno test --no-config --no-lock --import-map supabase/tests/schedules-import-map.json --allow-env=SUPABASE_URL,SUPABASE_ANON_KEY,SUPABASE_SERVICE_ROLE_KEY,SUPERVISORES_SCHEDULES_URL,INDICADORES_SCHEDULES_TOKEN supabase/tests/edge-schedules.test.ts
npm run build
```

`supabase/tests/escalas_rls.sql` exercita a migração, as permissões e as transações em um PostgreSQL vazio e descartável. Não execute esse arquivo de teste no Supabase de produção. Todos os dados de teste são fictícios e são revertidos ao final.
