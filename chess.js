// ════════════════════════════════════════════════
//  CHESS MASTER – Complete Chess Engine + UI
// ════════════════════════════════════════════════

const PIECES = {
  wK:'♔', wQ:'♕', wR:'♖', wB:'♗', wN:'♘', wP:'♙',
  bK:'♚', bQ:'♛', bR:'♜', bB:'♝', bN:'♞', bP:'♟'
};
const PIECE_VALUES = { K:0, Q:9, R:5, B:3, N:3, P:1 };

// ─── Game State ───────────────────────────────
let board = [];
let currentTurn = 'w';
let selectedSq = null;
let legalMoves = [];
let lastMove = null;
let moveHistory = [];
let capturedByWhite = [];
let capturedByBlack = [];
let flipped = false;
let gameActive = true;

// Castling rights: [wK-side, wQ-side, bK-side, bQ-side]
let castlingRights = { wK: true, wQ: true, bK: true, bQ: true };
let enPassantTarget = null; // [row, col] or null

// Timers
let timers = { w: 600, b: 600 };
let activeTimer = null;

// ─── Init Board ───────────────────────────────
function initBoard() {
  board = Array.from({length:8}, () => Array(8).fill(null));
  const backRow = ['R','N','B','Q','K','B','N','R'];
  for(let c=0;c<8;c++){
    board[0][c] = 'b'+backRow[c];
    board[1][c] = 'bP';
    board[6][c] = 'wP';
    board[7][c] = 'w'+backRow[c];
  }
}

// ─── New Game ─────────────────────────────────
function newGame() {
  initBoard();
  currentTurn = 'w';
  selectedSq = null;
  legalMoves = [];
  lastMove = null;
  moveHistory = [];
  capturedByWhite = [];
  capturedByBlack = [];
  castlingRights = { wK:true, wQ:true, bK:true, bQ:true };
  enPassantTarget = null;
  gameActive = true;
  timers = { w:600, b:600 };
  clearInterval(activeTimer);
  startTimer();
  renderBoard();
  updateStatus('White\'s turn to move');
  updateMoveHistory();
  updateCaptured();
  updateScores();
  document.getElementById('gameOverModal').classList.add('hidden');
}

// ─── Coordinate helpers ───────────────────────
function toAlgebraic(r, c) {
  return 'abcdefgh'[c] + (8 - r);
}

