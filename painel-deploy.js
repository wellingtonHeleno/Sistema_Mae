const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

// ================= CONFIGURAÇÃO =================
const PORTA = 9000;

// Pasta raiz onde ficam as pastas de cada sistema
const PASTA_PROJETOS = '/home/wellington/Documentos';

// Mapeamento opcional de scripts específicos por sistema.
// Se um projeto NÃO estiver listado aqui, o painel procura automaticamente
// por "build.sh" e "pull.sh" dentro da pasta do próprio projeto.
const SCRIPTS_POR_PROJETO = {
  'financeiro-web': {
    pull: 'git pull origin main',
    build: './deploy.sh', // ou: 'npm ci && npx ng build --configuration production'
  },
  'api-financeiro': {
    pull: 'git pull origin main',
    build: 'source venv/bin/activate && pip install -r requirements.txt && pm2 restart api-financeiro',
  },
};
// ================================================

function listarProjetos() {
  if (!fs.existsSync(PASTA_PROJETOS)) return [];

  return fs
    .readdirSync(PASTA_PROJETOS, { withFileTypes: true })
    .filter((item) => item.isDirectory() && !item.name.startsWith('.'))
    .map((dir) => {
      const caminho = path.join(PASTA_PROJETOS, dir.name);
      return {
        nome: dir.name,
        temGit: fs.existsSync(path.join(caminho, '.git')),
        temBuildSh: fs.existsSync(path.join(caminho, 'build.sh')),
        temPullSh: fs.existsSync(path.join(caminho, 'pull.sh')),
      };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome));
}

function resolverComando(nomeProjeto, acao, caminhoProjeto) {
  const custom = SCRIPTS_POR_PROJETO[nomeProjeto];
  if (custom && custom[acao]) return custom[acao];

  const scriptLocal = path.join(caminhoProjeto, `${acao}.sh`);
  if (fs.existsSync(scriptLocal)) return `bash "${scriptLocal}"`;

  if (acao === 'pull') return 'git pull';
  return null;
}

