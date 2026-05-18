/* ========================================================
   LOGIC CLIENT - TIẾN LÊN MIỀN NAM ABSOLUTE ONLINE BÀN XANH V2.1
   ======================================================== */

const socket = io();
let currentRoom = null;
let myCoins = 50000;
let myNickname = "Nhu";
let ownedAccessories = []; 
let currentLastComboId = null; 

// --- HỆ THỐNG ÂM THANH ---
const bgm = document.getElementById('sound-bgm');
const volBgmSlider = document.getElementById('volume-bgm');
const volSfxSlider = document.getElementById('volume-sfx');

const sfxElements = {
    'sound-click': document.getElementById('sound-click'),
    'sound-sanh': document.getElementById('sound-sanh'),
    'sound-tuquy': document.getElementById('sound-tuquy'),
    'sound-doithong': document.getElementById('sound-doithong'),
    'sound-heo': document.getElementById('sound-heo')
};

function toggleAudioPanel() { document.getElementById('audio-controller').classList.toggle('collapsed'); }

if (bgm && volBgmSlider && volSfxSlider) {
    bgm.volume = 0.5; Object.values(sfxElements).forEach(sfx => { if(sfx) sfx.volume = 0.5; });
    volBgmSlider.addEventListener('input', function() { bgm.volume = this.value; });
    volSfxSlider.addEventListener('input', function() {
        const vol = this.value; Object.values(sfxElements).forEach(sfx => { if(sfx) sfx.volume = vol; });
    });
}

function playSpecificSfx(id) {
    const sfx = sfxElements[id];
    if (sfx) {
        if (volSfxSlider) sfx.volume = volSfxSlider.value;
        sfx.currentTime = 0; sfx.play().catch(() => {});
    }
}

function showNotification(message) {
    const alertDiv = document.getElementById('custom-alert');
    if (alertDiv) {
        alertDiv.innerText = message; alertDiv.classList.remove('show');
        void alertDiv.offsetWidth; alertDiv.classList.add('show');
    } else { alert(message); }
}

function pressPlay() {
    document.getElementById('main-menu').style.display = "none";
    document.getElementById('lobby-screen').style.display = "block";
    if (bgm) bgm.play().catch(() => {});
    playSpecificSfx('sound-click');
}

function openCreateRoomModal() { playSpecificSfx('sound-click'); document.getElementById('create-room-modal').classList.remove('hidden'); }
function closeModal(id) { playSpecificSfx('sound-click'); document.getElementById(id).classList.add('hidden'); }

// --- LUỒNG PHÒNG CHỜ ---
function requestCreateRoom(isPublic) {
    playSpecificSfx('sound-click');
    const pName = document.getElementById('input-nickname').value || "Ẩn Danh";
    socket.emit('create_room', { isPublic: isPublic, playerName: pName });
    closeModal('create-room-modal');
}

function joinRoom(roomId) {
    playSpecificSfx('sound-click');
    const pName = document.getElementById('input-nickname').value || "Ẩn Danh";
    socket.emit('join_room', { roomId: roomId, playerName: pName });
}

function joinPrivateRoom() {
    const code = document.getElementById('input-room-code').value.trim();
    if(code) joinRoom(code);
}

function leaveRoom() {
    playSpecificSfx('sound-click');
    socket.emit('leave_room');
    currentRoom = null;
    document.getElementById('waiting-room-screen').classList.add('hidden');
    document.getElementById('lobby-screen').style.display = 'block';
}

function kickPlayer(targetId) {
    playSpecificSfx('sound-click');
    socket.emit('kick_player', { roomId: currentRoom.id, targetId: targetId });
}

socket.on('error_msg', (msg) => showNotification(msg));

socket.on('room_list_update', (rooms) => {
    const list = document.getElementById('public-room-list');
    if(!list) return;
    list.innerHTML = '';
    rooms.forEach(room => {
        const isFull = room.players.length >= 4;
        list.innerHTML += `
            <li class="room-item ${isFull ? 'room-full' : ''}">
                <span class="room-name">${room.id}</span>
                <span class="room-count">${room.players.length}/4</span>
                <button class="pixel-btn-small" ${isFull ? 'disabled' : `onclick="joinRoom('${room.id}')"`}>VÀO</button>
            </li>
        `;
    });
});