// ─── Move Generation ──────────────────────────
function getLegalMoves(r, c) {
  const piece = board[r][c];
  if (!piece) return [];
  const color = piece[0];
  const type  = piece[1];
  let moves = [];

  const inBounds = (r,c) => r>=0&&r<8&&c>=0&&c<8;
  const isEnemy  = (r,c,col) => board[r][c] && board[r][c][0] !== col;
  const isEmpty  = (r,c) => !board[r][c];

  const slide = (dirs) => {
    for(const [dr,dc] of dirs){
      let nr=r+dr, nc=c+dc;
      while(inBounds(nr,nc)){
        if(isEmpty(nr,nc)) moves.push([nr,nc]);
        else { if(isEnemy(nr,nc,color)) moves.push([nr,nc]); break; }
        nr+=dr; nc+=dc;
      }
    }
  };
  const jump = (dests) => {
    for(const [dr,dc] of dests){
      const nr=r+dr, nc=c+dc;
      if(inBounds(nr,nc) && (!board[nr][nc] || isEnemy(nr,nc,color))) moves.push([nr,nc]);
    }
  };

  if(type==='R') slide([[0,1],[0,-1],[1,0],[-1,0]]);
  if(type==='B') slide([[1,1],[1,-1],[-1,1],[-1,-1]]);
  if(type==='Q') slide([[0,1],[0,-1],[1,0],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1]]);
  if(type==='N') jump([[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]);
  if(type==='K') {
    jump([[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]);
    // Castling
    if(color==='w' && r===7 && c===4) {
      if(castlingRights.wK && isEmpty(7,5) && isEmpty(7,6) && board[7][7]==='wR')
        moves.push([7,6,'castle']);
      if(castlingRights.wQ && isEmpty(7,3) && isEmpty(7,2) && isEmpty(7,1) && board[7][0]==='wR')
        moves.push([7,2,'castle']);
    }
    if(color==='b' && r===0 && c===4) {
      if(castlingRights.bK && isEmpty(0,5) && isEmpty(0,6) && board[0][7]==='bR')
        moves.push([0,6,'castle']);
      if(castlingRights.bQ && isEmpty(0,3) && isEmpty(0,2) && isEmpty(0,1) && board[0][0]==='bR')
        moves.push([0,2,'castle']);
    }
  }
  if(type==='P') {
    const dir = color==='w' ? -1 : 1;
    const startRow = color==='w' ? 6 : 1;
    // Forward
    if(inBounds(r+dir,c) && isEmpty(r+dir,c)){
      moves.push([r+dir,c]);
      if(r===startRow && isEmpty(r+2*dir,c)) moves.push([r+2*dir,c,'double']);
    }
    // Captures
    for(const dc of [-1,1]){
      const nr=r+dir, nc=c+dc;
      if(inBounds(nr,nc)){
        if(isEnemy(nr,nc,color)) moves.push([nr,nc]);
        // En passant
        if(enPassantTarget && nr===enPassantTarget[0] && nc===enPassantTarget[1])
          moves.push([nr,nc,'enpassant']);
      }
    }
  }

  // Filter moves that leave own king in check
  moves = moves.filter(([nr,nc,flag]) => !moveLeavesKingInCheck(r,c,nr,nc,flag,color));
  return moves;
}

function moveLeavesKingInCheck(fr,fc,tr,tc,flag,color) {
  const saved = JSON.parse(JSON.stringify(board));
  const savedEP = enPassantTarget;

  // Simulate move
  board[tr][tc] = board[fr][fc];
  board[fr][fc] = null;
  if(flag==='enpassant'){
    const dir = color==='w' ? 1 : -1;
    board[tr+dir][tc] = null;
  }
  if(flag==='castle'){
    if(tc===6){ board[tr][5]=board[tr][7]; board[tr][7]=null; }
    else      { board[tr][3]=board[tr][0]; board[tr][0]=null; }
  }

  const inCheck = isKingInCheck(color);
  board = saved;
  enPassantTarget = savedEP;
  return inCheck;
}

function isKingInCheck(color) {
  // Find king
  let kr=-1, kc=-1;
  for(let r=0;r<8;r++) for(let c=0;c<8;c++)
    if(board[r][c]===(color+'K')){ kr=r; kc=c; }
  if(kr===-1) return false;
  return isSquareAttacked(kr, kc, color);
}

function isSquareAttacked(r, c, byOpponent) {
  const opp = byOpponent==='w' ? 'b' : 'w';
  for(let fr=0;fr<8;fr++) for(let fc=0;fc<8;fc++){
    const p = board[fr][fc];
    if(!p || p[0]!==opp) continue;
    const rawMoves = getRawMoves(fr,fc,opp);
    if(rawMoves.some(([mr,mc])=>mr===r&&mc===c)) return true;
  }
  return false;
}

function getRawMoves(r, c, color) {
  const type = board[r][c][1];
  let moves = [];
  const inBounds = (r,c) => r>=0&&r<8&&c>=0&&c<8;
  const isEmpty  = (r,c) => !board[r][c];
  const isEnemy  = (r,c,col) => board[r][c] && board[r][c][0] !== col;
  const slide = (dirs) => {
    for(const [dr,dc] of dirs){
      let nr=r+dr, nc=c+dc;
      while(inBounds(nr,nc)){
        moves.push([nr,nc]);
        if(!isEmpty(nr,nc)) break;
        nr+=dr; nc+=dc;
      }
    }
  };
  const jump = (dests) => {
    for(const [dr,dc] of dests){
      const nr=r+dr, nc=c+dc;
      if(inBounds(nr,nc)) moves.push([nr,nc]);
    }
  };
  if(type==='R') slide([[0,1],[0,-1],[1,0],[-1,0]]);
  if(type==='B') slide([[1,1],[1,-1],[-1,1],[-1,-1]]);
  if(type==='Q') slide([[0,1],[0,-1],[1,0],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1]]);
  if(type==='N') jump([[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]);
  if(type==='K') jump([[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]);
  if(type==='P') {
    const dir = color==='w' ? -1 : 1;
    for(const dc of [-1,1]) if(inBounds(r+dir,c+dc)) moves.push([r+dir,c+dc]);
  }
  return moves;
}

function hasAnyLegalMove(color) {
  for(let r=0;r<8;r++) for(let c=0;c<8;c++){
    const p = board[r][c];
    if(p && p[0]===color && getLegalMoves(r,c).length>0) return true;
  }
  return false;
}

// ─── Make Move ────────────────────────────────
function makeMove(fr, fc, tr, tc, flag, promoChoice) {
  const piece = board[fr][fc];
  const captured = board[tr][tc];
  const color = piece[0];
  const type  = piece[1];

  // Build algebraic notation
  let notation = '';

  // Capture en passant
  if(flag==='enpassant'){
    const dir = color==='w' ? 1 : -1;
    captureRecord(board[tr+dir][tc], color);
    board[tr+dir][tc] = null;
    notation = 'abcdefgh'[fc]+'x'+toAlgebraic(tr,tc)+' e.p.';
  }

  // Castling
  if(flag==='castle'){
    if(tc===6){ board[tr][5]=board[tr][7]; board[tr][7]=null; notation='O-O'; }
    else      { board[tr][3]=board[tr][0]; board[tr][0]=null; notation='O-O-O'; }
  }

  // Normal capture
  if(captured && flag!=='enpassant'){
    captureRecord(captured, color);
    if(!notation) notation = (type!=='P'?type:'abcdefgh'[fc])+'x'+toAlgebraic(tr,tc);
  }

  if(!notation) notation = (type==='P'?'':''+type)+toAlgebraic(tr,tc);

  // Move piece
  board[tr][tc] = piece;
  board[fr][fc] = null;

  // Pawn double push → en passant target
  enPassantTarget = null;
  if(type==='P' && Math.abs(tr-fr)===2){
    enPassantTarget = [(fr+tr)/2, fc];
  }

  // Update castling rights
  if(type==='K'){ castlingRights[color+'K']=false; castlingRights[color+'Q']=false; }
  if(type==='R'){
    if(fr===7&&fc===0) castlingRights.wQ=false;
    if(fr===7&&fc===7) castlingRights.wK=false;
    if(fr===0&&fc===0) castlingRights.bQ=false;
    if(fr===0&&fc===7) castlingRights.bK=false;
  }

  // Promotion
  if(type==='P' && (tr===0||tr===7)){
    const promo = promoChoice || 'Q';
    board[tr][tc] = color + promo;
    notation += '='+promo;
  }

  // Record
  lastMove = {fr,fc,tr,tc};
  currentTurn = currentTurn==='w' ? 'b' : 'w';

  // Check / checkmate / stalemate
  const oppColor = currentTurn;
  const inCheck = isKingInCheck(oppColor);
  const anyMove = hasAnyLegalMove(oppColor);

  if(!anyMove){
    if(inCheck){
      notation += '#';
      moveHistory.push({color:color, text:notation});
      updateMoveHistory();
      setTimeout(()=>endGame(color), 200);
    } else {
      notation += ' ½';
      moveHistory.push({color:color, text:notation});
      updateMoveHistory();
      setTimeout(()=>endGame('draw'), 200);
    }
  } else {
    if(inCheck) notation += '+';
    moveHistory.push({color:color, text:notation});
    updateStatus((oppColor==='w'?'White':'Black')+'\'s turn'+(inCheck?' — Check!':''));
    updateMoveHistory();
  }

  updateCaptured();
  updateScores();
}

function captureRecord(piece, capturedBy) {
  if(capturedBy==='w') capturedByWhite.push(piece);
  else capturedByBlack.push(piece);
}

// ─── UI Click Handler ─────────────────────────
function handleSquareClick(displayRow, displayCol) {
  if(!gameActive) return;
  const [r, c] = flipped ? [7-displayRow, 7-displayCol] : [displayRow, displayCol];
  const piece = board[r][c];

  if(selectedSq){
    const [sr, sc] = selectedSq;
    const match = legalMoves.find(([mr,mc])=>mr===r&&mc===c);
    if(match){
      const flag = match[2];
      const movingPiece = board[sr][sc];
      // Check if promotion
      if(movingPiece[1]==='P' && (r===0||r===7)){
        showPromotion(movingPiece[0], ()=>{}, sr, sc, r, c, flag);
        return;
      }
      makeMove(sr, sc, r, c, flag);
      selectedSq = null; legalMoves = [];
      renderBoard(); return;
    }
    // Deselect or select new piece
    if(piece && piece[0]===currentTurn){
      selectedSq=[r,c]; legalMoves=getLegalMoves(r,c); renderBoard(); return;
    }
    selectedSq=null; legalMoves=[]; renderBoard(); return;
  }

  if(piece && piece[0]===currentTurn){
    selectedSq=[r,c]; legalMoves=getLegalMoves(r,c); renderBoard();
  }
}

// ─── Promotion Modal ──────────────────────────
function showPromotion(color, cb, fr, fc, tr, tc, flag) {
  const modal = document.getElementById('promotionModal');
  const choices = document.getElementById('promotionChoices');
  choices.innerHTML = '';
  const options = ['Q','R','B','N'];
  for(const p of options){
    const btn = document.createElement('button');
    btn.className = 'promo-btn';
    btn.textContent = PIECES[color+p];
    btn.style.color = color==='w' ? '#fff' : '#1a1a2e';
    btn.onclick = () => {
      modal.classList.add('hidden');
      makeMove(fr,fc,tr,tc,flag,p);
      selectedSq=null; legalMoves=[];
      renderBoard();
    };
    choices.appendChild(btn);
  }
  modal.classList.remove('hidden');
}

// ─── Game Over ────────────────────────────────
function endGame(winner) {
  gameActive = false;
  clearInterval(activeTimer);
  const modal = document.getElementById('gameOverModal');
  const icon  = document.getElementById('gameOverIcon');
  const title = document.getElementById('gameOverTitle');
  const msg   = document.getElementById('gameOverMsg');
  if(winner==='draw'){
    icon.textContent='⚖'; title.textContent='Stalemate!'; msg.textContent='It\'s a draw!';
  } else {
    icon.textContent = winner==='w'?'♔':'♚';
    title.textContent='Checkmate!';
    msg.textContent = (winner==='w'?'White':'Black')+' wins!';
  }
  modal.classList.remove('hidden');
}

// ─── Render ───────────────────────────────────
function renderBoard() {
  const cb = document.getElementById('chessboard');
  cb.innerHTML = '';

  const selectedSet = new Set(legalMoves.map(([r,c])=>r+','+c));
  const captureSet  = new Set(legalMoves.filter(([r,c])=>board[r][c]||(enPassantTarget&&r===enPassantTarget[0]&&c===enPassantTarget[1])).map(([r,c])=>r+','+c));

  for(let dr=0;dr<8;dr++){
    for(let dc=0;dc<8;dc++){
      const [r,c] = flipped ? [7-dr, 7-dc] : [dr, dc];
      const sq = document.createElement('div');
      sq.className = 'sq ' + ((r+c)%2===0?'light':'dark');

      // Highlights
      if(selectedSq && selectedSq[0]===r && selectedSq[1]===c) sq.classList.add('selected');
      if(lastMove && ((lastMove.fr===r&&lastMove.fc===c)||(lastMove.tr===r&&lastMove.tc===c))) sq.classList.add('last-move');

      // Check highlight
      if(isKingInCheck(currentTurn)){
        for(let i=0;i<8;i++) for(let j=0;j<8;j++)
          if(board[i][j]===(currentTurn+'K') && i===r && j===c) sq.classList.add('in-check');
      }

      const key = r+','+c;
      if(selectedSet.has(key)){
        if(captureSet.has(key)) sq.classList.add('legal-capture');
        else sq.classList.add('legal-move');
      }

      const piece = board[r][c];
      if(piece){
        const p = document.createElement('span');
        p.className = 'piece ' + (piece[0]==='w'?'white':'black');
        p.textContent = PIECES[piece];
        sq.appendChild(p);
      }

      sq.dataset.r = dr;
      sq.dataset.c = dc;
      sq.addEventListener('click', ()=>handleSquareClick(dr, dc));
      cb.appendChild(sq);
    }
  }

  renderCoords();
}

function renderCoords() {
  const left = document.getElementById('coordsLeft');
  const bottom = document.getElementById('coordsBottom');
  left.innerHTML = '';
  bottom.innerHTML = '';

  for(let i=0;i<8;i++){
    const n = flipped ? i+1 : 8-i;
    const el = document.createElement('div');
    el.className = 'coord-label-row';
    el.textContent = n;
    left.appendChild(el);
  }
  for(let i=0;i<8;i++){
    const l = flipped ? 'hgfedcba'[i] : 'abcdefgh'[i];
    const el = document.createElement('div');
    el.className = 'coord-label';
    el.textContent = l;
    bottom.appendChild(el);
  }
}

// ─── Move History ─────────────────────────────
function updateMoveHistory() {
  const list = document.getElementById('moveList');
  list.innerHTML = '';
  for(let i=0;i<moveHistory.length;i+=2){
    const pair = document.createElement('div');
    pair.className = 'move-pair';
    const num = document.createElement('span');
    num.className = 'move-num';
    num.textContent = (Math.floor(i/2)+1)+'.';
    pair.appendChild(num);
    const w = document.createElement('span');
    w.className = 'move-entry';
    w.textContent = moveHistory[i].text;
    pair.appendChild(w);
    if(moveHistory[i+1]){
      const b = document.createElement('span');
      b.className = 'move-entry';
      b.textContent = moveHistory[i+1].text;
      pair.appendChild(b);
    }
    list.appendChild(pair);
  }
  list.scrollTop = list.scrollHeight;
}

// ─── Captured Pieces ──────────────────────────
function updateCaptured() {
  document.getElementById('capturedByBlack').textContent =
    capturedByWhite.map(p=>PIECES[p]||'').join('');
  document.getElementById('capturedByWhite').textContent =
    capturedByBlack.map(p=>PIECES[p]||'').join('');
}

// ─── Scores ───────────────────────────────────
function scoreFor(captured) {
  return captured.reduce((s,p)=>s+(PIECE_VALUES[p[1]]||0),0);
}
function updateScores() {
  document.getElementById('whiteScore').textContent = scoreFor(capturedByWhite);
  document.getElementById('blackScore').textContent = scoreFor(capturedByBlack);
}

// ─── Status ───────────────────────────────────
function updateStatus(msg){ document.getElementById('statusMsg').textContent = msg; }

// ─── Timer ────────────────────────────────────
function startTimer() {
  clearInterval(activeTimer);
  activeTimer = setInterval(()=>{
    if(!gameActive) return clearInterval(activeTimer);
    timers[currentTurn]--;
    renderTimers();
    if(timers[currentTurn]<=0){
      clearInterval(activeTimer);
      endGame(currentTurn==='w'?'b':'w');
    }
  }, 1000);
}

function renderTimers() {
  const fmt = s => `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
  const wEl = document.getElementById('whiteTimer');
  const bEl = document.getElementById('blackTimer');
  wEl.textContent = fmt(timers.w);
  bEl.textContent = fmt(timers.b);
  wEl.className = 'timer' + (currentTurn==='w'?' active':'') + (timers.w<=30?' low':'');
  bEl.className = 'timer' + (currentTurn==='b'?' active':'') + (timers.b<=30?' low':'');
}

// ─── Undo ─────────────────────────────────────
// Simple: restart and replay all but last move
function undoMove() {
  if(moveHistory.length===0) return;
  // We keep a full snapshot history for undo
  if(snapshots.length > 1){
    snapshots.pop();
    const prev = snapshots[snapshots.length-1];
    board = JSON.parse(JSON.stringify(prev.board));
    currentTurn = prev.turn;
    castlingRights = {...prev.castling};
    enPassantTarget = prev.ep;
    lastMove = prev.lastMove;
    moveHistory = [...prev.history];
    capturedByWhite = [...prev.capW];
    capturedByBlack = [...prev.capB];
    gameActive = true;
    renderBoard();
    updateMoveHistory();
    updateCaptured();
    updateScores();
    updateStatus((currentTurn==='w'?'White':'Black')+'\'s turn to move');
  }
}

// Snapshot stack for undo
let snapshots = [];
function saveSnapshot() {
  snapshots.push({
    board: JSON.parse(JSON.stringify(board)),
    turn: currentTurn,
    castling: {...castlingRights},
    ep: enPassantTarget,
    lastMove: lastMove ? {...lastMove} : null,
    history: [...moveHistory],
    capW: [...capturedByWhite],
    capB: [...capturedByBlack],
  });
}

// Patch makeMove to save snapshot before each move
const _origMakeMove = makeMove;
window.makeMove = function(fr,fc,tr,tc,flag,promo){
  saveSnapshot();
  _origMakeMove(fr,fc,tr,tc,flag,promo);
};

// ─── Button Bindings ──────────────────────────
document.getElementById('newGameBtn').addEventListener('click', ()=>{
  snapshots=[];
  newGame();
  saveSnapshot();
});
document.getElementById('undoBtn').addEventListener('click', undoMove);
document.getElementById('flipBtn').addEventListener('click', ()=>{
  flipped = !flipped;
  renderBoard();
});

// ─── Boot ─────────────────────────────────────
newGame();
saveSnapshot();