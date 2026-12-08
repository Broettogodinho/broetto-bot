# 🤖 BROETTO-BOT

Bot de WhatsApp com **mais de 200 comandos**: figurinhas, brincadeiras, jogos, utilidades e moderação completa de grupo.
Feito em Node.js com [Baileys](https://github.com/WhiskeySockets/Baileys), que conecta como um "dispositivo conectado", igual ao WhatsApp Web.

> ⚠️ Baileys **não é oficial**. O número usado como bot pode ser banido se parecer spam. Use um chip dedicado e cresça aos poucos.

---

## 1. Rodar no seu PC (para testar)

Precisa de: **Node.js 22+**, **ffmpeg** e **yt-dlp**.

```bash
# Windows (PowerShell):  winget install Gyan.FFmpeg yt-dlp.yt-dlp OpenJS.NodeJS.LTS
# Ubuntu/Debian:         sudo apt install ffmpeg python3-pip && pip install yt-dlp

npm install
cp .env.example .env        # coloque o número do bot e o seu (dono)
npm start
```

No terminal aparece um **código de 8 letras**. No celular do chip do bot:
**WhatsApp → ⋮ → Dispositivos conectados → Conectar dispositivo → Conectar com número de telefone** → digite o código.

Pronto: mande `/menu` para o bot ou adicione ele num grupo (e deixe ele **admin** para a moderação funcionar).

O login fica salvo na pasta `sessoes/`. **Não apague e não suba essa pasta para o GitHub.** Ela é o acesso ao WhatsApp do bot.

---

## 2. Deixar online 24h (sem o seu PC)

O GitHub só **guarda** o código; ele não fica rodando o bot. Você precisa de um servidor ligado o tempo todo. As opções, da mais recomendada para a menos:

### ✅ Opção A — VPS (recomendado)
Um computador Linux alugado na nuvem. Para começar, **1–2 GB de RAM** são suficientes.
Exemplos: Oracle Cloud (tem um plano gratuito "Always Free", mas o cadastro pode ser chato), Hetzner, Contabo, Hostinger, Magalu Cloud. Compare preços na hora de contratar.

```bash
# no servidor (Ubuntu), uma vez só:
sudo apt update && sudo apt install -y git ffmpeg python3-pip fonts-dejavu fonts-liberation
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
pip install --break-system-packages yt-dlp
sudo npm i -g pm2

git clone https://github.com/SEU_USUARIO/broetto-bot.git && cd broetto-bot
npm install
cp .env.example .env && nano .env      # número do bot e dono

npm start                 # 1ª vez: pegue o código de 8 letras e pareie; depois Ctrl+C
pm2 start ecosystem.config.cjs
pm2 save && pm2 startup   # volta sozinho se o servidor reiniciar
```

Comandos úteis: `pm2 logs broetto-bot` (ver o que está acontecendo), `pm2 restart broetto-bot`.

**Para atualizar** depois de mudar o código no seu PC:
```bash
git push                                  # no PC
git pull && npm install && pm2 restart broetto-bot   # no servidor
```

### Opção B — Docker (qualquer VPS ou serviço que aceite Docker)
```bash
docker build -t broetto-bot .
docker run -it --name broetto -v $PWD/sessoes:/app/sessoes -v $PWD/data:/app/data --env-file .env broetto-bot
# pareou? Ctrl+P Ctrl+Q para sair e deixar rodando. Depois: docker start broetto
```

### Opção C — Hospedagens de bot brasileiras (Discloud, Square Cloud…)
Mais fáceis (você sobe um .zip), mas **confira se o plano tem ffmpeg e yt-dlp** e **disco persistente** para a pasta `sessoes/`. Sem isso, as figurinhas de vídeo e os downloads não funcionam, ou o bot desloga a cada reinício.

### ❌ Evite
- **Planos grátis que "dormem"** (por exemplo, o Render free): o bot fica offline.
- **GitHub Actions / Vercel / Netlify**: não servem para processos que ficam conectados 24h.

> 💡 O YouTube às vezes bloqueia downloads vindos de servidores (IPs de datacenter). Se o `/play` começar a falhar na VPS, atualize o yt-dlp (`pip install -U yt-dlp`) e, se precisar, configure cookies do yt-dlp.

---

## 3. Personalizar

Tudo fica em **`config.js`**: nome, emoji, pacote das figurinhas, prefixos (`/ ! .`), chave Pix do `/apoiar`, contato do `/criarbot` (venda de bots personalizados), números reserva e GIFs das interações.

### Criar um comando novo
Em qualquer arquivo de `src/commands/`, adicione um objeto na lista. O menu se atualiza sozinho:

```js
{
  name: 'oi', aliases: ['ola'], cat: 'brincadeiras', desc: 'dá oi',
  run: (ctx) => ctx.reply(`Oi, ${ctx.nome}! 👋`),
}
```

Opções: `grupo: true` (só em grupo), `admin: true` (só admins), `botAdmin: true` (o bot precisa ser admin), `dono: true`, `lento: true` (reage com ⏳).
O `ctx` traz: `reply`, `send`, `args`, `text`, `sender`, `alvo()` (quem foi marcado/respondido), `media()` + `download()`, `g` (configurações do grupo), `isAdmin`, `sock` (Baileys).

### Opcionais
- **`/sfundo`** (tirar fundo): `npm i @imgly/background-removal-node` (pacote pesado, ~200 MB).
- **`/emojimix`**: crie uma chave da Tenor API no Google Cloud e coloque em `TENOR_KEY`.

---

## 4. Estrutura

```
config.js              ← configurações
src/index.js           ← inicia tudo
src/bot.js             ← conexão com o WhatsApp (código de pareamento, reconexão)
src/handler.js         ← recebe mensagens, proteções, executa comandos
src/guards.js          ← antilink, antifake, captcha, mute, flood, boas-vindas, antiapagar
src/scheduler.js       ← lembretes, agendamentos, abrir/fechar grupo, aniversários
src/games.js           ← forca, quiz, velha, adedonha...
src/commands/*.js      ← comandos por categoria
src/lib/media.js       ← figurinhas, filtros, textos, downloads
src/lib/content.js     ← piadas, perguntas, palavras (aumente à vontade)
data/db.json           ← banco de dados (criado sozinho)
sessoes/               ← login do WhatsApp (NUNCA compartilhe)
```

`npm run check` gera figurinhas e filtros de teste na pasta `teste/`, sem precisar do WhatsApp.

## 5. Limitações conhecidas
- **Figurinha com som** não existe de verdade no WhatsApp. O `/s` em vídeo gera figurinha animada (sem som).
- **`/pacote`** envia as figurinhas uma a uma, porque o Baileys não monta "pacote oficial" do WhatsApp.
- **`/limpar`** só apaga mensagens que o bot viu desde que foi ligado.
- O banco é um arquivo JSON. Para centenas de grupos, vale migrar para SQLite ou Postgres.
- Horários usam o fuso de Brasília (UTC−3).