socket.on('update_waiting_room', (room) => {
    currentRoom = room;
    document.getElementById('lobby-screen').style.display = 'none';
    document.getElementById('waiting-room-screen').classList.remove('hidden');
    document.getElementById('waiting-room-title').innerText = room.isPublic ? "SÒNG CÔNG KHAI" : "SÒNG BÍ MẬT";
    document.getElementById('waiting-room-code').innerText = "MÃ PHÒNG: " + room.id;

    const myPlayer = room.players.find(p => p.id === socket.id);
    const iAmHost = myPlayer && myPlayer.isHost;
    
    const startBtn = document.getElementById('btn-start-game');
    if(startBtn) {
        if (iAmHost) startBtn.classList.remove('hidden'); else startBtn.classList.add('hidden');
    }

    for (let i = 0; i < 4; i++) {
        const seatDiv = document.getElementById(`seat-${i}`);
        if(!seatDiv) continue;
        if (room.players[i]) {
            const p = room.players[i];
            let html = `<div style="font-size:12px; margin-bottom:5px;">${p.name}</div>`;
            if (p.isHost) html += `<div class="host-crown">👑</div>`;
            if (iAmHost && !p.isHost) html += `<button class="kick-btn" style="display:block;" onclick="kickPlayer('${p.id}')">X</button>`;
            seatDiv.innerHTML = html;
        } else {
            seatDiv.innerHTML = 'Trống';
        }
    }
});

socket.on('kicked_alert', (msg) => {
    showNotification(msg);
    currentRoom = null;
    document.getElementById('waiting-room-screen').classList.add('hidden');
    document.getElementById('lobby-screen').style.display = 'block';
});

// ========================================================
// HIỆU ỨNG VĂNG BÀI CHUẨN TỌA ĐỘ V2.1
// ========================================================
socket.on('game_started', (room) => {
    document.getElementById('waiting-room-screen').classList.add('hidden');
    document.getElementById('game-screen').style.display = 'block';
    document.getElementById('center-cards-slot').innerHTML = ''; 
    currentLastComboId = null; 
    syncRoomState(room);
});

socket.on('game_updated', (room) => {
    syncRoomState(room);
});

// BẮT SỰ KIỆN VĂNG BÀI KHỚP ID HTML
socket.on('cards_played', (data) => {
    const combo = data.combo;
    const absIdx = data.playerIndex;
    const myIndex = currentRoom.players.findIndex(p => p.id === socket.id);
    
    const relativeIdx = (absIdx - myIndex + currentRoom.players.length) % currentRoom.players.length;
    const boxes = ['player-me-box', 'bot-left-box', 'bot-top-box', 'bot-right-box'];
    const sourceBox = document.getElementById(boxes[relativeIdx]);
    const centerSlot = document.getElementById('center-cards-slot');

    if (centerSlot && sourceBox) {
        currentLastComboId = JSON.stringify(combo.cards); 
        centerSlot.innerHTML = "";
        
        if (document.getElementById('combo-type-title')) {
            document.getElementById('combo-type-title').innerText = getComboNameVi(combo.type);
        }

        // Loại bỏ chữ "Bài ra tại đây" mặc định nếu có
        const tip = document.getElementById('center-tip');
        if (tip) tip.remove();

        const sourceRect = sourceBox.getBoundingClientRect();
        const centerRect = centerSlot.getBoundingClientRect();
        const deltaX = sourceRect.left + sourceRect.width/2 - (centerRect.left + centerRect.width/2);
        const deltaY = sourceRect.top + sourceRect.height/2 - (centerRect.top + centerRect.height/2);

        combo.cards.forEach((card, index) => {
            let img = document.createElement('img');
            img.src = `image/${card.imageName}`;
            img.className = 'card play-animation';

            img.style.position = 'relative';
            img.style.transform = `translate(${deltaX}px, ${deltaY}px) scale(0.2)`;
            img.style.opacity = '0';
            img.style.transition = 'all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)';
            
            centerSlot.appendChild(img);

            setTimeout(() => {
                img.style.transform = `translate(0px, 0px) scale(1)`;
                img.style.opacity = '1';
            }, 30 + index * 50); 
        });
    }
});

socket.on('play_sfx_trigger', (data) => {
    playSpecificSfx(data.sfx);
});

socket.on('game_over_rankings', (rankings) => {
    let msg = "🏆 KẾT QUẢ VÁN BÀI 🏆\n\n";
    const rankNames = ["🥇 VỀ NHẤT", "🥈 VỀ NHÌ", "🥉 VỀ BA", "💩 ĐỘI SỔ (BÉT)"];
    rankings.forEach(p => { msg += `${rankNames[p.rank - 1]}: ${p.name}\n`; });
    showNotification(msg);

    setTimeout(() => {
        document.getElementById('game-screen').style.display = 'none';
        document.getElementById('center-cards-slot').innerHTML = '<span id="center-tip" style="color: rgba(255,255,255,0.4); font-style: italic;">Bài ra tại đây</span>';
    }, 6000);
});

