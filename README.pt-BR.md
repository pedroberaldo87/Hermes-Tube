# HermesTube

<div align="center">

# Retome o seu feed.

Lembra daquele canal que você curtia e parou de aparecer no seu feed?<br>E de tudo aquilo que você nunca pediu e continua chegando?

**O HermesTube traz as suas inscrições para dentro do Hermes, e você decide o que aparece.**

[English](README.md) · **Português**

[![GitHub stars](https://img.shields.io/github/stars/pedroberaldo87/Hermes-Tube?style=for-the-badge&logo=github)](https://github.com/pedroberaldo87/Hermes-Tube/stargazers)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg?style=for-the-badge)](LICENSE)
![Hermes Agent ≥ 0.23.1](https://img.shields.io/badge/Hermes%20Agent-%E2%89%A5%200.23.1-blueviolet?style=for-the-badge)
![Chrome 120+, Manifest V3](https://img.shields.io/badge/Chrome-120%2B%20%C2%B7%20Manifest%20V3-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)

[Funcionalidades](#funcionalidades) · [Instalação](#instalação) · [Uso](#uso) · [Privacidade](#privacidade-e-divulgação) · [Como funciona](#como-funciona)

**Se o HermesTube for útil para você, uma estrela neste repositório ajuda outras pessoas a encontrá-lo.**

</div>

![Imagem de capa do HermesTube com o nome do projeto](assets/hermes-tube.jpg)

### O que o HermesTube faz

<table>
<tr>
<td valign="top">
<ul>
<li><b>Pastas, abas e playlists completas</b></li>
<li><b>Aba curada sobre qualquer assunto</b></li>
<li><b>O Hermes organiza todas as suas inscrições</b></li>
<li><b>Assista no Hermes ou no navegador</b></li>
</ul>
</td>
<td valign="top">
<ul>
<li><b>Faxina dos canais que pararam</b></li>
<li><b>Integração total com o Hermes e o Telegram</b></li>
<li><b>Tudo espelhado no seu navegador</b></li>
<li><b>Os dados são seus e locais</b></li>
</ul>
</td>
</tr>
</table>

**E tudo roda na sua máquina.**

![A seção Subscriptions do HermesTube no Hermes Desktop com dados de exemplo: a barra de abas no alto, a aba de todos os vídeos novos selecionada e uma grade de vídeos novos, cada cartão com uma linha dizendo por que está ali](docs/screenshots/home.png)

<p align="center"><sub>O que saiu nos seus canais, nas suas próprias abas.</sub></p>

## Sobre

| O HermesTube faz | O HermesTube não faz |
|:---|:---|
| Acrescenta uma página ao Hermes Desktop, ferramentas para o agente, o comando `/tube` e rotinas opcionais | Não cancela inscrições sozinho: a IA, as ferramentas e as rotinas só montam listas |
| Mexe na sua conta do YouTube só por uma extensão do Chrome que você carrega | Não usa nuvem, conta, chave de API própria nem telemetria |
| Funciona em inglês e em português do Brasil | Não baixa vídeos |
| Ajuda mais quem já usa o Hermes com um modelo configurado | Não usa a Chrome Web Store: o plugin traz a extensão |

> [!WARNING]
> O HermesTube não usa a API oficial do YouTube. Os Termos de Serviço do YouTube podem não permitir esse tipo de acesso automatizado: use por sua conta e risco.

> [!NOTE]
> **Experimental:** a Faxina, o Telegram, as rotinas, os cartões de vídeo no chat e a barra no youtube.com só rodaram por inteiro numa conta real. [O que rodou](#funcionalidades)

## Funcionalidades

<table>
<tr>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/organize-suggestions.png" alt="O diálogo Organize with Hermes com dados de exemplo: sugestões de pasta agrupadas por pasta, cada grupo com os botões Reject group e Accept group, e um botão Accept all; nada muda até você aceitar" width="100%">
</p>
<h3>O Hermes organiza as suas inscrições</h3>
<p>O Hermes sugere pastas. Você aprova.</p>
<ul><li>Aceite ou rejeite por grupo</li><li>Pastas aninhadas e pastas favoritas</li></ul>
<p><kbd>Desktop</kbd> <kbd>IA</kbd></p>
</td>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/topic-tab-building.png" alt="O diálogo de nova aba por assunto enquanto a aba é montada, com dados de exemplo: a lista de etapas (expandir o assunto, buscar no YouTube, selecionar com IA, montar a prévia) e espaços vazios para a prévia" width="100%">
</p>
<h3>Abas por assunto, num clique</h3>
<p>Digite um assunto. O Hermes monta a aba.</p>
<ul><li>Diz por que cada vídeo está na aba</li><li>Filtros: Shorts, não vistos, duração</li></ul>
<p><kbd>Desktop</kbd> <kbd>IA</kbd></p>
</td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/manage.png" alt="A tabela Manage com vários canais selecionados e a barra de ações em lote" width="100%">
</p>
<h3>Manage, com desfazer</h3>
<p>Todos os canais numa tabela, com ações em lote.</p>
<ul><li>Último vídeo, ritmo, fatia de Shorts</li><li>Desfazer, histórico e backup</li></ul>
<p><kbd>Desktop</kbd></p>
</td>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/watching-tab.png" alt="Um vídeo tocando na seção Watch do HermesTube, no player embutido do próprio Hermes, com o título e o canal embaixo" width="100%">
</p>
<h3>Assista no Hermes ou no navegador</h3>
<p>Os vídeos tocam dentro do Hermes, no player dele.</p>
<ul><li>Visto, depois, arquivar, não é pra mim</li><li>⌘/Ctrl-clique abre no YouTube</li></ul>
<p><kbd>Desktop</kbd></p>
</td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/cleanup.png" alt="A seção Cleanup com dados de exemplo: canais agrupados pelo motivo (Not watched, Off your profile), dois deles marcados, o botão Review cancellation (2) e a lista Ex-subscriptions vazia" width="100%">
</p>
<h3>Largue os canais que pararam</h3>
<p>O Hermes lista e diz por quê. Você decide.</p>
<ul><li>Nada é cancelado antes do Run now</li><li>Reinscrição possível por 30 dias</li></ul>
<p><kbd>Desktop</kbd> <kbd>IA</kbd> <kbd>Extensão</kbd></p>
</td>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/playlists.png" alt="A aba Playlists do HermesTube com dados de exemplo: uma playlist, Weekend watchlist, com a capa e uma linha dizendo que ela fica no HermesTube neste computador, não na sua conta do YouTube" width="100%">
</p>
<h3>As suas próprias playlists</h3>
<p>Guarde vídeos nas suas próprias playlists.</p>
<ul><li>Tocar tudo, renomear, apagar</li><li>Ficam no seu computador, não no YouTube</li></ul>
<p><kbd>Desktop</kbd></p>
</td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/folder-pane.png" alt="O painel de pastas ao lado do Hermes Desktop com pastas, canais e contagem de vídeos novos" height="300">
<img src="docs/screenshots/youtube-sidebar.png" alt="A seção do HermesTube no menu lateral do YouTube, acima de Inscrições, com pastas e contagem de vídeos novos" height="300">
</p>
<h3>Espelhado no seu navegador</h3>
<p>As suas pastas, no Hermes e no youtube.com.</p>
<ul><li>Edite as pastas pela barra, com Desfazer</li><li>Um cartão no canal para seguir ou guardar</li></ul>
<p><kbd>Desktop</kbd> <kbd>Extensão</kbd> <kbd>Desde a 0.2.1</kbd></p>
</td>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/telegram-favorite.png" alt="Um alerta de favoritos no Telegram com dados de exemplo: a capa do vídeo, o canal, o título e o link" width="100%">
</p>
<h3>Nunca perca o que você curte</h3>
<p>Integração total com o Hermes, inclusive no Telegram.</p>
<ul><li>Cinco rotinas; quatro sem modelo</li><li>Vídeos novos dos favoritos, com capa</li></ul>
<p><kbd>Telegram</kbd></p>
</td>
</tr>
</table>

<details>
<summary><b>Lista completa, mais telas e o que foi testado</b></summary>

**Mais telas**


![O diálogo de nova aba por assunto mostrando a prévia: os vídeos que ficaram, por que cada um serve e os canais por trás deles](docs/screenshots/theme-tab-preview.png)


**Todas as funcionalidades**

- Uma seção Subscriptions com abas prontas (All new, Favorites, Watch later) e abas que você cria: Category (pastas e tags), Channels, Topic ou Mixed.
- Filtros por aba: esconder Shorts, só não vistos, vídeos por canal, duração.
- Uma linha em cada vídeo dizendo por que ele está na aba (pasta, tag, canal ou assunto).
- Marcar como visto, guardar para depois, arquivar, "não é para mim".
- Painel de pastas aninhadas com contagem de vídeos novos, um contador na barra de status e comandos na paleta.
- Pastas favoritas, além dos canais favoritos, e a visão Only favorites no painel de pastas e na barra do youtube.com.
- Tabela Manage (pasta, tags, último vídeo, ritmo, parcela de Shorts, o que você assistiu, relação) com ações em lote. Cada mudança mostra um botão Desfazer por alguns segundos.
- Histórico das mudanças em canais e pastas, com Desfazer, e um backup que você exporta e importa (More actions, em Manage: History, Export backup, Import backup…).
- Seguir um canal sem se inscrever: cole o link de um canal, o link de um vídeo ou um @handle.
- Organizar com o Hermes: sugestões de pasta e tag do seu modelo no Hermes, aceitas ou recusadas por grupo.
- Faxina com aprovação (parados, não assistidos, fora do seu perfil, marcados por você) e Ex-inscrições com Reinscrever por 30 dias.
- Abas por assunto montadas pelo seu modelo no Hermes a partir dos resultados de busca do YouTube.
- Os vídeos tocam na seção Watch, no player embutido do próprio Hermes, com o consentimento de embeds do app.
- Playlists: Add to playlist em qualquer cartão de vídeo ou no player, e uma aba Playlists com Play all, renomear e apagar. Ficam no banco do plugin; nada é gravado na sua conta do YouTube.
- Nove ferramentas do agente, cartões de vídeo no chat do Desktop e `/tube` com botões no Telegram.
- Cinco rotinas no agendador do próprio Hermes; quatro delas não usam modelo.
- Dados de demonstração: 40 canais públicos em 6 pastas, sem mexer na sua conta.
- Extensão do Chrome: sincroniza as inscrições, registra o que você assiste, põe uma barra no youtube.com e faz os cancelamentos aprovados.
- A barra do youtube.com fica no menu do YouTube, presa à direita ou escondida, recolhe e abre com um atalho de teclado. Você escolhe o lugar na própria barra, no popup da extensão ou no Hermes, em In the browser.
- Modo Edit na barra: mudar a ordem das pastas, mover canais e marcar favoritos, com Desfazer.
- Um cartão nas páginas de canal para seguir o canal no HermesTube, marcar como favorito ou pôr numa pasta; nas páginas de vídeo, também Watch later e Add to playlist.
- O Hermes avisa quando o navegador usa arquivos da extensão diferentes dos que acompanham o plugin, mesmo que o número da versão seja igual.
- Inglês e português do Brasil no `/tube`, nas rotinas, na extensão e nos nomes que a IA escreve. As páginas do Desktop seguem o app e hoje ficam em inglês.

**Na 0.2.2**

- Um navegador em outro computador da mesma rede local: ligue **Another computer** na tela de pareamento, baixe a extensão como zip e pareie com o endereço e o código que o Hermes mostra. O Hermes lista primeiro o endereço que este computador usa na rede, e os outros embaixo. Desligado por padrão.
- Toda requisição da extensão vai assinada, com o corpo e a resposta cifrados (um canal selado); o token chega ao navegador cifrado no pareamento. O seu pareamento de uma versão anterior continua valendo.
- Sem blueprints de automação: os jobs que você criou com eles ficam no cron do Hermes até você removê-los, e o `tube_status` lista esses jobs.
- A limpeza do cache (jobs de IA terminados, buscas vencidas, prévias não salvas) roda para todo mundo, uma vez por dia.

**Reforço de segurança na 0.2.1**

- A faxina só é aprovada no Hermes Desktop ou no `/tube cleanup` da CLI local do Hermes. No Telegram e nos outros apps de chat, o `/tube cleanup` só lista.
- A extensão não registra nada antes do pareamento e guarda o token onde o youtube.com não lê.
- Uma manutenção diária apaga jobs, buscas, prévias e histórico antigos.
- Os nomes das rotinas estão em inglês (`hermes-tube-morning-digest` e as outras). Os jobs da 0.1.0 são renomeados na primeira vez que o `/tube routines` roda.

**O que rodou de ponta a ponta**

- **0.2.2, no Google Chrome 158, no macOS, numa conta real do YouTube conectada, com o plugin instalado do zero pelo Install from Git do Hermes Desktop:**
  - No mesmo Mac: a pasta arrastada para a página de extensões; a extensão se conectou sozinha pelo convite, leu 882 canais e mostrou a barra no menu do YouTube.
  - Num segundo Mac da mesma rede local: **Another computer** ligado, o zip salvo com **Download the extension (.zip)**, a pasta carregada e o pareamento pelo primeiro endereço que o Hermes listou e pelo código; então os mesmos 882 canais lidos nesse navegador e a barra no youtube.com.
  - Nos dois: depois que o Hermes reiniciou, a extensão se reconectou sozinha assim que a página do HermesTube estava aberta no Desktop; remover a extensão desconectou o aparelho no Hermes.
  - O próprio cliente da extensão também mandou 70 pedidos selados com corpo e 8 em paralelo.
  - Não rodou na 0.2.2: um segundo computador com Windows ou Linux.
- **0.2.1, no Google Chrome 158, no macOS, numa conta real do YouTube com a interface em português do Brasil:** a instalação do plugin a partir do repositório com o Hermes aberto; o Set up the extension, depois do qual a extensão se conectou sozinha com o convite da pasta, em menos de 10 segundos, sem código para digitar; nada registrado antes disso, e depois a leitura das inscrições sem nenhum clique (879 canais, ainda sem comparar com a contagem que o YouTube mostra); uma lista da faxina, e depois o cancelamento de um canal e a reinscrição nele pela extensão, cada um liberado com o Run now; a barra no menu do YouTube, mostrando um canal como inscrito; e uma atualização com o mesmo número de versão e outros arquivos: o Hermes viu que a pasta tinha arquivos mais antigos, ofereceu **Update the files** e, depois do **Recarregar** no cartão do HermesTube, o navegador informou os arquivos novos.
- **Versões anteriores, no Chrome de verdade, no macOS, numa conta do YouTube com a interface em português do Brasil:** a leitura das inscrições (de uma a três na 0.1.0, 877 na 0.2.0); o cancelamento e a reinscrição pela extensão com uma a três inscrições (0.1.0 e 0.2.0); e, na 0.2.0, a barra nos três lugares, recolher a barra, o atalho de teclado, o modo Edit com mudança de ordem e Desfazer, os favoritos e o Only favorites, o cartão do canal (seguir, favoritar, mover, pasta nova), o History com o desfazer de uma mudança feita no navegador e o Export backup.
- **Numa conversa real do Telegram, na 0.1.0:** `/tube` status e abas, a triagem com os botões, a faxina com a lista vazia, a instalação das rotinas e a mensagem do resumo da manhã.
- **Ainda sem rodar num computador de verdade na 0.2.1, cobertos por testes automáticos:** as outras partes da barra (o atalho, o modo Edit, os favoritos, o cartão do canal), um ajuste mudado no Hermes aparecendo na barra e o `/tube` no Telegram.
- **Ainda sem rodar num app de verdade:** o Import backup, arrastar e soltar na barra, digitar o nome de uma pasta com um editor de métodos de entrada (IME), o botão de escolher a pasta na página de atualização no Chrome, a atualização no Edge, Brave, Vivaldi, Opera e Arc, o Linux com tela e o Windows.
- **Feitos e cobertos por testes automáticos, mas também ainda sem rodar de ponta a ponta:** as mensagens das outras quatro rotinas, o `/tube assunto` no Telegram, os cartões de vídeo no chat do Desktop, adicionar um canal pelo link e outros idiomas da interface do YouTube.
- Trate todos como experimentais.

Os nomes das telas e dos botões ficam em inglês aqui porque as imagens e o guia de instalação usam a interface em inglês. O texto em português das páginas vai junto com o plugin e só aparece se o Hermes Desktop rodar em português; hoje ele não tem essa opção.

</details>

## Instalação

| Você precisa de | Observação |
|:---|:---|
| **Hermes Agent 0.23.1** ou mais novo | com o Hermes Desktop |
| **Um modelo** configurado no Hermes | só para os recursos de IA |
| **Um navegador Chromium** com a conta do YouTube aberta | Chrome 120 ou mais novo, Edge, Brave, Vivaldi, Opera, Arc |
| **macOS ou Linux** | Windows: procuramos quem teste |
| **Um computador, ou dois na mesma rede local** | o navegador com a extensão no computador onde o Hermes roda, ou em outro da mesma rede local (**Another computer** na tela de pareamento) |
| **git** | a instalação clona o repositório |

1. **Instale o plugin.**

   ```bash
   hermes plugins install pedroberaldo87/Hermes-Tube/plugin --enable
   ```

   O Hermes avisa que é uma "custom (unreviewed) source": é o esperado para um plugin instalado de um repositório. No Hermes Desktop, Plugins > Install from Git faz o mesmo, sem reiniciar.

2. **Abra o HermesTube** na barra lateral: carregue a demonstração, cole um canal ou escolha Connect the browser extension.

3. **Instale a extensão.** Ela não vem da Chrome Web Store: o plugin traz a extensão. Clique em **Set up the extension**. O Hermes põe uma pasta `HermesTube Extension` na sua pasta pessoal e abre a página de extensões do navegador. Ligue o Modo do desenvolvedor e arraste a pasta para a página.

4. **Ela se conecta sozinha** com um convite de uso único que vem na pasta e depois lê as suas inscrições. Se pedir um código, abra **Connect another way** no Hermes.

5. **Navegador em outro computador?** Na tela de pareamento, ligue **Another computer** e clique em **Download the extension (.zip)**. Nesse computador, descompacte e carregue a pasta do mesmo jeito; depois, na extensão, abra **Conectar de outro jeito** e digite o endereço, a porta e o código que o Hermes mostra. O Hermes mostra primeiro o endereço que este computador usa na rede dele; se esse não conectar, tente os outros listados abaixo.

<p align="center">
<img src="docs/screenshots/connect-pairing.png" alt="A tela de conexão do HermesTube com dados de exemplo: os passos do Set up the extension, a espera pela extensão se conectar sozinha e os três passos (carregar a extensão no Chrome, ler as suas inscrições, pronto)" width="620">
</p>

**Atualizações.** Quando sai uma versão nova, o Hermes mostra um aviso no alto de Subscriptions. Vindo da 0.1, clique em **Update the extension** no aviso e depois em **Recarregar** no cartão do HermesTube no navegador. Da 0.2.1 em diante, o popup da extensão e a barra dela no YouTube também mostram **Update**: clique nele, solte a pasta `HermesTube Extension` na página que abre (ou escolha a pasta pelo botão) e clique em **Salvar alterações** quando o Chrome pedir. O Chrome pede a cada atualização; deixe o Modo do desenvolvedor ligado.

- O guia completo, com solução de problemas e como remover tudo, está em [docs/user/install.md](docs/user/install.md) (em inglês).
- Para remover o plugin: `hermes plugins remove hermes-tube` (remova antes as rotinas, se tiver instalado).

<details>
<summary><b>Se algo der errado, requisitos em detalhe e como gerar a extensão</b></summary>

**Os passos por inteiro**

- No HermesTube, escolha "Connect the browser extension", escolha o navegador se o Hermes achar mais de um e clique em **Set up the extension**.
  - O plugin já traz a extensão pronta; o Hermes copia a extensão, com um convite de uso único, para uma pasta `HermesTube Extension` na sua pasta pessoal e abre a página de extensões desse navegador e a pasta.
  - Na página Extensões, ative o Modo do desenvolvedor e arraste a pasta para a página (ou escolha Load unpacked e selecione a pasta).
  - A tela sempre mostra esses passos, o endereço e o caminho da pasta com botões de copiar; se travar, **Ask Hermes to help** abre uma conversa com um pedido pronto, que você lê e envia.
- A extensão se conecta sozinha com o convite (uso único, 30 minutos). Se ela pedir um código, abra **Connect another way** no Hermes: um código de 6 dígitos (5 minutos, uso único) para digitar na extensão.
- Para atualizar da 0.2.1 em diante, clique em **Update** na extensão. Solte a pasta `HermesTube Extension` na página que abre, ou escolha a pasta pelo botão (numa pasta que o Hermes escreveu, a página mostra onde ela está). Depois clique em **Salvar alterações**; o Chrome pede a cada atualização.
- O outro jeito, e o que vale para quem vem da 0.1: o botão do aviso do Hermes (**Update the extension** ou **Update another way**) regrava a pasta; depois clique em Recarregar no cartão do HermesTube em `chrome://extensions`.
- Se você está atualizando da 0.1, reinicie o Hermes uma vez ([como atualizar](docs/user/install.md#updating), em inglês).

**Se algo não aparecer**

- Quando a entrada no catálogo estiver no ar, `hermes plugins install hermes-tube` também funciona no macOS e no Linux (até lá ele diz que o plugin não está no catálogo).
- Sem o `--enable`, responda "sim" ao "Enable now?" ou ligue o plugin no Hermes Desktop em Capabilities → Plugins.
- Se o HermesTube não aparecer na barra lateral do Desktop, abra Capabilities → Plugins e ligue a chave Desktop da linha do HermesTube.
- Se as ferramentas ou o `/tube` não aparecerem, reinicie o gateway: `hermes gateway restart`.
- Se a extensão disser que o Hermes está fechado depois de um reinício, abra a página do HermesTube no Desktop: o servidor do plugin volta e a extensão se reconecta sozinha.
- "The plugin isn't on in …" (no painel lateral ou na tela principal) quer dizer que o Desktop está num perfil sem o plugin: volte ao perfil onde instalou, ou ligue o plugin em Capabilities → Plugins.
- "HermesTube is not installed on the Hermes this window is connected to" quer dizer que esse Hermes não tem o plugin: instale nele, ou troque a conexão.
- Se todo pedido ao YouTube falha com "non-public address", o seu sistema responde os nomes do YouTube com endereços em `198.18.0.0/15`, que o plugin recusa por padrão. Ponha `security.fake_ip_ranges: [198.18.0.0/15]` no `config.yaml` do perfil.
- Depois de uma atualização, uma tela aberta do HermesTube pode dizer "HermesTube was updated. To use the new version, open the command palette and run “Reload desktop plugins”." Faça isso.

**Requisitos em detalhe**

- Hermes Agent 0.23.1 ou mais novo, com o Hermes Desktop para as páginas.
  - `hermes --version` mostra a sua versão; a [documentação do Hermes](https://hermes-agent.nousresearch.com/docs) (em inglês) explica como instalar ou atualizar.
- Um modelo de IA configurado no Hermes para os recursos de IA (organizar, motivos da faxina, abas por assunto, a rotina de resumo por pasta).
  - O resto funciona sem modelo.
- Para a extensão: um navegador Chromium com a conta do YouTube aberta — Chrome 120 ou mais novo, Edge, Brave, Chromium, Vivaldi, Opera ou (no macOS) Arc.
  - O teste do dia a dia é no Chrome, no macOS; o guia de instalação diz o que já foi experimentado em cada sistema. A atualização pela própria extensão só rodou no Chrome, no macOS.
- Sistemas: macOS (uso diário) e Linux (rodado num contêiner Debian, também sem tela).
  - O Windows, com o Hermes dentro do WSL 2 (o jeito comum) ou instalado direto, só foi conferido por testes automáticos e por um contêiner Linux que imita o WSL: ainda não rodou num Windows de verdade.
  - Procuramos quem teste no Windows: se você rodar no Windows, abra uma issue dizendo o que funcionou e o que quebrou.
  - Pull requests são bem-vindos.
  - O guia de instalação tem os detalhes, inclusive o que fazer quando o navegador no Windows não alcança o Hermes dentro do WSL.
- git (a instalação clona o repositório).
  - Num Linux mínimo, o instalador do Hermes também precisa do `libatomic1`.
  - Node.js 22 ou mais novo só se você mesmo gerar a extensão.

**Gerar a extensão você mesmo**

```bash
git clone https://github.com/pedroberaldo87/Hermes-Tube
cd Hermes-Tube
npm ci
EXT_DIST_DIR=extension/dist npm run build:ext
```

- No navegador, abra a página de extensões (`chrome://extensions`, `edge://extensions`, …), ligue o Developer mode, escolha Load unpacked e selecione a pasta `extension/dist`.

</details>

## Configuração

- Os ajustes ficam no Hermes, por perfil: Capabilities → Plugins, engrenagem na linha do HermesTube.
- Eles estão declarados em `plugin/plugin.yaml`.

<details>
<summary><b>Os cinco ajustes e os seus padrões</b></summary>

| Ajuste | Padrão | O que faz |
|---|---|---|
| RSS refresh interval (minutes) | 30 | tempo mínimo entre as buscas automáticas de vídeos novos (5 ou mais) |
| Language | `auto` | `en`, `pt-BR` ou `auto`; `auto` segue o app nas páginas e o idioma de exibição do Hermes (`display.language`) no `/tube`, nas ferramentas e nas rotinas, com inglês quando não há informação |
| Keep ex-subscriptions (days) | 30 | por quanto tempo os canais cancelados ficam em Ex-inscrições |
| Topic tabs refresh (days) | 7 | gravado em cada aba por assunto nova; esta versão não atualiza as abas por assunto sozinha |
| Mascot announces favorites | ligado | o mascote mostra um aviso curto quando um canal favorito publica um vídeo novo |

- Os recursos de IA rodam numa tarefa própria do plugin, que aparece em Settings → Models como "YouTube curator"; assim dá para usar nela um modelo diferente do chat.
- O plugin não precisa de chave de API nem de variável de ambiente.

</details>

## Uso

| Onde | Experimente |
|:---|:---|
| **Hermes Desktop** | Abra o HermesTube na barra lateral e clique num vídeo para assistir |
| **Chat** | "O que saiu hoje no YouTube?" · "Monta uma aba sobre café espresso em casa" |
| **Telegram** | `/tube` · `/tube triage` · `/tube cleanup`<br>`/tube topic <assunto>` · `/tube routines` |
| **youtube.com** | As suas pastas numa barra do HermesTube, e um cartão em cada página de canal |

**Guias (em inglês):** [instalação](docs/user/install.md) · [a barra, o History e o backup](docs/user/browser.md) · [Telegram](docs/user/telegram.md)

<details>
<summary><b>O uso, por inteiro</b></summary>

**Desktop**

- O HermesTube na barra lateral abre a página do HermesTube na seção Subscriptions.
- Manage e Cleanup são seções da mesma página do HermesTube, e o painel Subscriptions mostra a sua árvore de pastas.
- Clique num vídeo para assistir na seção Watch, ou use ⌘/Ctrl-clique para abrir no YouTube.

**Chat**

- Pergunte "o que saiu hoje no YouTube?", "por que não vejo mais o canal X?" ou "monta uma aba sobre café espresso em casa".
- O Hermes usa as nove ferramentas `tube_*` do plugin.
- Elas nunca aprovam um cancelamento.

**`/tube`**

- Um resumo em qualquer chat.
- No Telegram (ou em outra plataforma de mensagens do Hermes com botões): `/tube triage`, `/tube cleanup`, `/tube topic <assunto>`, `/tube routines` (os subcomandos em português, como `/tube faxina`, também funcionam).
- No Telegram, o `/tube cleanup` só lista os candidatos. Aprove na Cleanup do Hermes Desktop, ou com o `/tube cleanup` na CLI local do Hermes.
- Use numa conversa direta com o seu bot, não num grupo.
- Veja [docs/user/telegram.md](docs/user/telegram.md).

**Rotinas**

- Cinco rotinas agendadas (resumo da manhã, favoritos, resumo por pasta, lista mensal da faxina, canais novos sem pasta), instaladas pelo Telegram com uma confirmação, mais uma manutenção diária que não usa modelo.
- No `hermes cron list` elas se chamam `hermes-tube-morning-digest`, `-favorites-alert`, `-folder-digest`, `-cleanup-monthly`, `-new-without-folder` e `-maintenance`.
- No Telegram, cada vídeo novo dos favoritos chega como uma mensagem com a capa do vídeo, o canal, o título e o link (testado no Telegram; as outras plataformas ficam com a entrega comum do cron).
- As rotinas nunca falam dos canais do modo demonstração.

**Extensão**

- Sincroniza as inscrições no pareamento, a cada 6 horas e no Sync now; registra os vídeos que você assiste, a partir do pareamento; põe uma barra do HermesTube no YouTube, onde você também organiza pastas e canais; faz os cancelamentos que você aprovou depois de um clique em Run now (Executar agora) no popup dela (até 100 itens, por 2 horas), um por vez, numa aba visível, com um botão Stop.
- Como usar a barra, o History e o backup: [docs/user/browser.md](docs/user/browser.md) (em inglês).

</details>

## Privacidade e divulgação

| O quê | Em resumo |
|:---|:---|
| **A sua biblioteca** | Um banco SQLite no seu perfil do Hermes |
| **O que o plugin lê** | Páginas públicas do `www.youtube.com`, sem login |
| **O que a IA envia** | Nomes de canais, títulos de vídeos e nomes de pastas, ao seu modelo no Hermes |
| **A extensão** | Só fala com o plugin do seu Hermes, no navegador com a sua conta aberta |
| **Telemetria** | Nenhuma: sem analytics, sem servidor nosso |

- Cada ação, com o arquivo por trás: [Disclosure no plugin/README.md](plugin/README.md#disclosure) (em inglês).

<details>
<summary><b>A lista completa</b></summary>

- O plugin lê só páginas públicas de `www.youtube.com` (e, para a capa dos favoritos, imagens de `i.ytimg.com`), sem login: os feeds RSS dos canais, as páginas dos canais, as playlists de envios e de Shorts de cada canal, as páginas `/shorts/<id>` e `/watch` para saber a duração de cada vídeo recente e se ele é um Short, e a página de busca para as abas por assunto.
  - As páginas do Desktop carregam as miniaturas de `i.ytimg.com` e os avatares dos canais dos endereços que o YouTube informa.
- Seus dados ficam num banco SQLite dentro do perfil do Hermes (na pasta `plugin-data/` do perfil).
  - Os recursos de IA mandam nomes de canais, títulos de vídeos e os nomes das suas pastas para o modelo que você configurou no Hermes.
- A extensão conversa só com o servidor do próprio plugin (portas 47615 a 47624): em `127.0.0.1` por padrão, e na rede local deste computador só se você ligar **Another computer** na tela de pareamento. Toda requisição autenticada vai assinada, com o corpo e a resposta selados; o token chega ao navegador cifrado, e um token em cabeçalho só é aceito neste computador, para extensões antigas. Ela age só no seu navegador, com a sua sessão.
- Sem telemetria, sem analytics, sem servidor nosso.

</details>

## Como funciona

| **youtube.com** | ⇄ **Extensão** | ⇄ **Plugin HermesTube** | ⇄ **Hermes Desktop, chat, Telegram** |
|:-:|:-:|:-:|:-:|
| no seu navegador | conectada, só fala com o seu Hermes | Python, dentro do Hermes | página, ferramentas, /tube, rotinas |

- **Guarda:** um banco SQLite no seu perfil do Hermes
- **Pensa com:** o seu modelo no Hermes, só nos recursos de IA
- **Lê:** páginas públicas do YouTube, sem login

<details>
<summary><b>As partes, e os arquivos por trás de cada uma</b></summary>

**Plugin** (`plugin/`, Python, roda dentro do Hermes)

- rotas REST para as páginas do Desktop (`plugin/dashboard/plugin_api.py`, `plugin/api/`), métodos RPC para tarefas longas e aprovações (`plugin/rpc/`), ferramentas do agente (`plugin/tools/`), o comando `/tube` (`plugin/commands.py`), rotinas (`plugin/routines/`) e um hook `pre_llm_call` para o cartão de vídeo no chat.
- Os dados vão para o SQLite pelo armazenamento de plugins do Hermes (`plugin/adapters/storage.py`)
- as páginas do YouTube são lidas com a biblioteca padrão (`plugin/core/youtube.py`, `plugin/core/http.py`)
- as chamadas ao modelo passam pelo Hermes (`plugin/adapters/hermes_llm.py`).

**Páginas do Desktop** (`desktop-src/`, TypeScript e React sobre o SDK de plugins do Hermes Desktop)

- geradas com esbuild, sem minificar, em `plugin/desktop/plugin.js`, que o Hermes Desktop carrega.

**Extensão** (`extension/`, Manifest V3, Preact, gerada com Vite)

- lê o youtube.com no seu navegador e conversa com um pequeno servidor HTTP que o plugin liga sob demanda (`plugin/ext/_server.py`): em `127.0.0.1`, ou também na rede local quando você liga **Outro computador**, com toda rota autenticada num canal selado. Ela se conecta com um convite de uso único ou um código.

**Contrato compartilhado**

- a API REST (`contract/api.yaml`), o esquema do banco (`contract/schema.sql`), o protocolo da extensão (`contract/ext-protocol.md`) e os tipos gerados a partir deles (`shared/`).

- O catálogo de plugins do Hermes instala só a pasta `plugin/`.
- Ela leva uma cópia pronta da extensão (`plugin/extension/`, gerada de novo com `npm run build:ext:plugin`), que o botão "Set up the extension" copia para fora; o código-fonte da extensão fica em `extension/`.

</details>

## Desenvolvimento

- Você precisa de um checkout do Hermes Agent com `hermes` no PATH, do [uv](https://docs.astral.sh/uv/) e do Node.js 22+.
- Detalhes em [CONTRIBUTING.md](CONTRIBUTING.md) (em inglês).

```bash
make venv              # .venv com o Python do Hermes mais pytest e ruff
npm ci
scripts/check          # todas as checagens: lint, testes, tipos, builds, catálogo
scripts/check --fast   # o mesmo sem os builds
npm run typecheck      # só o tsc
npm run test:js        # só o vitest
```

<details>
<summary><b>Variáveis de ambiente e notas sobre os testes</b></summary>

- `HERMES_SRC` aponta para o checkout do Hermes Agent (padrão `$HOME/.hermes/hermes-agent`); `TUBE_PY` troca o Python que o `scripts/check` usa.
- `HERMES_TUBE_DEV_PROFILE=<perfil> make link-dev` liga `plugin/` a um perfil do Hermes que você usa para desenvolver e habilita o plugin; `make status` lista os plugins desse perfil. Use um perfil descartável.
- Os testes usam páginas salvas ou sintéticas, não a rede. Os testes que usam a rede levam o marcador `live` e ficam de fora por padrão.

</details>

## Segurança

- Relate vulnerabilidades em particular, como explica o [SECURITY.md](SECURITY.md) (em inglês).
- Ele também lista o que o plugin e a extensão tocam.

## Contribuindo

- Issues e pull requests são bem-vindos.
- Veja o [CONTRIBUTING.md](CONTRIBUTING.md) e o [Código de Conduta](CODE_OF_CONDUCT.md) (em inglês).

## Licença

MIT, ver [LICENSE](LICENSE). Copyright (c) 2026 Pedro Beraldo.

*Autor.* Pedro Beraldo: [GitHub](https://github.com/pedroberaldo87) · [X](https://x.com/PedroBeraldo)

Projeto independente: sem ligação com o YouTube, o Google ou a Nous Research, e sem endosso deles.

<details>
<summary><b>Créditos e avisos</b></summary>

**De onde vem**

- O HermesTube continua o MyTube (github.com/pedroberaldo87/MyTube), extensão do Chrome do mesmo autor que organizava as inscrições dentro do youtube.com.
- O MyTube foi publicado sob GPL-3.0; o código trazido dele é relicenciado sob MIT pelo seu único autor.

**Como foi feito**

- O HermesTube foi feito com o próprio Hermes Agent.
- Pedro Beraldo definiu o produto, registrou as decisões e decidiu o que vai a público.
- Um agente de IA transformou isso num plano e em mais de 80 roteiros de tarefa escritos; cada roteiro foi executado por uma sessão separada do Hermes Agent com um modelo Claude, num worktree git próprio, com os testes escritos primeiro.
- O trabalho entrou depois de revisado, e o check completo do projeto (testes, checagem de tipos, validador do catálogo) controla o que vai a público.

**O que é do Hermes**

- O Hermes Agent e o Hermes Desktop são da Nous Research (MIT).
- O HermesTube usa as interfaces de plugin deles.
- O player de vídeo é o player embutido do próprio Hermes Desktop; o plugin só passa o link do vídeo.
- É um projeto independente, sem ligação com a Nous Research nem endosso dela.

**Código de terceiros**

- O plugin em Python e o código do Desktop não embutem biblioteca de terceiros: o código do Desktop importa só o que o Hermes Desktop fornece na hora.
- A extensão do navegador, que o plugin também traz pronta, embute o Preact (MIT).
- Ver THIRD_PARTY_NOTICES.md.

**YouTube**

- YouTube é marca registrada da Google LLC.
- O HermesTube não tem ligação com o YouTube nem com o Google, nem endosso deles.
- Ele lê páginas públicas do YouTube e age só no seu próprio navegador.
- A demonstração lista 40 canais públicos do YouTube pelo nome; eles não têm relação com este projeto.

**Hackathon**

- Feito para o Hermes Agent Plugin Hackathon (novembro de 2026).

</details>

Textos de licença do código de terceiros: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
