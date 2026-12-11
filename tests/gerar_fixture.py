"""Gera tests/fixtures/pacote.json com as funções do PRÓPRIO MAPI (plantao_app.py), com nomes e datas inventados.

    MAPI_DIR=/caminho/do/mapi5 python3 tests/gerar_fixture.py

A pessoa de teste é A0001 / lago-vento-pedra (a mesma do pacote de exemplo do HUB); a matrícula dela no "apoio_gestao" inventado é 52504 (HUB: A0052504).
Nomes, datas e matrículas são inventados: nada real. O conteúdo passa pelas mesmas funções da publicação (montar_conteudo + montar_pacote).
"""
import json
import os
import sys
from datetime import date, datetime, time

sys.path.insert(0, os.environ["MAPI_DIR"])
import hub  # noqa: E402
import plantao_app as pl  # noqa: E402

MAT_HUB, CHAVE = "A0052504", "lago-vento-pedra"
SAL = "sal-de-teste-qwertyuiopasdfgh"
PUB = datetime(2026, 12, 10, 15, 48, 20)
P = {"helena": "HELENA DE PRADO", "rafael": "RAFAEL SOUZA", "marina": "MARINA TELES", "caio": "CAIO BARBOSA", "joana": "JOANA RIBEIRO", "tiago": "TIAGO LEMOS",
     "paula": "PAULA NOGUEIRA", "bruno": "BRUNO CARVALHO"}


def pl_(d, quem):
    return {"data": d, "atividade": "INTEGRA", "nome": P[quem], "publicado_em": PUB}


def so_(d, quem, mat):
    return {"data": d, "atividade": "INTEGRA", "nome": P[quem], "matricula": mat}


def dados():
    D = date
    plantao = [pl_(D(2026, 12, 5), "caio"), pl_(D(2026, 12, 6), "caio"), pl_(D(2026, 12, 12), "marina"), pl_(D(2026, 12, 13), "marina"),
               pl_(D(2026, 12, 19), "rafael"), pl_(D(2026, 12, 20), "rafael"), pl_(D(2026, 12, 23), "joana"), pl_(D(2026, 12, 24), "joana"),
               pl_(D(2026, 12, 25), "tiago"), pl_(D(2026, 12, 26), "tiago"), pl_(D(2026, 12, 27), "tiago"), pl_(D(2026, 12, 30), "paula"),
               pl_(D(2026, 12, 31), "paula"), pl_(D(2027, 1, 1), "bruno"), pl_(D(2027, 1, 2), "helena"), pl_(D(2027, 1, 3), "helena")]
    # o "eu" do teste é a Marina (matrícula 52504); sobreaviso pela matrícula da linha
    sobre = [so_(D(2026, 12, 12), "helena", "61234"), so_(D(2026, 12, 13), "helena", "61234"), so_(D(2026, 12, 19), "marina", "52504"), so_(D(2026, 12, 20), "marina", "52504"),
             so_(D(2026, 12, 26), "bruno", "7123456"), so_(D(2026, 12, 27), "bruno", "7123456"), so_(D(2027, 1, 2), "caio", "345001"), so_(D(2027, 1, 3), "caio", "345001")]
    colabs = [{"nome": "Marina Teles", "atividade": "INTEGRA", "matricula": "52504"}, {"nome": "Helena de Prado", "atividade": "INTEGRA", "matricula": "61234"},
              {"nome": "Rafael Souza", "atividade": "INTEGRA", "matricula": "7123456"}, {"nome": "Caio Barbosa", "atividade": "INTEGRA", "matricula": "345001"},
              {"nome": "Joana Ribeiro", "atividade": "INTEGRA", "matricula": "345678"}, {"nome": "Joana Ribeiro", "atividade": "INTEGRA", "matricula": "345679"}]
    return {"plantao": plantao, "sobre": sobre, "janelas": [{"atividade": "INTEGRA", "hora_inicio": time(8, 0), "hora_fim": time(20, 0)}],
            "especiais": [{"data": D(2026, 12, 23), "nome": "BH Natal"}, {"data": D(2026, 12, 24), "nome": "Liberalidade"},
                          {"data": D(2026, 12, 30), "nome": "BH Ano Novo"}, {"data": D(2026, 12, 31), "nome": "Liberalidade"}], "colabs": colabs}


def main():
    import base64
    conteudo = pl.montar_conteudo(dados(), SAL, datetime(2026, 12, 11, 12, 0))
    salt = os.urandom(16)
    chave = hub.chave_do_codigo(CHAVE, salt)             # a mesma derivação do HUB (PBKDF2-SHA256, 600 mil voltas, chave normalizada)
    pessoa = {"matricula": MAT_HUB, "salt": salt, "chave": chave, "push_secret": None}
    pacote = pl.montar_pacote(conteudo, [pessoa])
    saida = {"hub": {"matricula": MAT_HUB, "chave": CHAVE, "salt": base64.b64encode(salt).decode(), "iter": hub.ITERACOES},
             "pacote": pacote, "esperado": json.loads(json.dumps(conteudo)), "eu": pl.hash_matricula(SAL, MAT_HUB)}
    with open(os.path.join(os.path.dirname(__file__), "fixtures", "pacote.json"), "w", encoding="utf-8") as f:
        json.dump(saida, f, ensure_ascii=False)
    print("fixture:", len(conteudo["plantao"]), "plantões;", len(conteudo["sobreaviso"]), "sobreavisos;", len(conteudo["pessoas"]), "pessoas")


if __name__ == "__main__":
    main()
