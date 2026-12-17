# Loja: catálogo da Remedin

## Fonte

Site oficial `https://remedincachaca.com.br/produtos`, coletado em 17/12/2026. O arquivo versionado é `catalog/remedin.json`: 10 rótulos e 19 SKUs. SKU, volume, preço de referência, teor alcoólico (38% v/v em todos), peso, dimensões e indisponibilidade vêm do próprio site. Descrições e etiquetas de aroma, sabor e harmonização são textos originais da Esquina.

| Rótulo            | Linha         | SKUs                                 | Situação na fonte |
| ----------------- | ------------- | ------------------------------------ | ----------------- |
| Prata             | Clássica      | REM-PRA-50, REM-PRA-200, REM-PRA-500 | disponível        |
| Ouro              | Premium       | REM-OUR-50, REM-OUR-200, REM-OUR-500 | disponível        |
| Jequitibá-Rosa    | Premium       | REM-JEQ-50, REM-JEQ-750              | disponível        |
| Amburana          | Premium       | REM-AMB-50, REM-AMB-750              | disponível        |
| Jatobá-do-Cerrado | Extra Premium | REM-JAT-50, REM-JAT-750              | esgotado          |
| Defumada          | Extra Premium | REM-DEF-50, REM-DEF-200, REM-DEF-750 | disponível        |
| Extra Premium     | Extra Premium | REM-EXP-750                          | disponível        |
| Orgânica Prata    | Orgânica      | REM-ORP-500                          | esgotado          |
| Orgânica Jatobá   | Orgânica      | REM-ORJ-500                          | esgotado          |
| Da Onça           | Raiz          | REM-ONC-600                          | disponível        |

## Divergências e pendências

- **REM-DEF-200:** a página lista o volume de 200 mL da Defumada sem preço nem peso. Fica sem preço de referência; a loja só aceita orçamento para ele.
- **Foto da Orgânica Jatobá:** a imagem está hospedada fora do domínio da Remedin (`cdn.abacus.ai`) e o coletor só baixa do domínio oficial. A ficha mostra "Foto em breve" e o painel marca "foto pendente". Pedir o arquivo à Remedin.
- **Peso e medidas:** são os informados pelo parceiro. Confirmar o peso da garrafa embalada antes de usar a tabela de frete.
- **Preços:** nenhum preço da loja foi definido. Os 18 preços de referência aguardam aprovação em **Loja → Aprovar preços**.

## Fotos

As 9 fotos autorizadas ficam em `../Fotos/loja/remedin/` (fora do repositório) e entram pelo pipeline de sempre (`scripts/photos.json`, `pnpm photos`), em AVIF e WebP, com recorte que mostra a garrafa inteira. Nenhuma imagem é carregada do site do parceiro em tempo de execução.

## Atualizar o catálogo

```sh
pnpm catalog:check                        # compara o site da Remedin com catalog/remedin.json e lista diferenças
pnpm catalog:check --photos ../Fotos/loja/remedin   # também baixa fotos novas (confere tipo e tamanho)
pnpm catalog:import catalog/remedin.json          # simula a importação e mostra o relatório
pnpm catalog:import catalog/remedin.json --apply  # grava
```

`catalog:check` só lê o domínio oficial, recusa redirecionamentos e limita tamanho e tempo de cada resposta. Ele não altera o JSON: a pessoa revisa as diferenças e edita o arquivo.

A importação nunca sobrescreve o que a equipe edita no painel (texto, preço da loja, estoque, publicação, ordem). Ela só atualiza a referência do parceiro: preço, disponibilidade, endereço e data de conferência. A foto entra só na criação do rótulo; depois disso, o relatório lista em `photosPending` os rótulos ainda sem foto, para a equipe associar no painel. Rótulos novos entram **ocultos**. Antes de gravar, `catalog:import` mostra o servidor e o banco de destino. Confira se é o banco certo.

Em um banco sem produtos da loja, o seed importa o catálogo uma vez (primeira implantação).
