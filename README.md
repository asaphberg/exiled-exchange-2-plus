# ![Perfect Jewelers Orb](./renderer/public/images/jeweler.png) Exiled Exchange 2 Plus

Price checker e assistente de build para **Path of Exile 2**, baseado no
[Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2) (que por sua vez é
um fork do [Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade)).

> Este produto não é afiliado nem endossado pela Grinding Gear Games de forma alguma.
> *This product isn't affiliated with or endorsed by Grinding Gear Games in any way.*

## O que tem de novo

- **Janela no segundo monitor** em vez de overlay: ao conferir um item (Ctrl + D), a
  janela aparece no outro monitor, mesmo minimizada.
- **Mercado mais claro**: preço médio e mediana, valor em outras moedas, anúncios
  reais do trade com a imagem e o tooltip do item, margem em % para mostrar itens
  mais baratos e mais caros, e afixos vazios (empty prefix/suffix).
- **Só a liga atual** (sem Standard, Hardcore, SSF ou ligas privadas).
- **Aba Exchange Rates**: cotação entre moedas, com ícones e variação de 7 dias.
- **Aba Build**: compara seu personagem com um guia (arquivo "Download Build File"
  da Mobalytics ou código do Path of Building): habilidades, suportes, nível das
  gemas, itens, resistências e árvore passiva.
- **Aba AI Analysis**: uma IA (OpenAI ou Claude, com a sua chave) lê seu
  personagem, o guia e o texto do autor do guia, e devolve uma lista priorizada do
  que mudar, com opções de compra no trade em três faixas de preço.

## Instalação

1. Baixe o instalador `Exiled-Exchange-2-Plus-Setup-<versão>.exe` em
   [Releases](https://github.com/asaphberg/exiled-exchange-2-plus/releases).
2. Ao abrir, o Windows pode mostrar **"O Windows protegeu o computador"**, porque o
   instalador não é assinado. Clique em **Mais informações → Executar assim mesmo**.
3. Abra o Path of Exile 2 e o app; confira um item com **Ctrl + D**.

## Requisitos de cada parte

| Recurso | Precisa de |
|---|---|
| Price check, mercado, Exchange Rates | só o app |
| Aba Build (seu personagem) | [Path of Building Community (PoE2)](https://pathofbuilding.community/) instalado. No PoB: Import/Export Build → entrar com a conta do PoE → escolher o personagem → importar. O app pega os dados sozinho. |
| Aba AI Analysis | uma chave de API da [OpenAI](https://platform.openai.com/) ou da [Anthropic (Claude)](https://console.anthropic.com/). A chave fica criptografada pelo Windows no seu PC e só é usada para chamar o provedor. |
| Botão "Gerar" (ler a página do guia pelo link) | Python 3 com [crawl4ai](https://github.com/unclecode/crawl4ai): `pip install -U crawl4ai` e depois `crawl4ai-setup`. Sem isso, dá para abrir um arquivo `.md` já salvo. |

## Créditos e licença

- [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2), de Kvan7 e colaboradores.
- [Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade), de Alexander Drozdov (SnosMe).
- [Path of Building Community](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2)
  (dados de gemas e da árvore passiva).
- [crawl4ai](https://github.com/unclecode/crawl4ai) (leitura das páginas de guia).

Licença MIT, a mesma do projeto original: veja [LICENSE](./LICENSE).

## Desenvolvimento

Veja [DEVELOPING.md](./DEVELOPING.md).
