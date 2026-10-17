
const socket = io();
const chess = new Chess();

const boardElement = document.querySelector(".chessboard");
const statusElement = document.querySelector("#status");
const joinForm = document.querySelector("#joinForm");
const usernameInput = document.querySelector("#username");
const joinButton = document.querySelector("#joinButton");

let playerRole = null;
let draggedPiece = null;
let sourceSquare = null;
let hasJoined = false;

const pieces = {
    w: { p: "♙", n: "♘", b: "♗", r: "♖", q: "♕", k: "♔" },
    b: { p: "♟", n: "♞", b: "♝", r: "♜", q: "♛", k: "♚" }
};

function renderBoard() {
    boardElement.innerHTML = "";

    chess.board().forEach((row, rowIndex) => {
        row.forEach((piece, colIndex) => {
            const square = document.createElement("div");

            square.className = "square " +
                ((rowIndex + colIndex) % 2 === 0 ? "light" : "dark");

            square.dataset.row = rowIndex;
            square.dataset.col = colIndex;

            if (piece) {
                const pieceElement = document.createElement("div");

                pieceElement.className =
                    "piece " + (piece.color === "w" ? "white" : "black");

                pieceElement.textContent = pieces[piece.color][piece.type];
                pieceElement.draggable = playerRole === piece.color;

                pieceElement.addEventListener("dragstart", event => {
                    if (!hasJoined || playerRole !== piece.color) {
                        event.preventDefault();
                        return;
                    }

                    draggedPiece = pieceElement;
                    sourceSquare = { row: rowIndex, col: colIndex };

                    pieceElement.classList.add("dragging");
                    event.dataTransfer.setData("text/plain", "chess-piece");
                });

                pieceElement.addEventListener("dragend", () => {
                    pieceElement.classList.remove("dragging");
                    draggedPiece = null;
                    sourceSquare = null;
                });

                square.appendChild(pieceElement);
            }

            square.addEventListener("dragover", event => event.preventDefault());

            square.addEventListener("drop", event => {
                event.preventDefault();

                if (!draggedPiece || !sourceSquare || !hasJoined) return;

                const target = {
                    row: Number(square.dataset.row),
                    col: Number(square.dataset.col)
                };

                handleMove(sourceSquare, target);
                draggedPiece = null;
                sourceSquare = null;
            });

            boardElement.appendChild(square);
        });
    });

    boardElement.classList.toggle("flipped", playerRole === "b");
}

function handleMove(source, target) {
    const move = {
        from: `${String.fromCharCode(97 + source.col)}${8 - source.row}`,
        to: `${String.fromCharCode(97 + target.col)}${8 - target.row}`,
        promotion: "q"
    };

    socket.emit("move", move);
}

function formatTime(seconds) {
    seconds = Math.max(0, Math.ceil(seconds));
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function updateClocks(data) {
    document.querySelector("#whiteTimer").textContent = formatTime(data.w);
    document.querySelector("#blackTimer").textContent = formatTime(data.b);

    document.querySelector("#whiteCard").classList.toggle(
        "active", data.running && data.active === "w"
    );

    document.querySelector("#blackCard").classList.toggle(
        "active", data.running && data.active === "b"
    );
}

function updateStatus() {
    if (!hasJoined) return;

    if (playerRole === null) {
        statusElement.textContent = "Spectator mode";
        return;
    }

    const turn = chess.turn() === "w" ? "White" : "Black";

    if (chess.isCheckmate()) {
        statusElement.textContent =
            `Checkmate! ${turn === "White" ? "Black" : "White"} wins.`;
    } else if (chess.isDraw()) {
        statusElement.textContent = "Game drawn.";
    } else if (chess.isCheck()) {
        statusElement.textContent = `${turn} to move — check!`;
    } else {
        statusElement.textContent = `${turn} to move`;
    }
}

joinForm.addEventListener("submit", event => {
    event.preventDefault();

    if (!socket.connected || hasJoined) return;

    const username = usernameInput.value.trim();

    if (!username) {
        statusElement.textContent = "Please enter your name.";
        return;
    }

    socket.emit("joinGame", username);
    joinButton.disabled = true;
    usernameInput.disabled = true;
});

socket.on("connect", () => {
    statusElement.textContent = "Connected. Enter your name to join.";
});

socket.on("disconnect", () => {
    statusElement.textContent = "Disconnected. Reconnect to continue.";
    joinButton.disabled = false;
    usernameInput.disabled = false;
});

socket.on("joinError", message => {
    statusElement.textContent = message;
    joinButton.disabled = false;
    usernameInput.disabled = false;
});

socket.on("playerRole", role => {
    playerRole = role;
    hasJoined = true;
    joinForm.style.display = "none";

    renderBoard();
    updateStatus();
});

socket.on("spectatorRole", () => {
    playerRole = null;
    hasJoined = true;
    joinForm.style.display = "none";

    renderBoard();
    updateStatus();
});

socket.on("playerNames", names => {
    document.querySelector("#whiteName").textContent = names.white || "Waiting...";
    document.querySelector("#blackName").textContent = names.black || "Waiting...";
});

socket.on("boardState", fen => {
    try {
        chess.load(fen);
        renderBoard();
        updateStatus();
    } catch (error) {
        // Keep the last valid board; do not show a disruptive error message.
        console.warn("Ignoring invalid board update:", error);
    }
});

socket.on("clockState", updateClocks);

socket.on("invalidMove", message => {
    statusElement.textContent = message || "Invalid move.";
});

socket.on("gameOver", message => {
    statusElement.textContent = message;
});

renderBoard();