const HTML = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Painel de Deploy</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, sans-serif; }
    body { background: #2b2b2b; color: #fff; padding: 24px; min-height: 100vh; }
    .container { max-width: 1000px; margin: 0 auto; }
    header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
    h1 { font-size: 1.5rem; }
    .btn-refresh { background: #444; color: #fff; border: 1px solid #666; padding: 8px 14px; border-radius: 6px; cursor: pointer; font-weight: 600; }
    .btn-refresh:hover { background: #555; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .card { background: #333; border: 1px solid #4a4a4a; border-left: 4px solid #2ecc71; border-radius: 8px; padding: 18px; display: flex; flex-direction: column; gap: 14px; }
    .card-header { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .card-title { font-size: 1.1rem; font-weight: 700; word-break: break-all; }
    .badge { font-size: 0.72rem; background: #2b2b2b; color: #9ca3af; padding: 3px 8px; border-radius: 999px; border: 1px solid #555; }
    .actions { display: flex; gap: 10px; }
    button.act { flex: 1; padding: 10px; border: none; border-radius: 6px; font-weight: 700; cursor: pointer; color: #fff; transition: opacity .15s; }
    button.act:disabled { opacity: 0.5; cursor: not-allowed; }
    .btn-pull { background: #3b82f6; }
    .btn-pull:hover:not(:disabled) { background: #2563eb; }
    .btn-build { background: #2ecc71; }
    .btn-build:hover:not(:disabled) { background: #27ae60; }
    .console-box { background: #1e1e1e; border: 1px solid #4a4a4a; border-radius: 8px; padding: 16px; }
    .console-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; font-size: 0.9rem; color: #9ca3af; }
    pre { white-space: pre-wrap; word-break: break-word; font-family: monospace; font-size: 0.85rem; max-height: 360px; overflow-y: auto; color: #e5e7eb; }
    .ok { color: #2ecc71; }
    .err { color: #e74c3c; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>Painel de Sistemas</h1>
      <button class="btn-refresh" onclick="carregar()">Atualizar Pastas</button>
    </header>

    <div id="lista" class="grid"></div>

    <div class="console-box">
      <div class="console-header">
        <span id="status">Terminal pronto.</span>
        <button class="btn-refresh" onclick="document.getElementById('log').textContent=''">Limpar</button>
      </div>
      <pre id="log">Clique em Pull ou Build em qualquer sistema para ver a saída aqui...</pre>
    </div>
  </div>

  <script>
    async function carregar() {
      const res = await fetch('/api/projetos');
      const projetos = await res.json();
      const lista = document.getElementById('lista');

      if (!projetos.length) {
        lista.innerHTML = '<p style="color:#9ca3af">Nenhuma pasta encontrada no diretório configurado.</p>';
        return;
      }

      lista.innerHTML = projetos.map(p => \`
        <div class="card">
          <div class="card-header">
            <span class="card-title">\${p.nome}</span>
            <span class="badge">\${p.temGit ? 'Git' : 'Local'}</span>
          </div>
          <div class="actions">
            <button class="act btn-pull" onclick="executar('\${p.nome}', 'pull', this)">Pull Request</button>
            <button class="act btn-build" onclick="executar('\${p.nome}', 'build', this)">Build</button>
          </div>
        </div>
      \`).join('');
    }

    async function executar(projeto, acao, botao) {
      const botoes = document.querySelectorAll('button.act');
      botoes.forEach(b => b.disabled = true);

      const status = document.getElementById('status');
      const log = document.getElementById('log');
      status.innerHTML = \`Executando <b>\${acao.toUpperCase()}</b> em <b>\${projeto}</b>...\`;
      log.textContent = 'Aguarde...';

      try {
        const res = await fetch('/api/executar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projeto, acao })
        });
        const data = await res.json();

        status.innerHTML = data.ok
          ? \`<span class="ok">✔ \${acao.toUpperCase()} concluído em \${projeto}</span> (\${data.comando})\`
          : \`<span class="err">✖ Erro ao executar \${acao.toUpperCase()} em \${projeto}</span>\`;

        log.textContent = data.saida || '(sem saída)';
      } catch (e) {
        status.innerHTML = '<span class="err">✖ Falha de comunicação com o servidor</span>';
        log.textContent = e.message;
      } finally {
        botoes.forEach(b => b.disabled = false);
      }
    }

    carregar();
  </script>
</body>
</html>`;

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(HTML);
  }

  if (req.method === 'GET' && req.url === '/api/projetos') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(listarProjetos()));
  }

  if (req.method === 'POST' && req.url === '/api/executar') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      try {
        const { projeto, acao } = JSON.parse(body);
        const projetosValidos = listarProjetos().map((p) => p.nome);

        if (!projetosValidos.includes(projeto) || !['pull', 'build'].includes(acao)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ok: false, saida: 'Projeto ou ação inválida.' }));
        }

        const caminhoProjeto = path.join(PASTA_PROJETOS, projeto);
        const comando = resolverComando(projeto, acao, caminhoProjeto);

        if (!comando) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({
            ok: false,
            saida: `Nenhum script configurado para "${acao}" em ${projeto}. Crie um arquivo ${acao}.sh dentro da pasta ou configure em SCRIPTS_POR_PROJETO.`
          }));
        }

        exec(
          comando,
          { cwd: caminhoProjeto, shell: '/bin/bash', maxBuffer: 10 * 1024 * 1024 },
          (err, stdout, stderr) => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
              ok: !err,
              comando,
              saida: [stdout, stderr, err && !stderr ? err.message : ''].filter(Boolean).join('\n')
            }));
          }
        );
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, saida: e.message }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Não encontrado');
});

server.listen(PORTA, '0.0.0.0', () => {
  console.log(`Painel rodando em http://0.0.0.0:${PORTA} | Monitorando: ${PASTA_PROJETOS}`);
});