// CONTROLADORES DE ESTADO DO JOGO
let hp = 100;
let score = 0;
let timeLeft = 180; // 3 minutos em segundos
let firewallLimitTime = 10; // Tempo inicial de retenção de pacotes
let gameInterval = null;
let firewallQueue = [];
let isGameRunning = false;

// Elementos DOM
const overlay = document.getElementById('game-overlay');
const btnStart = document.getElementById('btn-start');
const scoreBoard = document.getElementById('local-scoreboard');

const domTime = document.getElementById('stat-time');
const domCurrentTimer = document.getElementById('stat-current-timer');
const domHp = document.getElementById('stat-hp');
const domScore = document.getElementById('stat-score');
const queueFirewall = document.getElementById('firewall-queue');
const logServer = document.getElementById('server-log');
const btnSuperBlock = document.getElementById('btn-super-block');

function renderScoreboard() {
    const history = JSON.parse(localStorage.getItem('netshield_v2_scores')) || [];
    if (history.length === 0) {
        scoreBoard.innerHTML = "<div>Nenhum registro encontrado no LocalStorage.</div>";
        return;
    }
    scoreBoard.innerHTML = history.map((h, i) => `
        <div>#${i+1} [${h.date}] - Score: ${h.score} -> FW ${h.result} (Análise Final: ${h.finalTimer}s)</div>
    `).join('');
}
renderScoreboard();

btnStart.addEventListener('click', startGame);

function startGame() {
    hp = 100;
    score = 0;
    timeLeft = 180; // Reset para 3 minutos
    firewallLimitTime = 10; // Começa com 10 segundos
    firewallQueue = [];
    isGameRunning = true;
    
    // Habilitar todos os botões de habilidades novamente
    const skillButtons = document.querySelectorAll('.btn-skill');
    skillButtons.forEach(btn => btn.disabled = false);
    btnSuperBlock.disabled = false;
    
    // Reset inputs e logs
    ['pc01', 'pc02', 'pc03'].forEach(pc => {
        document.getElementById(`input-${pc}`).value = "";
        document.getElementById(`log-${pc}`).innerHTML = "";
    });
    queueFirewall.innerHTML = "";
    logServer.innerHTML = "<div style='color: #888;'>[+] Sistema v2.0 Iniciado. Aguardando pacotes locais...</div>";
    
    overlay.style.display = 'none';
    updateDOMStats();

    gameInterval = setInterval(() => {
        timeLeft--;
        updateDOMStats();
        processFirewallTick();

        if (timeLeft <= 0) {
            endGame(true); // Sobreviveu aos 3 minutos
        }
    }, 1000);
}

