# Referências e modelos originais

GLBs originais do Hunyuan3D, modelos rigados do afk.ai (em `afk/`) e
imagens de referência/preview do Voo Livre.
Estão em base64 (`.b64`, ou `.gz.b64` quando gzip+base64) porque o envio
pela integração do Muse só aceita arquivos de texto UTF-8; o conteúdo
restaurado é idêntico ao original.

Para restaurar os arquivos originais nesta pasta:

```sh
python3 restaurar.py
```

Isso decodifica cada `.b64`/`.gz.b64` para o arquivo original ao lado dele.
`MANIFESTO.json` traz tamanho e sha256 de cada original para conferência.
