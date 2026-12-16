# Gatilhos no Indicadores

A aba **Gatilhos** consulta somente a apuração do Sistema Claro. Não há cópia de pontos ou prêmios no banco dos Indicadores, nem uso dos dados da aba Serviços. A consulta respeita a pontuação ajustada e as faixas oficiais. Períodos fechados usam o retrato de fechamento, inclusive quando a equipe ou as faixas mudaram depois.

Administradores aprovados veem todos os resultados e cidades. Técnicos aprovados veem os IDs do próprio login no cadastro ativo da sua cidade, desde que o titular e a cidade também correspondam à origem. Não há correspondência aproximada de nomes. Para duplas, a premiação é a da equipe; o painel não infere um valor individual. O perfil Padrão não tem acesso.

A resposta de `consultar-gatilhos` omite a composição de instalador, auxiliar e deslocamento para todos os perfis. Permanecem a pontuação, a faixa e a premiação final. Essa restrição passa a valer com a publicação da função no projeto Indicadores; não requer SQL nem alteração no Sistema Claro.

## Ativação manual

São **dois projetos Supabase**. A conexão não usa o token de Supervisores ou RH.

| Projeto | SQL Editor | Edge Function |
| --- | --- | --- |
| Sistema Claro, **lsxjqzrhgznhopqyapoc** | `integrations/sistema-claro/supabase/migrations/20261203141748_read_indicadores_gatilhos.sql` | `read-indicadores-gatilhos` |
| Indicadores, **nfamnqywhtyoficaoyme** | `supabase/migrations/20261203141743_add_gatilhos_indicadores_vinculos.sql` | `consultar-gatilhos` |

1. Execute o SQL de cada linha da tabela no SQL Editor do projeto indicado. No Sistema Claro, a consulta depende das migrações já existentes de pontuação ajustada e fechamento mensal.
2. Em **Edge Functions → Secrets**, grave um novo `INDICADORES_GATILHOS_TOKEN` com o **mesmo valor nos dois projetos**. Gere um token próprio, por exemplo, com `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Não use o digest que aparece na lista de segredos, nem coloque o valor no frontend, no Git ou em mensagens.
3. **Somente no Indicadores**, grave também o segredo `SISTEMA_CLARO_GATILHOS_URL`: `https://lsxjqzrhgznhopqyapoc.supabase.co/functions/v1/read-indicadores-gatilhos`.
4. Em PowerShell, partindo do repositório dos Indicadores, publique cada função no seu destino. A conta da CLI precisa ter permissão para ambos os projetos; se forem contas diferentes, autentique com a conta apropriada antes de cada deploy.

```powershell
Set-Location 'C:\Users\Usuario\Desktop\Indicadores_sis'
npx --yes supabase@3.4.0 login
npx --yes supabase@3.4.0 functions deploy read-indicadores-gatilhos --remote=lsxjqzrhgznhopqyapoc --workdir '.\integrations\sistema-claro' --no-verify-jwt --use-api --yes
npx --yes supabase@3.4.0 functions deploy consultar-gatilhos --remote=nfamnqywhtyoficaoyme --workdir '.' --no-verify-jwt --use-api --yes
```

A primeira função valida o token da integração. A segunda valida a sessão e o perfil aprovado do usuário antes de consultar a origem. Ambas são somente de leitura; a gravação de vínculos usa uma operação separada, exclusiva de administradores.

## Importação e teste

Depois de abrir o painel com o código novo, entre como administrador e use **Gatilhos → Importar vínculos** com `dados_id_logins.xlsx`. Confira a prévia e salve. O arquivo não é armazenado; são gravados apenas ID, titular, login, cidade, supervisor e a referência do cadastro validado.

O arquivo aceita colunas comuns ou tabelas separadas por barras em uma coluna. O login do auxiliar não é usado. Registros com login candidato, login ausente ou cidade ausente ficam pendentes; uma linha pendente não substitui um vínculo existente. Para confirmar um candidato, envie os dados conferidos nas colunas **ID Gatilhos**, **Técnico titular**, **Login do titular**, **Cidade** e **Supervisor**.

Use uma conta de teste com perfil Técnico aprovado e vínculo validado. Como administrador, selecione **Todas as cidades** e procure pelo ID associado a essa conta. Depois, entre com a conta de teste e confirme que a visualização mostra apenas os resultados do próprio login e não oferece a ação de importar. Compare o **mesmo período** na origem e no painel. Um período aberto mostra premiação estimada, não confirmação de pagamento.

Para cadastrar um ID sem planilha, abra **Gatilhos** como administrador e clique em **Vincular** na linha do resultado. Confira o titular e o ID, procure pelo nome ou login no cadastro ativo da mesma cidade e selecione o titular correto. O vínculo salvo usa o login selecionado e busca o supervisor do cadastro. Vínculos já validados não são oferecidos para edição nessa ação.

Em **Configurações → Técnicos**, a coluna **ID Imperium** mostra a associação salva para o login e a cidade de cada técnico. A busca aceita o ID, e o detalhe mostra o titular no Sistema Claro e a situação do cadastro. Correções de vínculos já validados continuam sendo feitas pela importação de vínculos.

Testes locais: `npm test`, `supabase/tests/gatilhos_rls.sql` e `integrations/sistema-claro/supabase/tests/gatilhos_projection.sql`. Rode os dois arquivos de teste SQL somente em um PostgreSQL local, vazio e descartável.