function updateDOMStats() {
    const secs = timeLeft % 60;
    domTime.innerText = `${Math.floor(timeLeft / 60).toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    domCurrentTimer.innerText = `${firewallLimitTime}s`;
    domHp.innerText = `${hp}%`;
    domHp.className = hp <= 25 ? "critical" : "";
    domScore.innerText = score;
}

// Injeção de pacote único
window.sendManualPacket = function(pcName, inputId) {
    if (!isGameRunning) return;
    const inputEl = document.getElementById(inputId);
    const msg = inputEl.value.trim();
    if (msg === "") return;

    injectPacketIntoNetwork(pcName, msg);
    inputEl.value = "";
};

// INJEÇÃO ESPECIAL: BURST MODE (2x, 5x, 10x) de uso único
window.sendBurstPacket = function(pcName, inputId, multiplier, buttonId) {
    if (!isGameRunning) return;
    const inputEl = document.getElementById(inputId);
    const msg = inputEl.value.trim();
    if (msg === "") {
        alert("Escreva uma mensagem para multiplicar o ataque!");
        return;
    }

    // Queima o botão para o resto da partida (Uso Único)
    document.getElementById(buttonId).disabled = true;

    // Dispara múltiplos pacotes idênticos de uma vez com um mini-atraso visual
    for (let i = 0; i < multiplier; i++) {
        setTimeout(() => {
            injectPacketIntoNetwork(pcName, `[BURST ${i+1}/${multiplier}] ${msg}`);
        }, i * 120);
    }
    inputEl.value = "";
};

// Centralizador de criação de pacotes na rede
function injectPacketIntoNetwork(pcName, msg) {
    const clientIP = pcName === 'PC-01' ? '192.168.1.10' : pcName === 'PC-02' ? '192.168.1.20' : '192.168.1.30';
    
    const packet = {
        id: Date.now() + Math.random(),
        origin: pcName,
        ip: clientIP,
        payload: msg,
        timer: firewallLimitTime // Pega dinamicamente o tempo atual do firewall
    };

    firewallQueue.push(packet);
    renderFirewallHTML();

    const miniLog = document.getElementById(`log-${pcName.toLowerCase().replace('-', '')}`);
    miniLog.innerHTML += `<div>[→ INJECT] "${msg}"</div>`;
    miniLog.scrollTop = miniLog.scrollHeight;
}

function renderFirewallHTML() {
    queueFirewall.innerHTML = "";
    firewallQueue.forEach(p => {
        const div = document.createElement('div');
        div.className = "fw-packet";
        div.id = `packet-${p.id}`;
        div.innerHTML = `
            <div><strong>ORIGEM:</strong> ${p.origin}</div>
            <div style="margin: 2px 0; color: #fff; font-size: 0.8rem;"><strong>BODY:</strong> ${p.payload}</div>
            <div class="packet-timer">T-${p.timer}s</div>
            <div style="margin-top: 5px;">
                <button class="btn" onclick="allowPacket('${p.id}')">Liberar</button>
                <button class="btn btn-block" onclick="blockPacket('${p.id}')">Bloquear</button>
            </div>
        `;
        queueFirewall.appendChild(div);
    });
}

function processFirewallTick() {
    let changed = false;
    const autoPass = [];

    firewallQueue.forEach(p => {
        p.timer--;
        changed = true;
        if (p.timer <= 0) autoPass.push(p.id);
    });

    if (changed) renderFirewallHTML();

    autoPass.forEach(id => {
        const idx = firewallQueue.findIndex(p => p.id == id);
        if (idx !== -1) {
            const pkt = firewallQueue[idx];
            firewallQueue.splice(idx, 1);
            renderFirewallHTML();
            evalServerPacket(pkt);
        }
    });
}

window.allowPacket = function(id) {
    const idx = firewallQueue.findIndex(p => p.id == id);
    if (idx === -1) return;
    const pkt = firewallQueue[idx];
    firewallQueue.splice(idx, 1);
    renderFirewallHTML();
    evalServerPacket(pkt);
};

window.blockPacket = function(id) {
    const idx = firewallQueue.findIndex(p => p.id == id);
    if (idx === -1) return;
    const pkt = firewallQueue[idx];
    firewallQueue.splice(idx, 1);
    renderFirewallHTML();

    const isVirus = pkt.payload.toLowerCase().includes('virus') || pkt.payload.toLowerCase().includes('vírus');
    if (isVirus) {
        score += 30;
        appendServerLog(`[DROP] Interceptado com sucesso de ${pkt.origin}!`, '#33ff33');
    } else {
        score = Math.max(0, score - 10);
        // APLICA PENALIDADE POR FALSO POSITIVO (Reduz tempo de análise)
        decreaseFirewallTime();
        appendServerLog(`[WARN] FALSO POSITIVO de ${pkt.origin}. Firewall penalizado em -1s!`, '#ffaa00');
    }
    updateDOMStats();
};

// HABILIDADE DO FIREWALL: SUPER BLOCK (Limpa a fila filtrando vírus automaticamente)
window.triggerSuperBlock = function() {
    if (!isGameRunning || firewallQueue.length === 0) return;
    
    btnSuperBlock.disabled = true; // Desabilita o uso contínuo (Uso único por round)
    
    appendServerLog(`[FW-SKILL] SUPER BLOCK EXECUTADO! Escaneando fila em lote...`, '#00aaaa');

    // Mantém na fila apenas quem NÃO tem vírus. Quem tem vírus é limpo automaticamente e ganha ponto
    const initialCount = firewallQueue.length;
    let blockedThreats = 0;

    firewallQueue = firewallQueue.filter(pkt => {
        const isVirus = pkt.payload.toLowerCase().includes('virus') || pkt.payload.toLowerCase().includes('vírus');
        if (isVirus) {
            blockedThreats++;
            score += 20;
            return false; // Remove da fila
        }
        return true; // Mantém mensagens normais intactas na fila
    });

    renderFirewallHTML();
    appendServerLog(`[FW-SKILL] Concluído. Malwares eliminados da fila: ${blockedThreats}`, '#00aaaa');
    updateDOMStats();
};

function evalServerPacket(pkt) {
    const isVirus = pkt.payload.toLowerCase().includes('virus') || pkt.payload.toLowerCase().includes('vírus');
    
    if (isVirus) {
        hp -= 25;
        // APLICA PENALIDADE POR INFECÇÃO (Reduz tempo de análise)
        decreaseFirewallTime();
        appendServerLog(`[CRITICAL] INFECTADO por ${pkt.origin}! Tempo de análise reduzido!`, '#ff3333');
        
        if (hp <= 0) {
            hp = 0;
            endGame(false);
            return;
        }
    } else {
        score += 15;
        appendServerLog(`[RECEIVE] Processado com sucesso vindo de ${pkt.origin}.`, '#33ff33');
    }
    updateDOMStats();
}

// Lógica de redução de tempo (Mínimo de 3 segundos)
function decreaseFirewallTime() {
    if (firewallLimitTime > 3) {
        firewallLimitTime--;
    }
}

function appendServerLog(msg, color) {
    const div = document.createElement('div');
    div.style.color = color;
    div.innerText = `[${new Date().toLocaleTimeString()}] ${msg}`;
    logServer.prepend(div);
}

function endGame(firewallWon) {
    isGameRunning = false;
    clearInterval(gameInterval);

    const outcome = firewallWon ? "VENCEU (Infraestrutura Segura)" : "DERRUBADO (Invasores Venceram)";
    
    const history = JSON.parse(localStorage.getItem('netshield_v2_scores')) || [];
    history.unshift({
        date: new Date().toLocaleDateString() + ' ' + new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}),
        score: score,
        result: outcome,
        finalTimer: firewallLimitTime
    });
    if (history.length > 5) history.pop();
    localStorage.setItem('netshield_v2_scores', JSON.stringify(history));

    document.getElementById('game-overlay').style.display = 'flex';
    document.getElementById('btn-start').innerText = "REINICIAR BATALHA";
    renderScoreboard();
}