function syncRoomState(room) {
    currentRoom = room;
    const myIndex = room.players.findIndex(p => p.id === socket.id);
    if (myIndex === -1) return;

    passedPlayers = [];
    room.passedPlayers.forEach(absIdx => {
        passedPlayers.push((absIdx - myIndex + room.players.length) % room.players.length);
    });

    currentTurn = room.currentTurn === myIndex ? 0 : (room.currentTurn - myIndex + room.players.length) % room.players.length;
    lastPlayCombo = room.lastPlayCombo;

    players = [[], [], [], []];
    for (let i = 0; i < 4; i++) {
        const targetAbsIdx = (myIndex + i) % room.players.length;
        const p = room.players[targetAbsIdx];
        
        if (p) {
            players[i] = p.cards || [];
            
            // Cập nhật tên và chức danh Nhất Nhì Ba Bét
            let boxId = i === 0 ? 'player-me-box' : i === 1 ? 'bot-left-box' : i === 2 ? 'bot-top-box' : 'bot-right-box';
            let boxEl = document.getElementById(boxId);
            if (boxEl) {
                let nameEl = boxEl.querySelector('.player-name');
                let rankTag = p.rank > 0 ? ` (Hạng ${p.rank})` : "";
                if (nameEl) {
                    if (i === 0) nameEl.innerHTML = p.name + rankTag;
                    else nameEl.innerHTML = p.name + rankTag;
                }
            }
            
            // Xử lý ẩn hiện chữ "BỎ LƯỢT" chuẩn ID HTML
            let passId = i === 0 ? 'player-me-pass' : i === 1 ? 'bot-left-pass' : i === 2 ? 'bot-top-pass' : 'bot-right-pass';
            let passEl = document.getElementById(passId);
            if (passEl) {
                passEl.style.display = room.passedPlayers.includes(targetAbsIdx) ? "block" : "none";
            }
        }
    }

    renderGameBoard(false);

    // Cập nhật dòng trạng thái trên cùng
    let textTrangThai = currentTurn === 0 ? "Đến lượt của bạn!" : `Lượt của: ${room.players[room.currentTurn].name}`;
    let statusEl = document.getElementById('game-status');
    if (statusEl) statusEl.innerText = textTrangThai;

    // Đổi viền phát sáng người đang đánh
    ['player-me-box','bot-left-box','bot-top-box','bot-right-box'].forEach(id => {
        let el = document.getElementById(id); if(el) el.classList.remove('active-turn');
    });
    const boxes = ['player-me-box', 'bot-left-box', 'bot-top-box', 'bot-right-box'];
    let activeBox = document.getElementById(boxes[currentTurn]);
    if(activeBox) activeBox.classList.add('active-turn');

    // Bật tắt nút bấm khớp ID HTML của bạn chính xác 100%
    if (currentTurn === 0) {
        if(document.getElementById('btn-play')) document.getElementById('btn-play').disabled = false;
        if(document.getElementById('btn-pass')) document.getElementById('btn-pass').disabled = (room.lastPlayerToPlay === -1 || room.lastPlayerToPlay === myIndex);
    } else {
        if(document.getElementById('btn-play')) document.getElementById('btn-play').disabled = true;
        if(document.getElementById('btn-pass')) document.getElementById('btn-pass').disabled = true;
    }

    // Đồng bộ bài giữa bàn không đè animation bài bay
    let newComboId = room.lastPlayCombo ? JSON.stringify(room.lastPlayCombo.cards) : null;
    if (newComboId !== currentLastComboId) {
        currentLastComboId = newComboId;
        const centerSlot = document.getElementById('center-cards-slot');
        if (centerSlot) {
            centerSlot.innerHTML = "";
            if (room.lastPlayCombo && room.lastPlayCombo.cards) {
                room.lastPlayCombo.cards.forEach(card => {
                    let img = document.createElement('img');
                    img.src = `image/${card.imageName}`;
                    img.className = 'card play-animation';
                    centerSlot.appendChild(img);
                });
                if(document.getElementById('combo-type-title')) {
                    document.getElementById('combo-type-title').innerText = getComboNameVi(room.lastPlayCombo.type);
                }
            }
        }
    }
}

function startGame() {
    if (currentRoom) socket.emit('start_game', { roomId: currentRoom.id });
}

function leaveRoomFromGame() {
    document.getElementById('game-screen').style.display = 'none';
    leaveRoom(); 
}

