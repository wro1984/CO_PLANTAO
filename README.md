# CO Plantão e Sobreaviso (homologação)

**Quem está de plantão e de sobreaviso agora**, a **agenda** e o **calendário**, no celular, aberto pelo **HUB** dos apps. Três telas: **Agora**
(a primeira), **Agenda** e **Calendário**.

## O que mostra

- **Agora**: quem está de plantão hoje (o plantão vale o dia todo), quem está de sobreaviso **agora** (dentro da janela do dia, hoje das 08:00 às 20:00)
  ou quem é o próximo, o que vem amanhã, "Sua próxima escala" e os próximos plantões. Dias especiais (BH, liberalidade) aparecem em destaque.
- **Agenda**: o próximo plantão dia a dia, as próximas escalas de sobreaviso e os plantões seguintes agrupados (uma pessoa por bloco: sábado e domingo, ou o Natal inteiro). **Só eu** filtra.
- **Calendário**: o mês com ponto laranja (plantão), roxo (sobreaviso) e rosa (dia especial); tocar no dia mostra quem está escalado. Filtros: Todos, Plantão, Sobreaviso e **Só eu**.

A hora "agora" é a do aparelho, no fuso de Brasília. Com mais de uma atividade, uma chave no alto troca de atividade.

## Como funciona

1. O MAPI lê o schema `apoio_gestao` (só leitura): plantão publicado, sobreavisos, horário do sobreaviso e dias especiais, e publica o `dados.json` **cifrado** no Worker da Cloudflare.
2. O arquivo é **público e cifrado**: a chave dos dados vai embrulhada para cada pessoa com o app no perfil do HUB. O app abre com a credencial que o HUB guardou no aparelho (sem chave própria).
3. A **matrícula nunca vai para o app**: só um hash dela, que o app compara com o de quem entrou pelo HUB para o "Só eu".
4. Sem internet, abre a última cópia **cifrada** guardada no aparelho (nenhum dado aberto fica gravado). A única coisa guardada é a escolha "Só eu".

No MAPI, o mesmo app abre num quadro em **modo MAPI** (`?mapi`): recebe os dados e o `eu` por `postMessage`, só da janela que o abriu. Quem vê o quê é gestão do MAPI/HUB.

## Versões

| Versão | O que mudou |
|---|---|
| 0.1.0 | Primeira versão de homologação: Agora, Agenda e Calendário, "Só eu", voltar ao HUB, modo MAPI |

## Desenvolvimento

```
npm test                                                    # node --test (regras, cripto, versão/CSP, modo MAPI)
MAPI_DIR=/caminho/do/mapi5 python3 tests/gerar_fixture.py   # recria a fixture com as funções do MAPI
```

Os dados da fixture e dos testes são **inventados** (o repositório é público).

## Publicação

GitHub Pages (`main`, raiz). Arquivos soltos na raiz. O endereço dos dados está em `config.js`; no Worker da Cloudflare, a pasta `plantao` precisa estar na variável `APPS`.
