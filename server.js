const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http, { cors: { origin: "*" } });
const path = require('path');

app.use(express.static(__dirname));

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// --- HỆ THỐNG ĐỊNH LƯỢNG VÀ PHÂN TÍCH TAY BÀI AI ---
const valueWeights = { '3':3, '4':4, '5':5, '6':6, '7':7, '8':8, '9':9, '10':10, 'jack':11, 'queen':12, 'king':13, 'ace':14, '2':15 };
const suitWeights = { 'spades': 1, 'clubs': 2, 'diamonds': 3, 'hearts': 4 };

function getCardWeight(card) { 
    return valueWeights[card.value] * 10 + suitWeights[card.suit]; 
}

// BỘ NÃO AI QUÉT VÀ PHÂN TÍCH TỔ HỢP TRÊN TAY BOT
function analyzeBotHand(cards) {
    let sorted = [...cards].sort((a, b) => getCardWeight(a) - getCardWeight(b));
    let analyses = { singles: [], pairs: [], triples: [], fourOfAKinds: [], straights: [] };

    // 1. Tìm Tứ quý, Ba, Đôi
    let groups = {};
    sorted.forEach(c => { groups[c.value] = groups[c.value] || []; groups[c.value].push(c); });
    
    Object.keys(groups).forEach(val => {
        let g = groups[val];
        if (g.length === 4) analyses.fourOfAKinds.push(g);
        else if (g.length === 3) analyses.triples.push(g);
        else if (g.length === 2) analyses.pairs.push(g);
    });

    // 2. Tìm sảnh (Bỏ quân 2 ra ngoài)
    let nonTwos = sorted.filter(c => c.value !== '2');
    let uniqueValues = [];
    let valMap = {};
    nonTwos.forEach(c => {
        if (!valMap[c.value]) {
            valMap[c.value] = c;
            uniqueValues.push(valueWeights[c.value]);
        }
    });
    uniqueValues.sort((a, b) => a - b);

    let i = 0;
    while (i < uniqueValues.length) {
        let run = [uniqueValues[i]];
        let j = i + 1;
        while (j < uniqueValues.length && uniqueValues[j] === uniqueValues[j-1] + 1) {
            run.push(uniqueValues[j]);
            j++;
        }
        if (run.length >= 3) {
            let straightCards = run.map(w => {
                let vStr = Object.keys(valueWeights).find(k => valueWeights[k] === w);
                return valMap[vStr];
            });
            analyses.straights.push(straightCards);
            i = j;
        } else {
            i++;
        }
    }

    // 3. Những lá còn lại bị xếp vào hàng bài rác (Singles)
    sorted.forEach(c => {
        let inCombo = false;
        if (c.value === '2') { analyses.singles.push(c); return; } // Heo tính riêng
        if (analyses.fourOfAKinds.some(g => g.includes(c))) inCombo = true;
        if (analyses.triples.some(g => g.includes(c))) inCombo = true;
        if (analyses.pairs.some(g => g.includes(c))) inCombo = true;
        if (analyses.straights.some(s => s.includes(c))) inCombo = true;
        if (!inCombo) analyses.singles.push(c);
    });

    return analyses;
}

const rooms = {};

