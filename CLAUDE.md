# CO Plantão e Sobreaviso — guia para agentes e mantenedores

- **Repositório público**: nunca coloque dados reais, IP, nome de máquina, matrícula, segredo ou URL com assinatura. Fixtures e testes usam nomes, datas e matrículas inventados.
- **Versão única**: `APP_VERSION` (`app.js`), `VERSAO` (`cripto.js`), `VERSION` (`sw.js`) e os `?v=` do `index.html` andam juntos (o `tests/versao.test.js` confere). Mudou arquivo servido, suba a versão para o service worker trocar o cache.
- **Cripto**: AES-GCM + PBKDF2 do HUB (600 mil). Não reduza a força sem decisão do TI/Segurança. O app só **lê** a credencial do HUB (`co-hub-acesso`), nunca grava nela.
- **Nada aberto no aparelho**: só o pacote cifrado fica no cache (`co-plantao-dados`) e a preferência "Só eu" no localStorage. Sem IndexedDB nem sessionStorage com dado.
- **Matrícula**: o app nunca recebe matrícula, só o hash (`sha256("sal|dígitos sem letras e sem zeros à esquerda")`, 16 caracteres). `hashMatricula` (`plantao.js`) e `hash_matricula` (`plantao_app.py`, no MAPI) fazem a mesma conta: mudar um é mudar o outro (o teste compara com a fixture gerada pelo MAPI).
- **Regras em `plantao.js`** (funções puras, testadas em `tests/plantao.test.js`): "agora" em Brasília, janela do sobreaviso, blocos, "Sua escala". A tela (`app.js`) só desenha. A hora vem do aparelho, nunca do MAPI.
- **Modo MAPI** (`?mapi`): manda `co-plantao:pronto` ao pai e só aceita `co-plantao:dados` (com `eu`) de `window.parent`. Nunca aceite mensagem de outra origem/janela.
- **CSP** em `index.html`: `connect-src` só o Worker de `config.js` (endereço novo = mudar os dois); sem script inline e sem imagem de fora.
- **Apps vizinhos**: moram no mesmo endereço (wro1984.github.io). `protecao.js` e `sw.js` só mexem no escopo e nos caches `co-plantao-`; nunca desregistre service worker nem apague cache dos outros.
- `setInterval`/atualização para quando `document.hidden`.
- Testes: `npm test`. A fixture é gerada com as funções do MAPI: `MAPI_DIR=/caminho/do/mapi5 python3 tests/gerar_fixture.py`.
