# Próximos ajustes do tráfego e do mapa — Voo Livre

Anotado em 2026-12-27. Ideias apenas, nenhuma implementada ainda.
Prioridade sugerida: 1, 2, 3, 9 → 5, 6, 10.

## Tráfego

1. **Semáforos nos cruzamentos cheios** — hoje a prioridade é "quem chega
   primeiro"; o semáforo organiza o fluxo denso e dá uma pausa previsível
   para o jogador e para os pedestres.
2. **Usar as duas faixas da avenida** — hoje o carro só usa a faixa
   externa da mão direita; a avenida larga tem duas faixas por sentido e
   fica vazia.
3. **Troca de faixa antes de virar** — dá tempo do carro se posicionar,
   evita virada abrupta na última hora e parece direção real.
4. **Espaçamento de fila mais natural** — a fila hoje mantém distância
   rígida; variação por motorista/carro tira o aspecto de trem.
5. **Gerar carros fora da vista** — hoje spawna a 60–170 m do jogador;
   nascer atrás de prédio ou fora do campo de visão evita carro
   "aparecendo do nada".
6. **Densidade por tipo de rua** — rua local com pouco tráfego e avenida
   com mais; o mapa fica mais crível e concentra o custo onde se vê.
7. **Pedestre só atravessa na zebra e respeita sinal** — liga com os
   semáforos e evita pedestre parado no meio da pista quando o sinal está
   aberto para o carro.
8. **Buzina/som de motor** — feedback de trânsito: carro que freia,
   pássaro na frente, motor por perto dá vida sem custo visual.

## Mapa

9. **Semáforos e placas como props** — o mapa ganha leitura de trânsito
   de perto, casa com os carros que param na linha.
10. **Faixas de estacionamento e carros parados** — ocupa a borda da rua,
    dá obstáculo de pouso e reduz sensação de rua vazia.
11. **Ponto/linha de ônibus** — ônibus maior e mais lento no tráfego,
    ponto vira ponto de interesse e poleiro; variedade no fluxo.
12. **Rotatória quadrada com regra própria** — quem está no anel tem
    preferência; hoje o anel não tem regra de entrada/saída própria e
    pode travar.
13. **Sentido único em ruas locais** — ruas estreitas com mão única
    reduzem conflito, combinam com retorno e dão variedade ao mapa.
14. **Ruas com nome e minimapa com trânsito** — orientação e leitura de
    fluxo no minimapa; nomes ajudam a navegar e a lembrar lugares.