io.on('connection', (socket) => {
    console.log(`Người chơi mới kết nối: ${socket.id}`);

    // TẠO PHÒNG
    socket.on('create_room', (data) => {
        const roomId = 'ROOM-' + Math.floor(1000 + Math.random() * 9000); 
        rooms[roomId] = {
            id: roomId,
            isPublic: data.isPublic,
            players: [{ id: socket.id, name: data.playerName, isHost: true, isBot: false, rank: 0 }],
            isPlaying: false,
            rankings: []
        };
        socket.join(roomId);
        socket.emit('update_waiting_room', rooms[roomId]);
        broadcastPublicRooms();
    });

    // VÀO PHÒNG
    socket.on('join_room', (data) => {
        const room = rooms[data.roomId];
        if (!room) return socket.emit('error_msg', 'Mã phòng không tồn tại!');
        if (room.isPlaying) return socket.emit('error_msg', 'Ván đấu đã bắt đầu!');
        if (room.players.length >= 4) return socket.emit('error_msg', 'Sòng đã đầy 4/4!');

        room.players.push({ id: socket.id, name: data.playerName, isHost: false, isBot: false, rank: 0 });
        socket.join(data.roomId);
        
        io.to(data.roomId).emit('update_waiting_room', room);
        broadcastPublicRooms();
    });

    // BẮT ĐẦU VÁN ĐẤU ONLINE
    socket.on('start_game', (data) => {
        const room = rooms[data.roomId];
        if (room) {
            room.isPlaying = true;
            room.rankings = [];

            const currentPlayers = room.players.length;
            for (let i = currentPlayers; i < 4; i++) {
                room.players.push({
                    id: 'BOT_' + Math.random().toString(36).substr(2, 9),
                    name: 'AI (Thần Bài ' + (i - currentPlayers + 1) + ')',
                    isHost: false,
                    isBot: true,
                    rank: 0
                });
            }

            const suits = ['spades', 'clubs', 'diamonds', 'hearts'];
            const values = ['3', '4', '5', '6', '7', '8', '9', '10', 'jack', 'queen', 'king', 'ace', '2'];
            let deck = [];
            for (let v of values) for (let s of suits) deck.push({ value: v, suit: s, imageName: `${v}_of_${s}.png` });
            for (let i = deck.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [deck[i], deck[j]] = [deck[j], deck[i]];
            }

            room.players.forEach(p => { p.cards = []; p.rank = 0; }); 
            for (let i = 0; i < 13; i++) {
                for (let p = 0; p < 4; p++) {
                    if (deck.length > 0) room.players[p].cards.push(deck.pop());
                }
            }

            room.currentTurn = 0;
            for (let p = 0; p < 4; p++) {
                if (room.players[p].cards.some(c => c.value === '3' && c.suit === 'spades')) {
                    room.currentTurn = p; break;
                }
            }
            
            room.passedPlayers = [];
            room.lastPlayerToPlay = -1;
            room.lastPlayCombo = null;

            io.to(data.roomId).emit('game_started', room);
            broadcastPublicRooms();

            if (room.players[room.currentTurn].isBot) {
                setTimeout(() => playSmartBotTurn(room), 1500);
            }
        }
    });

    // NGƯỜI CHƠI ĐÁNH BÀI
    socket.on('play_cards', (data) => {
        const room = rooms[data.roomId];
        if (!room) return;

        const pIdx = room.players.findIndex(p => p.id === socket.id);
        if (pIdx !== room.currentTurn || room.players[pIdx].isBot || room.players[pIdx].rank !== 0) return; 

        const player = room.players[pIdx];
        const playedCards = data.combo.cards;

        player.cards = player.cards.filter(c => !playedCards.some(pc => pc.value === c.value && pc.suit === c.suit));
        room.lastPlayCombo = data.combo;
        room.lastPlayerToPlay = pIdx;

        io.to(room.id).emit('cards_played', { combo: data.combo, playerIndex: pIdx });
        triggerSFX(room, data.combo);
        checkWinner(room, pIdx);
    });

    // NGƯỜI CHƠI BỎ LƯỢT
    socket.on('pass_turn', (data) => {
        const room = rooms[data.roomId];
        if (!room) return;

        const pIdx = room.players.findIndex(p => p.id === socket.id);
        if (pIdx !== room.currentTurn || room.players[pIdx].isBot || room.players[pIdx].rank !== 0) return;

        if (!room.passedPlayers.includes(pIdx)) room.passedPlayers.push(pIdx);
        advanceTurn(room);
    });

    // ========================================================
    // THUẬT TOÁN ĐÁNH KHÔN NGOAN CỦA AI THẦN BÀI V3
    // ========================================================
    function playSmartBotTurn(room) {
        if (!room.isPlaying) return;
        const bot = room.players[room.currentTurn];
        if (!bot || !bot.isBot || bot.rank !== 0) return;

        let ai = analyzeBotHand(bot.cards);
        let playedCombo = null;

        // TRƯỜNG HỢP 1: BOT ĐƯỢC ĐÁNH TỰ DO (CƯỚP CÁI)
        if (!room.lastPlayCombo) {
            if (ai.singles.length > 0 && ai.singles[0].value !== '2') {
                // Ưu tiên tống khứ lá bài rác nhỏ nhất trước (Giữ lại Heo)
                let c = ai.singles[0];
                playedCombo = { type: 'Single', cards: [c], highestWeight: getCardWeight(c) };
            } else if (ai.straights.length > 0) {
                // Đánh cái sảnh nhỏ nhất ra hù thiên hạ
                let s = ai.straights[0];
                let sortedS = [...s].sort((a,b) => getCardWeight(a) - getCardWeight(b));
                playedCombo = { type: 'Straight', cards: s, highestWeight: getCardWeight(sortedS[sortedS.length-1]) };
            } else if (ai.pairs.length > 0) {
                // Xuất đôi nhỏ nhất
                let p = ai.pairs[0];
                let w = Math.max(getCardWeight(p[0]), getCardWeight(p[1]));
                playedCombo = { type: 'Pair', cards: p, highestWeight: w };
            } else {
                // Bí quá, còn toàn Heo hoặc bộ to thì lôi lá nhỏ nhất ra vứt bừa
                let c = bot.cards[0];
                playedCombo = { type: 'Single', cards: [c], highestWeight: getCardWeight(c) };
            }
        } 
        // TRƯỜNG HỢP 2: BOT BỊ CHẶN BÀI (PHẢI GIẢI ĐÈ)
        else {
            let type = room.lastPlayCombo.type;
            let targetW = room.lastPlayCombo.highestWeight;

            if (type === 'Single') {
                // Tư duy AI: Tìm trong đống rác xem có con nào đè được không, né xé Đôi xé Sảnh
                let card = ai.singles.find(c => getCardWeight(c) > targetW);
                
                // Nếu rác không đỡ được mà đối thủ đánh cao (Át), cân nhắc lôi Heo rác ra chặt hạ cướp cái!
                if (!card) {
                    card = bot.cards.find(c => c.value === '2' && getCardWeight(c) > targetW);
                }
                // Nếu không có heo, bí quá mới chấp nhận xé đôi nhỏ ra đỡ (chỉ xé khi bài sắp về đích)
                if (!card && bot.cards.length <= 4) {
                    card = bot.cards.find(c => getCardWeight(c) > targetW);
                }

                if (card) playedCombo = { type: 'Single', cards: [card], highestWeight: getCardWeight(card) };
            } 
            else if (type === 'Pair') {
                // Tìm đôi sạch trong bộ để đè, không xé bậy
                let pair = ai.pairs.find(p => Math.max(getCardWeight(p[0]), getCardWeight(p[1])) > targetW);
                if (pair) {
                    let w = Math.max(getCardWeight(pair[0]), getCardWeight(pair[1]));
                    playedCombo = { type: 'Pair', cards: pair, highestWeight: w };
                }
            } 
            else if (type === 'Triple') {
                let triple = ai.triples.find(t => Math.max(getCardWeight(t[0]), getCardWeight(t[1]), getCardWeight(t[2])) > targetW);
                if (triple) {
                    let w = Math.max(getCardWeight(triple[0]), getCardWeight(triple[1]), getCardWeight(triple[2]));
                    playedCombo = { type: 'Triple', cards: triple, highestWeight: w };
                }
            }
        }

        // TIẾN HÀNH TRỪ BÀI VÀ PHÁT LỆNH ONLINE
        if (playedCombo) {
            bot.cards = bot.cards.filter(c => !playedCombo.cards.some(pc => pc.value === c.value && pc.suit === c.suit));
            room.lastPlayCombo = playedCombo;
            room.lastPlayerToPlay = room.currentTurn;
            
            io.to(room.id).emit('cards_played', { combo: playedCombo, playerIndex: room.currentTurn });
            triggerSFX(room, playedCombo);
            checkWinner(room, room.currentTurn);
        } else {
            // Không có bài ngon để chặn -> AI chấp nhận bỏ lượt tích bài làm đại sự
            if (!room.passedPlayers.includes(room.currentTurn)) room.passedPlayers.push(room.currentTurn);
            advanceTurn(room);
        }
    }

    // --- HỆ THỐNG KIỂM TRA THỨ HẠNG VÀ CHUYỂN VÒNG ---
    function checkWinner(room, pIdx) {
        const player = room.players[pIdx];
        if (player.cards.length === 0 && player.rank === 0) {
            room.rankings.push(player);
            player.rank = room.rankings.length;
            if (!room.passedPlayers.includes(pIdx)) room.passedPlayers.push(pIdx);
        }

        const activePlayers = room.players.filter(p => p.rank === 0);
        if (activePlayers.length <= 1) {
            if (activePlayers.length === 1) {
                activePlayers[0].rank = 4;
                room.rankings.push(activePlayers[0]);
            }
            io.to(room.id).emit('game_over_rankings', room.rankings);
            room.isPlaying = false;
            setTimeout(() => {
                room.players = room.players.filter(p => !p.isBot);
                io.to(room.id).emit('update_waiting_room', room);
            }, 6000);
            return;
        }
        advanceTurn(room);
    }

    function advanceTurn(room) {
        let nextTurn = room.currentTurn;
        let loops = 0;
        do {
            nextTurn = (nextTurn + 1) % 4;
            loops++;
        } while ((room.passedPlayers.includes(nextTurn) || room.players[nextTurn].rank !== 0) && loops < 10);
        
        room.currentTurn = nextTurn;
        const playersInRound = room.players.filter(p => !room.passedPlayers.includes(room.players.indexOf(p)) && p.rank === 0).length;

        if (playersInRound <= 1) {
            room.passedPlayers = [];
            room.lastPlayCombo = null;
            if (room.lastPlayerToPlay !== -1 && room.players[room.lastPlayerToPlay].rank === 0) {
                room.currentTurn = room.lastPlayerToPlay;
            } else {
                let newStarter = (room.lastPlayerToPlay + 1) % 4;
                while(room.players[newStarter].rank !== 0) { newStarter = (newStarter + 1) % 4; }
                room.currentTurn = newStarter;
            }
        }

        io.to(room.id).emit('game_updated', room);

        if (room.players[room.currentTurn].isBot && room.players[room.currentTurn].rank === 0) {
            setTimeout(() => playSmartBotTurn(room), 1500);
        }
    }

    function triggerSFX(room, combo) {
        let sfx = 'sound-click';
        if (combo.type === 'FourOfAKind') sfx = 'sound-tuquy';
        else if (combo.type === 'DoubleStraight') sfx = 'sound-doithong';
        else if (combo.type === 'Straight') sfx = 'sound-sanh';
        else if (combo.cards.some(c => c.value === '2')) sfx = 'sound-heo';
        io.to(room.id).emit('play_sfx_trigger', { sfx: sfx });
    }

    socket.on('disconnect', () => handlePlayerLeave(socket));
    socket.on('leave_room', () => handlePlayerLeave(socket));
    function handlePlayerLeave(sock) { /* Giữ nguyên logic cũ */ }
    function broadcastPublicRooms() { const publicRooms = Object.values(rooms).filter(r => r.isPublic && !r.isPlaying); io.emit('room_list_update', publicRooms); }
});

http.listen(3000, () => {
    console.log('=== SÒNG BÀI V3 LÊN ĐÈN: ĐÃ NÂNG CẤP AI THẦN BÀI THÔNG MINH ===');
});