function playCards() {
    if (currentTurn !== 0) return;
    const selectedImages = document.querySelectorAll('#player-bottom .card.selected');
    if (selectedImages.length === 0) { showNotification("Chọn bài đi bạn!"); return; }

    let selectedCards = []; 
    selectedImages.forEach(img => { let idx = parseInt(img.dataset.index); selectedCards.push(players[0][idx]); });

    let comboType = getComboType(selectedCards);
    if (comboType === 'Invalid') { showNotification("Bài lỗi rồi!"); return; }

    let sortedSelected = [...selectedCards].sort((a, b) => getCardWeight(a) - getCardWeight(b));
    let highestWeight = getCardWeight(sortedSelected[sortedSelected.length - 1]);
    let newCombo = { type: comboType, cards: selectedCards, highestWeight: highestWeight };

    if (!canBeat(newCombo, lastPlayCombo)) { showNotification("Không đủ chặn rồi bạn ơi!"); return; }

    socket.emit('play_cards', { roomId: currentRoom.id, combo: newCombo });
}

function passTurn() {
    if (currentTurn !== 0) return;
    playSpecificSfx('sound-click');
    socket.emit('pass_turn', { roomId: currentRoom.id });
}

// --- THUẬT TOÁN ĐỊNH LƯỢNG BÀI TIẾN LÊN ---
const suits = ['spades', 'clubs', 'diamonds', 'hearts'];
const values = ['3', '4', '5', '6', '7', '8', '9', '10', 'jack', 'queen', 'king', 'ace', '2'];
const valueWeights = { '3':3, '4':4, '5':5, '6':6, '7':7, '8':8, '9':9, '10':10, 'jack':11, 'queen':12, 'king':13, 'ace':14, '2':15 };
const suitWeights = { 'spades': 1, 'clubs': 2, 'diamonds': 3, 'hearts': 4 };

function getCardWeight(card) { return valueWeights[card.value] * 10 + suitWeights[card.suit]; }

function smartSortHand() {
    if (players[0].length === 0) return;
    playSpecificSfx('sound-click');
    let workingHand = [...players[0]].sort((a, b) => getCardWeight(a) - getCardWeight(b));
    let straights = []; let heavyGroups = []; let trashCards = [];     
    let nonTwoCards = workingHand.filter(c => c.value !== '2');
    let valueMap = {};
    nonTwoCards.forEach(card => { let w = valueWeights[card.value]; if (!valueMap[w]) valueMap[w] = []; valueMap[w].push(card); });
    let uniqueWeights = Object.keys(valueMap).map(Number).sort((a,b) => a - b);
    
    let i = 0;
    while (i < uniqueWeights.length) {
        let currentRun = [uniqueWeights[i]]; let j = i + 1;
        while (j < uniqueWeights.length && uniqueWeights[j] === uniqueWeights[j - 1] + 1) { currentRun.push(uniqueWeights[j]); j++; }
        if (currentRun.length >= 3) {
            let singleStraight = [];
            currentRun.forEach(w => { let pulledCard = valueMap[w].shift(); singleStraight.push(pulledCard); let idx = workingHand.findIndex(c => c.value === pulledCard.value && c.suit === pulledCard.suit); if (idx !== -1) workingHand.splice(idx, 1); });
            straights.push(...singleStraight);
        } else { i++; }
    }

    let groupMap = {};
    workingHand.forEach(card => { if (!groupMap[card.value]) groupMap[card.value] = []; groupMap[card.value].push(card); });
    Object.keys(groupMap).forEach(val => {
        let currentGroup = groupMap[val];
        if (currentGroup.length >= 2) {
            currentGroup.sort((a, b) => suitWeights[a.suit] - suitWeights[b.suit]); heavyGroups.push(...currentGroup);
            currentGroup.forEach(pulledCard => { let idx = workingHand.findIndex(c => c.value === pulledCard.value && c.suit === pulledCard.suit); if (idx !== -1) workingHand.splice(idx, 1); });
        }
    });

    trashCards = [...workingHand].sort((a, b) => getCardWeight(a) - getCardWeight(b));
    players[0] = [...straights, ...heavyGroups, ...trashCards];
    renderGameBoard();
}

function getComboType(selectedCards) {
    let len = selectedCards.length; if (len === 0) return 'Invalid';
    let cards = [...selectedCards].sort((a, b) => valueWeights[a.value] - valueWeights[b.value]);
    if (len === 1) return 'Single';
    if (len === 2) return (cards[0].value === cards[1].value) ? 'Pair' : 'Invalid';
    if (len === 3) return (cards[0].value === cards[1].value && cards[1].value === cards[2].value) ? 'Triple' : 'Invalid';
    if (len === 4 && cards[0].value === cards[1].value && cards[1].value === cards[2].value && cards[2].value === cards[3].value) return 'FourOfAKind';
    
    let isStraight = true;
    for (let i = 0; i < len - 1; i++) { let cv = valueWeights[cards[i].value]; let nv = valueWeights[cards[i+1].value]; if (cv === 15 || nv === 15 || nv - cv !== 1) { isStraight = false; break; } }
    if (isStraight && len >= 3) return 'Straight';

    if (len === 6 || len === 8) {
        let pairCount = len / 2; let isDoubleStraight = true;
        for (let i = 0; i < pairCount; i++) {
            if (cards[i*2].value !== cards[i*2+1].value) { isDoubleStraight = false; break; }
            if (i > 0) { let pV = valueWeights[cards[(i-1)*2].value]; let cV = valueWeights[cards[i*2].value]; if (pV === 15 || cV === 15 || cV - pV !== 1) { isDoubleStraight = false; break; } }
        }
        if (isDoubleStraight) return 'DoubleStraight';
    }
    return 'Invalid';
}

function getComboNameVi(type) { const names = { 'Single': 'Bài rác', 'Pair': 'Đôi', 'Triple': 'Sám cô', 'Straight': 'Sảnh', 'FourOfAKind': 'Tứ quý', 'DoubleStraight': 'Đôi thông' }; return names[type] || 'Lỗi'; }

function canBeat(newCombo, lastCombo) {
    if (lastCombo === null) return true;
    if (newCombo.type === lastCombo.type && newCombo.cards.length === lastCombo.cards.length) return newCombo.highestWeight > lastCombo.highestWeight;
    if (lastCombo.type === 'Single' && Math.floor(lastCombo.highestWeight/10) === 15) {
        if (newCombo.type === 'DoubleStraight' && newCombo.cards.length === 6) return true;
        if (newCombo.type === 'FourOfAKind' || (newCombo.type === 'DoubleStraight' && newCombo.cards.length === 8)) return true;
    }
    if (lastCombo.type === 'Pair' && Math.floor(lastCombo.highestWeight/10) === 15) { if (newCombo.type === 'FourOfAKind' || (newCombo.type === 'DoubleStraight' && newCombo.cards.length === 8)) return true; }
    if (lastCombo.type === 'DoubleStraight' && lastCombo.cards.length === 6) { if (newCombo.type === 'FourOfAKind' || (newCombo.type === 'DoubleStraight' && newCombo.cards.length === 8)) return true; }
    if (lastCombo.type === 'FourOfAKind' && newCombo.type === 'DoubleStraight' && newCombo.cards.length === 8) return true;
    return false;
}

function renderGameBoard(isNewDeal = false) {
    const bottomHandDiv = document.getElementById('player-bottom'); 
    if(!bottomHandDiv) return;
    bottomHandDiv.innerHTML = ""; 
    
    players[0].forEach((card, index) => {
        let cardImg = document.createElement('img'); cardImg.src = `image/${card.imageName}`; cardImg.className = 'card';
        if(isNewDeal) { cardImg.classList.add('deal-animation'); cardImg.style.animationDelay = `${index * 0.04}s`; }
        cardImg.dataset.index = index; 
        cardImg.onclick = function() { 
            if (currentTurn === 0 && !passedPlayers.includes(0)) cardImg.classList.toggle('selected'); 
        };
        bottomHandDiv.appendChild(cardImg);
    });

    if(document.getElementById('bot-left-count')) document.getElementById('bot-left-count').innerText = `${players[1].length} lá`;
    if(document.getElementById('bot-top-count')) document.getElementById('bot-top-count').innerText = `${players[2].length} lá`;
    if(document.getElementById('bot-right-count')) document.getElementById('bot-right-count').innerText = `${players[3].length} lá`;
    
    if(document.getElementById('bot-left-card')) renderBotPlaceholderCard('bot-left-card', players[1].length); 
    if(document.getElementById('bot-top-card')) renderBotPlaceholderCard('bot-top-card', players[2].length); 
    if(document.getElementById('bot-right-card')) renderBotPlaceholderCard('bot-right-card', players[3].length);
}

function renderBotPlaceholderCard(divId, count) {
    let div = document.getElementById(divId); 
    if(!div) return;
    div.innerHTML = "";
    if (count > 0) { 
        let img = document.createElement('img'); img.src = `image/card_back.png`; img.className = 'card'; div.appendChild(img); 
    } else { 
        div.innerHTML = `<span style="color:#ff1744;font-weight:bold;">HẾT</span>`; 
    }
}